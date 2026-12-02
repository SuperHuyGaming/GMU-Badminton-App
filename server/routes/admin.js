// server/routes/admin.js
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Post = require("../models/Post");
const Message = require("../models/Message");
const feedCache = require("../utils/feedCache");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");

const router = express.Router();

router.use(authMiddleware);
router.use(adminMiddleware);

// ==========================================
// USER MANAGEMENT ROUTES
// ==========================================

router.get("/users", async (req, res) => {
	try {
		const users = await User.find()
			.select("-password -pushSubscriptions")
			.sort({ createdAt: -1 });
		res.json(users);
	} catch (err) {
		res.status(500).json({ message: "Server error fetching users" });
	}
});

router.delete("/users/:id", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid user ID format." });
		}

		const currentUserId = (req.user.id || req.user.userId || "").toString();
		if (currentUserId === req.params.id) {
			return res.status(400).json({ message: "Cannot delete your own admin account." });
		}

		const deletedUser = await User.findByIdAndDelete(req.params.id);
		if (!deletedUser)
			return res.status(404).json({ message: "User not found" });

		res.json({ message: "User permanently deleted." });
	} catch (err) {
		res.status(500).json({ message: "Server error deleting user" });
	}
});

// ==========================================
// SPAM & MODERATION ROUTES
// ==========================================

router.get("/flagged", async (req, res) => {
	try {
		const flaggedPosts = await Post.find({
			$or: [
				{ isFlagged: true },
				{ status: "quarantined" },
				{ "comments.isFlagged": true },
				{ "comments.replies.isFlagged": true },
			]
		})
			.populate("reports.reportedBy", "name profilePic email")
			.sort({ timestamp: -1 });
		res.json(flaggedPosts);
	} catch (err) {
		res.status(500).json({
			message: "Server error fetching flagged posts",
		});
	}
});

router.put("/flagged/:id/approve", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid post ID format." });
		}

		const post = await Post.findById(req.params.id);
		if (!post) return res.status(404).json({ message: "Post not found" });

		post.isFlagged = false;
		post.status = "active";
		post.reportCount = 0;
		post.reports = [];
		await post.save();
		feedCache.invalidateFeed();

		if (req.io) {
			const isPublic = !post.visibility || post.visibility === "PUBLIC";
			if (isPublic) {
				req.io.emit("postCreated", post);
			} else {
				const rooms = [post.authorId].filter(Boolean).map(String);
				if (post.visibility === "FRIENDS_ONLY" && post.authorId) {
					try {
						const author = await User.findById(post.authorId).select("friends").lean();
						if (author && Array.isArray(author.friends)) {
							author.friends.forEach((f) => rooms.push(String(f?._id || f)));
						}
					} catch (_) { /* fall back to author room */ }
				}
				const uniqueRooms = [...new Set(rooms)];
				if (uniqueRooms.length > 0) req.io.to(uniqueRooms).emit("postCreated", post);
			}
		}

		res.json({ message: "Post approved and reinstated.", post });
	} catch (err) {
		res.status(500).json({ message: "Server error approving post" });
	}
});

// ==========================================
// FORUM MANAGEMENT ROUTES
// ==========================================

router.get("/posts", async (req, res) => {
	try {
		const posts = await Post.find().sort({ timestamp: -1 });
		res.json(posts);
	} catch (err) {
		res.status(500).json({ message: "Server error fetching posts" });
	}
});

router.delete("/posts/:id", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid post ID format." });
		}

		const deletedPost = await Post.findByIdAndUpdate(req.params.id, { status: "deleted" }, { new: true });
		if (!deletedPost)
			return res.status(404).json({ message: "Post not found" });

		const ActivityFeed = require("../models/ActivityFeed");
		await ActivityFeed.deleteOne({ type: "post", referenceId: deletedPost._id });
		feedCache.invalidateFeed();

		// Broadcast to everyone's browser to remove post
		if (req.io) {
			req.io.emit("postDeleted", req.params.id);
		}

		res.json({ message: "Post permanently deleted." });
	} catch (err) {
		res.status(500).json({ message: "Server error deleting post" });
	}
});

// ==========================================
// MESSAGE MODERATION ROUTES
// ==========================================

router.get("/all-messages", async (req, res) => {
	try {
		const messages = await Message.find()
			.populate("sender", "name profilePic")
			.populate("receiver", "name profilePic")
			.sort({ timestamp: -1 })
			.limit(500); // Limit to last 500 for performance
		res.json(messages);
	} catch (err) {
		res.status(500).json({ message: "Server error fetching all messages" });
	}
});

router.get("/flagged-messages", async (req, res) => {
	try {
		const messages = await Message.find({ isFlagged: true })
			.populate("sender", "name profilePic")
			.populate("receiver", "name profilePic")
			.sort({ timestamp: -1 });
		res.json(messages);
	} catch (err) {
		res.status(500).json({ message: "Server error fetching flagged messages" });
	}
});

router.put("/messages/:id/dismiss", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid message ID format." });
		}

		const msg = await Message.findByIdAndUpdate(
			req.params.id,
			{ isFlagged: false, flagReason: "" },
			{ new: true }
		);
		if (!msg) return res.status(404).json({ message: "Message not found" });
		res.json(msg);
	} catch (err) {
		res.status(500).json({ message: "Server error dismissing flag" });
	}
});

router.delete("/messages/:id", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid message ID format." });
		}

		const msg = await Message.findById(req.params.id);
		if (!msg) return res.status(404).json({ message: "Message not found" });

		msg.isDeletedByAdmin = true;
		msg.isFlagged = false;
		await msg.save();
		
		// If we want to notify clients of deleted message
		const populatedMsg = await Message.findById(msg._id).populate("sender", "_id name").populate("receiver", "_id name");
		if (req.io) {
			req.io.to(msg.receiver.toString()).emit("privateMessage", populatedMsg);
			req.io.to(msg.sender.toString()).emit("privateMessage", populatedMsg);
		}

		res.json({ message: "Message censored by admin" });
	} catch (err) {
		res.status(500).json({ message: "Server error censoring message" });
	}
});

module.exports = router;
