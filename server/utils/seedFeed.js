const Post = require("../models/Post");
const Match = require("../models/Match");
const ActivityFeed = require("../models/ActivityFeed");
const { computePostScore, countVisibleComments } = require("./postScore");

async function seedFeedIfEmpty() {
    try {
        const activePostFilter = { isFlagged: { $ne: true }, status: { $nin: ['quarantined', 'deleted'] } };
        const feedCount = await ActivityFeed.countDocuments({ type: "post" });
        const postCount = await Post.countDocuments(activePostFilter);
        
        // Self-heal: If the feed has fewer posts than the DB (due to the previous validation bug), force a re-seed.
        if (feedCount >= postCount && feedCount > 0) {
            return; 
        }
        
        console.log(`ActivityFeed out of sync (Feed: ${feedCount}, Posts: ${postCount}). Wiping and reseeding...`);
        await ActivityFeed.deleteMany({});
        
        const posts = await Post.find(activePostFilter).populate("authorId", "name profilePic skillLevel").lean();
        for (const post of posts) {
            // Fix: If authorId population failed (e.g., dummy user or deleted), fallback to the original post.authorId or a generic ObjectId
            const resolvedAuthorId = post.authorId?._id || post.authorId || "000000000000000000000000";
            
            await ActivityFeed.create({
                type: "post",
                referenceId: post._id,
                authorId: resolvedAuthorId,
                authorName: post.authorId?.name || post.authorName || "Unknown User",
                authorProfilePic: post.authorId?.profilePic,
                authorSkillLevel: post.authorId?.skillLevel,
                title: post.title,
                content: post.content,
                image: post.imageUrl || post.image,
                images: post.imageUrls || [],
                videoUrl: post.videoUrl || "",
                videoThumbnail: post.videoThumbnail || "",
                audioUrl: post.audioUrl || "",
                linkPreviews: post.linkPreviews || [],
                tags: post.tags || [],
                category: post.category || "general",
                isPinned: Boolean(post.isPinned),
                visibility: post.visibility || "PUBLIC",
                matchDetails: post.matchDetails || null,
                playerMatchmaking: post.playerMatchmaking || null,
                rsvp: post.rsvp || null,
                challengeMatch: post.challengeMatch || null,
                qaDetails: post.qaDetails || null,
                gearDetails: post.gearDetails || null,
                reactions: post.reactions || [],
                isEdited: Boolean(post.isEdited),
                editedAt: post.editedAt || null,
                likes: post.likedBy?.length || 0,
                comments: countVisibleComments(post.comments),
                createdAt: post.createdAt,
                lastActivityAt: post.lastActivityAt || post.createdAt,
                originalPostId: post.originalPostId || null,
                sharedThought: post.sharedThought || "",
                shareCount: post.shareCount || 0,
                score: computePostScore(post)
            }).catch((err) => console.error("Failed to seed post:", post._id, err.message));
        }

        const matches = await Match.find({ status: "confirmed" })
            .populate("team1", "name profilePic")
            .populate("team2", "name profilePic")
            .populate("submitterId", "name profilePic skillLevel")
            .lean();
            
        for (const match of matches) {
            await ActivityFeed.create({
                type: "match",
                category: "match_result",
                referenceId: match._id,
                authorId: match.submitterId?._id,
                authorName: match.submitterId?.name,
                authorProfilePic: match.submitterId?.profilePic,
                authorSkillLevel: match.submitterId?.skillLevel,
                team1Score: match.team1Score,
                team2Score: match.team2Score,
                team1: match.team1?.map(u => u.name),
                team2: match.team2?.map(u => u.name),
                team1Avatars: match.team1?.map(u => u.profilePic),
                team2Avatars: match.team2?.map(u => u.profilePic),
                createdAt: match.date,
                score: match.team1Score + match.team2Score
            }).catch(() => {});
        }
        
        console.log("ActivityFeed seeding complete!");
    } catch (e) {
        console.error("Failed to seed ActivityFeed:", e);
    }
}

module.exports = seedFeedIfEmpty;
