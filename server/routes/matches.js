const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Match = require("../models/Match");
const User = require("../models/User");
const { confirmMatch } = require("../services/matchResults");
const { authMiddleware } = require("../middleware/auth");

const { redisClient, redisEnabled } = require("../config/redis");

const escapeRegex = (string) => {
    if (typeof string !== "string") return "";
    return string.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// GET: Leaderboard
router.get("/leaderboard", async (req, res, next) => {
    try {
        const type = req.query.type || 'singles';
        const { university, skillLevel, minMatches, search } = req.query;

        // Generate dynamic cache key based on all filters
        const cacheKey = `leaderboard:${type}:${university || 'any'}:${skillLevel || 'any'}:${minMatches || 0}:${typeof search === 'string' ? search.trim().slice(0, 100) : 'none'}`;

        if (redisEnabled) {
            const cachedLeaderboard = await redisClient.get(cacheKey);
            if (cachedLeaderboard) {
                return res.json(JSON.parse(cachedLeaderboard));
            }
        }

        const sortField = type === 'singles' ? 'singlesElo' : 'doublesElo';
        
        // Build the advanced aggregation pipeline
        const pipeline = [];

        // 1. $match stage: Multi-variable filtering
        const matchStage = {};
        
        if (typeof university === 'string' && university.trim()) matchStage.homeUniversity = university.trim().slice(0, 100);
        if (typeof skillLevel === 'string' && skillLevel.trim()) matchStage.skillLevel = skillLevel.trim().slice(0, 50);
        if (minMatches !== undefined) {
            const parsedMin = parseInt(minMatches, 10);
            if (!isNaN(parsedMin) && parsedMin >= 0) {
                matchStage['stats.totalMatches'] = { $gte: parsedMin };
            }
        }
        if (search) {
            const sanitizedSearch = escapeRegex(search);
            if (sanitizedSearch) {
                matchStage.name = { $regex: sanitizedSearch, $options: "i" };
            }
        }

        if (Object.keys(matchStage).length > 0) {
            pipeline.push({ $match: matchStage });
        }

        // 2. $sort stage
        pipeline.push({ $sort: { [sortField]: -1, 'stats.totalMatches': -1 } });

        // 3. $limit stage
        pipeline.push({ $limit: 50 });

        // 4. $project stage to shape the response
        pipeline.push({
            $project: {
                name: 1,
                profilePic: 1,
                skillLevel: 1,
                homeUniversity: 1,
                [sortField]: 1,
                singlesElo: 1,
                doublesElo: 1,
                singlesRd: { $ifNull: ["$glicko.singles.rd", 350] },
                doublesRd: { $ifNull: ["$glicko.doubles.rd", 350] },
                'stats.totalMatches': 1
            }
        });

        const users = await User.aggregate(pipeline);
            
        if (redisEnabled) {
            await redisClient.setex(cacheKey, 300, JSON.stringify(users));
        }

        res.json(users);
    } catch (error) {
        next(error);
    }
});

// GET: Pending matches for a user
router.get("/pending", authMiddleware, async (req, res, next) => {
    try {
        const matches = await Match.find({
            status: "pending",
            $or: [
                { team1: req.user.id },
                { team2: req.user.id }
            ],
            // We want to fetch matches the user has to confirm, so theoretically
            // submittedBy shouldn't be req.user.id, but let's return all pending for now
        })
        .sort({ date: -1 })
        .populate("team1", "name profilePic")
        .populate("team2", "name profilePic")
        .populate("submittedBy", "name profilePic");
        
        res.json(matches);
    } catch (error) {
        next(error);
    }
});

// GET: Match history for a user
router.get("/user/:userId", async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.userId)) {
            return res.status(400).json({ message: "Invalid user ID format." });
        }

        const matches = await Match.find({
            $or: [
                { team1: req.params.userId },
                { team2: req.params.userId }
            ]
        })
        .sort({ date: -1 })
        .populate("team1", "name profilePic")
        .populate("team2", "name profilePic")
        .limit(20);
        
        res.json(matches);
    } catch (error) {
        next(error);
    }
});

// POST: Submit a new match result
router.post("/", authMiddleware, async (req, res, next) => {
    try {
        const idempotencyKey = req.headers['idempotency-key'];

        if (redisEnabled && idempotencyKey) {
            const redisKey = `idempotency:match:${idempotencyKey}`;
            // Use SETNX to ensure atomic lock creation
            const isNew = await redisClient.setnx(redisKey, "1");
            if (!isNew) {
                return res.status(409).json({ message: "Duplicate match submission detected. Your score is already being processed." });
            }
            // Lock expires after 5 minutes
            await redisClient.expire(redisKey, 300);
        }

        const { type, team1, team2, team1Score, team2Score } = req.body;
        
        if (type !== "singles" && type !== "doubles") {
            return res.status(400).json({ message: "Match type must be either 'singles' or 'doubles'." });
        }

        const expectedTeamSize = type === "singles" ? 1 : 2;
        if (!Array.isArray(team1) || team1.length !== expectedTeamSize ||
            !Array.isArray(team2) || team2.length !== expectedTeamSize) {
            return res.status(400).json({ message: `Each team must have exactly ${expectedTeamSize} player(s) for ${type}.` });
        }

        const allPlayerIds = [...team1, ...team2].map(id => (id ? id.toString() : ""));
        const allValidIds = allPlayerIds.every(id => mongoose.isValidObjectId(id));
        if (!allValidIds) {
            return res.status(400).json({ message: "Invalid player ID format." });
        }

        if (new Set(allPlayerIds).size !== allPlayerIds.length) {
            return res.status(400).json({ message: "Duplicate player detected. A player cannot compete against themselves." });
        }

        const submittedBy = (req.user.id || req.user.userId).toString();
        const isAdmin = req.user.role === "admin";
        if (!isAdmin && !allPlayerIds.includes(submittedBy)) {
            return res.status(403).json({ message: "Unauthorized. You must be a player in the match to submit results." });
        }

        const s1 = parseInt(team1Score, 10);
        const s2 = parseInt(team2Score, 10);
        if (isNaN(s1) || isNaN(s2) || s1 < 0 || s2 < 0 || s1 === s2) {
            return res.status(400).json({ message: "Scores must be distinct non-negative integers." });
        }

        const winner = s1 > s2 ? "team1" : "team2";
        
        const match = new Match({
            type,
            team1,
            team2,
            team1Score: s1,
            team2Score: s2,
            winner,
            submittedBy
        });
        
        await match.save();
        
        res.status(201).json(match);
    } catch (error) {
        // If it errors out, maybe remove the lock so they can retry?
        if (redisEnabled && req.headers['idempotency-key']) {
            await redisClient.del(`idempotency:match:${req.headers['idempotency-key']}`).catch(() => {});
        }
        next(error);
    }
});

// Loads a match someone wants to answer, and checks it is theirs to answer: an opponent of whoever
// submitted it, or an admin. Sends the reply and returns null if not.
async function matchToAnswer(req, res, answer) {
    if (!mongoose.isValidObjectId(req.params.matchId)) {
        res.status(400).json({ message: "Invalid match ID format." });
        return null;
    }
    const match = await Match.findById(req.params.matchId);
    if (!match) {
        res.status(404).json({ message: "Match not found" });
        return null;
    }
    if (match.status !== "pending") {
        alreadyAnswered(res);
        return null;
    }
    const submitterInTeam1 = match.team1.map(String).includes(String(match.submittedBy));
    const opposingTeam = (submitterInTeam1 ? match.team2 : match.team1).map(String);
    if (req.user.role !== "admin" && !opposingTeam.includes(String(req.user.id || req.user.userId))) {
        res.status(403).json({ message: `Only an opposing team member can ${answer} this match.` });
        return null;
    }
    return match;
}
const alreadyAnswered = (res) => res.status(400).json({ message: "Match is already processed" });

// PUT: Confirm a match, which updates the players' ratings, stats and badges
router.put("/:matchId/confirm", authMiddleware, async (req, res, next) => {
    try {
        const pending = await matchToAnswer(req, res, "confirm");
        if (!pending) return;
        const done = await confirmMatch(pending._id);
        if (!done) return alreadyAnswered(res);

        for (const { userId, badge } of done.badges) req.io?.to(userId).emit("badgeUnlocked", badge);

        // Invalidate Leaderboard Cache
        if (redisEnabled) {
            try {
                const keys = await redisClient.keys("leaderboard:*");
                if (keys && keys.length > 0) {
                    await redisClient.del(...keys);
                }
            } catch (cacheErr) {
                console.error("Leaderboard cache invalidation error:", cacheErr);
            }
        }

        if (req.io) {
            req.io.emit("matchConfirmed");
        }

        res.json(done.match);
    } catch (error) {
        next(error);
    }
});

// PUT: Dispute/Reject a match
router.put("/:matchId/dispute", authMiddleware, async (req, res, next) => {
    try {
        const pending = await matchToAnswer(req, res, "dispute");
        if (!pending) return;
        // Only while still pending, so a confirm at the same moment can't also count.
        const match = await Match.findOneAndUpdate({ _id: pending._id, status: "pending" }, { $set: { status: "rejected" } }, { returnDocument: "after" });
        if (!match) return alreadyAnswered(res);

        // Optionally notify the submitter that their match was disputed via socket
        if (req.io) {
            req.io.to(String(match.submittedBy)).emit("matchDisputed", match);
        }

        res.json(match);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
