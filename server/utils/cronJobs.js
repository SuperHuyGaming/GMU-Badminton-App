const { overBefore } = require("./tournamentDays");
const mongoose = require("mongoose");
const User = require("../models/User");
const ActivityFeed = require("../models/ActivityFeed");
const Post = require("../models/Post");

async function assignTopContributorBadges() {
    try {
        console.log("[Gamification] Computing Top Contributors...");
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const topContributors = await ActivityFeed.aggregate([
            { $match: { type: "post", createdAt: { $gte: sevenDaysAgo } } },
            { $group: { _id: "$authorId", totalScore: { $sum: "$score" } } },
            { $sort: { totalScore: -1 } },
            { $limit: 3 }
        ]);

        const topIds = topContributors.map(c => c._id);

        // 1. Remove the badge from everyone who currently has it
        await User.updateMany(
            { badges: "top_contributor" },
            { $pull: { badges: "top_contributor" } }
        );

                // 2. Add the badge to the new top 3
        if (topIds.length > 0) {
            await User.updateMany(
                { _id: { $in: topIds } },
                { $addToSet: { badges: "top_contributor" } }
            );
            
            // Sync to ActivityFeed so old posts show the shiny badge
            await ActivityFeed.updateMany(
                { authorId: { $in: topIds } },
                { $addToSet: { authorBadges: "top_contributor" } }
            );
            
            console.log(`[Gamification] Awarded Top Contributor to ${topIds.length} users.`);
        }
    } catch (e) {
        console.error("[Gamification] Failed to compute Top Contributors:", e);
    }
}

async function createMatchOfTheWeek() {
    try {
        console.log("[Gamification] Checking for Match of the Week...");
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        // Find the most intense/highest scoring match of the week
        const topMatch = await ActivityFeed.findOne({ 
            type: "match", 
            createdAt: { $gte: sevenDaysAgo } 
        }).sort({ score: -1 }).lean();

        if (!topMatch) return;

        // Check if we already highlighted a match recently (this week)
        const recentHighlight = await Post.findOne({
            authorName: "System Auto-Highlight",
            timestamp: { $gte: sevenDaysAgo }
        });

        if (recentHighlight) return; // Already did one this week

        // Create the highlighted post
        const content = `🏆 **MATCH OF THE WEEK** 🏆\n\nWhat an absolutely incredible showdown!\n\n${topMatch.team1.join(" & ")} went head-to-head against ${topMatch.team2.join(" & ")}, culminating in a breathtaking ${topMatch.team1Score} - ${topMatch.team2Score} finish!\n\nDrop a like to congratulate the players on leaving it all on the court! 🔥🏸`;

        const newPost = new Post({
            title: "🏆 Match of the Week Highlights!",
            content: content,
            authorName: "System Auto-Highlight",
            authorId: "000000000000000000000000", // system mock ID
            targetDate: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })
        });

        await newPost.save(); // The Mongoose hook we built will auto-sync this to ActivityFeed!
        console.log("[Gamification] Match of the Week auto-generated!");
    } catch (e) {
        console.error("[Gamification] Failed to create Match of the Week:", e);
    }
}

const cron = require('node-cron');
const { runInstagramScraper } = require('./instagramScraper');
const { processDiscoveryQueue, runFullAutonomousHunt } = require('./autonomousHunter');
const Tournament = require('../models/Tournament');
const { sendPushToAllUsers } = require('./pushNotifications');
const redis = require('./redis');

async function checkTournamentDeadlines() {
    try {
        console.log("[Cron] Checking for approaching tournament registration deadlines...");
        const now = new Date();
        const in48Hours = new Date(now.getTime() + (48 * 60 * 60 * 1000));

        // One tournament at a time whose registration closes between now and 48 hours from now. It is
        // marked before the reminder goes out, so a second check at the same moment can't send it again.
        const claimNext = () => Tournament.findOneAndUpdate(
            {
                status: "active",
                isOpenTournament: { $ne: false },
                // A deadline lasts through its day.
                registrationDeadline: { $gte: overBefore(), $lte: in48Hours },
                hasSentDeadlineWarning: { $ne: true }
            },
            { $set: { hasSentDeadlineWarning: true } },
            { new: true }
        );

        for (let tourney = await claimNext(); tourney; tourney = await claimNext()) {
            console.log(`[Cron] Sending 48-hour deadline warning for ${tourney.tournamentName}`);
            await sendPushToAllUsers(
                "🚨 Registration Closing Soon!",
                `Registration for ${tourney.tournamentName} at ${tourney.hostUniversity || 'local courts'} closes in less than 48 hours!`,
                "/tournaments"
            );
        }
    } catch (e) {
        console.error("[Cron] Failed to check tournament deadlines:", e);
    }
}

async function cleanupArchivedTournaments() {
    try {
        console.log("[Cron] Auto-Archiving past tournaments...");
        const over = overBefore();

        if (mongoose.connection?.readyState !== 1 && !Tournament.updateMany._isMockFunction) {
            return { modifiedCount: 0 };
        }

        const result = await Tournament.updateMany(
            {
                status: { $ne: "archived" },
                $or: [
                    { endDate: { $lt: over } },
                    { endDate: null, startDate: { $lt: over } }
                ]
            },
            { $set: { status: "archived", isOpenTournament: false } }
        );

        if (result.modifiedCount > 0) {
            console.log(`[Cron] Successfully archived ${result.modifiedCount} past tournaments.`);
        }

        // Invalidate Redis tournament cache
        try {
            const keys = await redis.keys("tournaments:*");
            if (keys && keys.length > 0) {
                await Promise.all(keys.map(k => redis.del(k)));
                console.log(`[Cron] Evicted ${keys.length} tournament cache keys following auto-archival.`);
            }
        } catch (cacheErr) {
            console.warn("[Cron] Redis cache eviction error:", cacheErr.message);
        }

        return result;
    } catch (e) {
        console.error("[Cron] Failed to archive past tournaments:", e);
        return { modifiedCount: 0, error: e.message };
    }
}

function startCronJobs() {
    // Run immediately on boot
    assignTopContributorBadges();
    createMatchOfTheWeek();
    cleanupArchivedTournaments();
    
    // Strict Human-Admin Gate: tournaments must be approved by admin before appearing live.

    // Note: Heavy scrapers (runFullAutonomousHunt and runInstagramScraper) are scheduled
    // for off-peak nightly cron runs below or triggered on demand via Admin UI to keep boot memory lean.

    // Then run every hour. Archiving and deadline reminders have their own times below, so nobody
    // gets a reminder in the middle of the night.
    setInterval(() => {
        assignTopContributorBadges();
        createMatchOfTheWeek();
    }, 1000 * 60 * 60);

    // Auto-archive tournaments every night at 4:00 AM EST
    cron.schedule('0 4 * * *', () => {
        console.log("Running scheduled Tournament Cleanup...");
        cleanupArchivedTournaments();
    }, {
        timezone: "America/New_York"
    });

    // Run Autonomous Tournament Hunter (TournamentSoftware + Web Search + AI Evaluation) every Sunday at 3:30 AM EST.
    // (Not between 2:00 and 3:00: that hour doesn't exist on the day the clocks go forward.)
    cron.schedule('30 3 * * 0', () => {
        console.log("Running scheduled Autonomous Tournament Hunter cycle...");
        runFullAutonomousHunt();
    }, {
        timezone: "America/New_York"
    });

    // Process the Discovery Queue every hour
    cron.schedule('0 * * * *', () => {
        console.log("Running scheduled AI Evaluation of Discovery Queue...");
        processDiscoveryQueue();
    });

    // Run Instagram Scraper every night at 3:00 AM EST
    cron.schedule('0 3 * * *', () => {
        console.log("Running scheduled DMV Instagram Scraper...");
        runInstagramScraper();
    }, {
        timezone: "America/New_York"
    });

    // Run Deadline Checker every morning at 9:00 AM EST
    cron.schedule('0 9 * * *', () => {
        console.log("Running scheduled Tournament Deadline checker...");
        checkTournamentDeadlines();
    }, {
        timezone: "America/New_York"
    });
}

startCronJobs.cleanupArchivedTournaments = cleanupArchivedTournaments;
startCronJobs.checkTournamentDeadlines = checkTournamentDeadlines;

module.exports = startCronJobs;
