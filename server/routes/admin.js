// server/routes/admin.js
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Post = require("../models/Post");
const Reply = require("../models/Reply");
const Message = require("../models/Message");
const SiteVisit = require("../models/SiteVisit");
const Feedback = require("../models/Feedback");
const ProposedTournament = require("../models/ProposedTournament");
const { readPage, readSearch, readDate } = require("../utils/listQuery");
const feedCache = require("../utils/feedCache");
const { scanForSpam } = require("../services/spamScan");
const { deleteAccount } = require("../services/accountDeletion");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");

const router = express.Router();

router.use(authMiddleware);
router.use(adminMiddleware);

// ==========================================
// VISITOR STATS
// ==========================================

const ONLINE_WINDOW_MS = 90 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function getNewYorkOffsetMs(timestampMs) {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "America/New_York",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23",
	}).formatToParts(new Date(timestampMs));

	const read = (type) => Number(parts.find((p) => p.type === type).value);
	const asUtc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
	return asUtc - timestampMs;
}

function startOfTodayNewYork(now = new Date()) {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "America/New_York",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(now);
	const read = (type) => Number(parts.find((p) => p.type === type).value);
	const utcMidnight = Date.UTC(read("year"), read("month") - 1, read("day"), 0, 0, 0);
	const offset1 = getNewYorkOffsetMs(utcMidnight);
	const candidate = utcMidnight - offset1;
	const offset2 = getNewYorkOffsetMs(candidate);
	return new Date(utcMidnight - offset2);
}

router.get("/visits", async (req, res) => {
	res.set("Cache-Control", "no-store");
	try {
		const now = new Date();
		const onlineCutoff = new Date(now.getTime() - ONLINE_WINDOW_MS);
		const todayStart = startOfTodayNewYork(now);
		const last7DaysCutoff = new Date(now.getTime() - SEVEN_DAYS_MS);

		const oldestQuery = SiteVisit.findOne({}, { firstSeen: 1 }).sort({ firstSeen: 1 });
		const oldestPromise = typeof oldestQuery?.lean === "function" ? oldestQuery.lean() : oldestQuery;

		const [online, today, last7Days, total, oldest] = await Promise.all([
			SiteVisit.countDocuments({ lastSeen: { $gte: onlineCutoff } }),
			SiteVisit.countDocuments({ lastSeen: { $gte: todayStart } }),
			SiteVisit.countDocuments({ lastSeen: { $gte: last7DaysCutoff } }),
			SiteVisit.countDocuments({}),
			oldestPromise,
		]);

		const since = oldest?.firstSeen ? new Date(oldest.firstSeen).toISOString() : null;
		res.json({ online, today, last7Days, total, since });
	} catch (err) {
		console.error("[admin] visits fetch failed:", err?.message || err);
		res.status(500).json({ message: "Server error fetching visitor stats" });
	}
});

// ==========================================
// SUMMARY: how many items wait in each queue
// ==========================================

// A hidden post keeps its flag, so "waiting for review" leaves hidden posts out.
const NEEDS_REVIEW = {
	status: { $ne: "deleted" },
	$or: [
		{ isFlagged: true },
		{ status: "quarantined" },
		{ "comments.isFlagged": true },
		{ "comments.replies.isFlagged": true },
	],
};

router.get("/summary", async (req, res) => {
	res.set("Cache-Control", "no-store");
	try {
		const [tournaments, moderation, reportedMessages, feedback, errors] = await Promise.all([
			ProposedTournament.countDocuments({ status: "pending" }),
			Post.countDocuments(NEEDS_REVIEW),
			Message.countDocuments({ isFlagged: true }),
			Feedback.countDocuments({ status: "pending", type: { $in: ["feedback", "feature"] } }),
			Feedback.countDocuments({ status: "pending", type: "bug" }),
		]);
		res.json({ tournaments, moderation, reportedMessages, feedback, errors });
	} catch (err) {
		console.error("[admin] summary failed:", err?.message || err);
		res.status(500).json({ message: "Server error fetching the admin summary" });
	}
});

// ==========================================
// USER MANAGEMENT ROUTES
// ==========================================

router.get("/users", async (req, res) => {
	try {
		const { page, limit, skip } = readPage(req.query);
		const search = readSearch(req.query.q);
		const filter = search ? { $or: [{ name: search }, { email: search }] } : {};
		if (["user", "admin"].includes(req.query.role)) filter.role = req.query.role;

		const [users, total] = await Promise.all([
			User.find(filter)
				.select("name email role createdAt")
				.sort({ createdAt: -1, _id: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			User.countDocuments(filter),
		]);
		const items = users.map(({ _id, name, email, role, createdAt }) => ({ _id, name, email, role, createdAt }));
		res.json({ items, total, page, limit });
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

		const target = await User.findById(req.params.id).select("role");
		if (!target) return res.status(404).json({ message: "User not found" });
		// Admins can't remove each other here, so the club can never lose its admins by accident.
		if (target.role === "admin") {
			return res.status(400).json({ message: "Cannot delete an admin account. Remove their admin role first." });
		}

		await deleteAccount(target._id);
		req.io?.in(String(target._id)).disconnectSockets(true);
		res.json({ message: "User and their content permanently deleted." });
	} catch (err) {
		// The clean-up can fail part-way; it is safe to press Delete again.
		console.error("[admin] delete user failed:", err);
		res.status(500).json({ message: "Could not finish deleting this user. Please try again." });
	}
});

router.put("/users/:id/hide", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid user ID format." });
		}
		if (typeof req.body?.hidden !== "boolean") {
			return res.status(400).json({ message: "hidden must be a boolean." });
		}

		const user = await User.findById(req.params.id);
		if (!user) {
			return res.status(404).json({ message: "User not found" });
		}
		if (user.role === "admin") {
			return res.status(400).json({ message: "Cannot hide an admin account." });
		}

		const updated = await User.findByIdAndUpdate(
			req.params.id,
			{ hideFromSearch: req.body.hidden },
			{ new: true }
		);
		res.json({ id: String(updated._id), hidden: Boolean(updated.hideFromSearch) });
	} catch (err) {
		res.status(500).json({ message: "Server error updating user visibility" });
	}
});

// ==========================================
// SPAM & MODERATION ROUTES
// ==========================================

router.get("/spam-report", async (req, res) => {
	try {
		const { items, accounts, skippedDeleted } = await scanForSpam({ User, Post, Reply });
		res.json({
			items,
			accounts,
			skippedDeleted,
			scannedAt: new Date().toISOString(),
		});
	} catch (err) {
		res.status(500).json({ message: "Server error running spam check" });
	}
});

router.get("/flagged", async (req, res) => {
	try {
		const flaggedPosts = await Post.find(NEEDS_REVIEW)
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
		post.spamReasons = [];
		// The queue also lists posts for their comments; without this they would come straight back.
		for (const comment of post.comments || []) {
			for (const entry of [comment, ...(comment.replies || [])]) {
				if (!entry.isFlagged) continue;
				entry.isFlagged = false;
				entry.reports = [];
				entry.reportCount = 0;
			}
		}
		await post.save();
		feedCache.invalidateFeed();

		// Who reported which comment is for admins only.
		let shared = post;
		if (typeof post.toObject === "function") {
			shared = post.toObject();
			for (const comment of shared.comments || []) {
				for (const entry of [comment, ...(comment.replies || [])]) entry.reports = [];
			}
		}

		if (req.io) {
			const isPublic = !post.visibility || post.visibility === "PUBLIC";
			if (isPublic) {
				req.io.emit("postCreated", shared);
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
				if (uniqueRooms.length > 0) req.io.to(uniqueRooms).emit("postCreated", shared);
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
		const { page, limit, skip } = readPage(req.query);
		const search = readSearch(req.query.q);
		const filter = req.query.status === "hidden" ? { status: "deleted" } : { status: { $ne: "deleted" } };
		if (search) filter.$or = [{ title: search }, { content: search }, { authorName: search }];

		const [posts, total] = await Promise.all([
			Post.find(filter)
				.select("title content authorName targetDate timestamp status visibility isFlagged")
				.sort({ timestamp: -1, _id: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			Post.countDocuments(filter),
		]);
		const items = posts.map(({ content, ...post }) => ({
			...post,
			excerpt: String(content || "").replace(/\s+/g, " ").trim().slice(0, 140),
		}));
		res.json({ items, total, page, limit });
	} catch (err) {
		res.status(500).json({ message: "Server error fetching posts" });
	}
});

router.delete("/posts/:id", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid post ID format." });
		}

		const prevPost = typeof Post.findById === "function" ? await Promise.resolve(Post.findById(req.params.id)).catch(() => null) : null;
		const wasAlreadyHidden = Boolean(prevPost && (prevPost.isFlagged || prevPost.status === "quarantined" || prevPost.status === "deleted"));

		const deletedPost = await Post.findByIdAndUpdate(req.params.id, { status: "deleted", hiddenAt: new Date() }, { new: true });
		if (!deletedPost)
			return res.status(404).json({ message: "Post not found" });

		const ActivityFeed = require("../models/ActivityFeed");
		await ActivityFeed.deleteOne({ type: "post", referenceId: deletedPost._id });

		if (!wasAlreadyHidden && deletedPost.originalPostId && mongoose.isValidObjectId(deletedPost.originalPostId)) {
			try {
				let origQuery = Post.findById(deletedPost.originalPostId);
				if (origQuery && typeof origQuery.lean === "function") origQuery = origQuery.lean();
				const origBefore = await origQuery;
				const prevShareCount = Math.max(0, Number(origBefore?.shareCount) || 0);
				await Post.updateOne(
					{ _id: deletedPost.originalPostId, shareCount: { $gt: 0 } },
					{ $inc: { shareCount: -1 } }
				);
				if (ActivityFeed && typeof ActivityFeed.updateOne === "function") {
					await ActivityFeed.updateOne(
						{ type: "post", referenceId: deletedPost.originalPostId, shareCount: { $gt: 0 } },
						{ $inc: { shareCount: -1 } }
					);
				}
				if (req.io && origBefore) {
					let refQuery = Post.findById(deletedPost.originalPostId);
					if (refQuery && typeof refQuery.lean === "function") refQuery = refQuery.lean();
					const refreshedOrig = await refQuery;
					const nextShareCount = (typeof refreshedOrig?.shareCount === "number" && refreshedOrig.shareCount < prevShareCount)
						? Math.max(0, refreshedOrig.shareCount)
						: Math.max(0, prevShareCount - 1);
					const origIdStr = String(origBefore._id);
					const updatePayload = {
						_id: origBefore._id,
						postId: origIdStr,
						referenceId: origIdStr,
						shareCount: nextShareCount,
					};
					if (!origBefore.visibility || origBefore.visibility === "PUBLIC") {
						req.io.emit("postUpdated", updatePayload);
					} else if (origBefore.authorId) {
						req.io.to([String(origBefore.authorId)]).emit("postUpdated", updatePayload);
					}
				}
			} catch (_) { /* best-effort shareCount sync */ }
		}

		feedCache.invalidateFeed();

		// Broadcast to everyone's browser to remove post
		if (req.io) {
			req.io.emit("postDeleted", req.params.id);
		}

		res.json({ message: "Post hidden. It can be restored." });
	} catch (err) {
		res.status(500).json({ message: "Server error deleting post" });
	}
});

const HIDDEN_POSTS_LIMIT = 200;

const toIsoDate = (value) => {
	if (!value) return "";
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? "" : date.toISOString();
};

router.get("/hidden-posts", async (req, res) => {
	try {
		const filter = { status: "deleted" };
		const [posts, total] = await Promise.all([
			Post.find(filter)
				.select("title content authorId authorName createdAt timestamp updatedAt hiddenAt deletedAt visibility")
				.sort({ hiddenAt: -1, deletedAt: -1, updatedAt: -1, createdAt: -1, timestamp: -1, _id: -1 })
				.limit(HIDDEN_POSTS_LIMIT)
				.lean(),
			Post.countDocuments(filter),
		]);

		const items = (Array.isArray(posts) ? posts : []).map((post) => {
			const createdAt = toIsoDate(post.createdAt || post.timestamp);
			const hiddenRaw = post.hiddenAt || post.deletedAt || post.updatedAt || null;
			const hiddenAt = hiddenRaw ? toIsoDate(hiddenRaw) || null : null;
			return {
				id: String(post._id),
				title: post.title || "",
				excerpt: String(post.content || "").replace(/\s+/g, " ").trim().slice(0, 140),
				authorId: post.authorId ? String(post.authorId) : "",
				authorName: post.authorName || "",
				createdAt,
				hiddenAt,
				visibility: post.visibility || "PUBLIC",
			};
		});

		res.json({
			items,
			total: typeof total === "number" ? total : items.length,
		});
	} catch (err) {
		res.status(500).json({ message: "Server error fetching hidden posts" });
	}
});

router.put("/posts/:id/restore", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid post ID format." });
		}

		const post = await Post.findById(req.params.id);
		if (!post) {
			return res.status(404).json({ message: "Post not found" });
		}
		if (post.status !== "deleted") {
			return res.status(400).json({ message: "Only hidden posts can be restored." });
		}

		post.status = "active";
		post.hiddenAt = null;
		// A flag would keep it invisible to members and send it back to the moderation queue.
		post.isFlagged = false;
		post.reportCount = 0;
		post.reports = [];
		post.spamReasons = [];
		// Saving triggers PostSchema.post('save'), which upserts the ActivityFeed entry.
		await post.save();
		feedCache.invalidateFeed();

		res.json({
			id: String(post._id),
			status: post.status,
			message: "Post restored.",
			post,
		});
	} catch (err) {
		res.status(500).json({ message: "Server error restoring post" });
	}
});

// ==========================================
// MESSAGE MODERATION ROUTES
// ==========================================

router.get("/all-messages", async (req, res) => {
	try {
		const { page, limit, skip } = readPage(req.query);
		const filter = {};

		// Message text is stored encrypted, so logs are searched by person and date only. The list leaves
		// the text out; GET /messages/:id returns one message.
		const search = readSearch(req.query.q);
		if (search) {
			const people = await User.find({ $or: [{ name: search }, { email: search }] }).select("_id").lean();
			const ids = people.map((p) => p._id);
			filter.$or = [{ sender: { $in: ids } }, { receiver: { $in: ids } }];
		}
		const from = readDate(req.query.from);
		const to = readDate(req.query.to);
		if (from || to) filter.timestamp = { ...(from && { $gte: from }), ...(to && { $lt: to }) };

		const [items, total] = await Promise.all([
			Message.find(filter)
				.select("sender receiver timestamp isDeletedByAdmin isFlagged")
				.populate("sender", "name")
				.populate("receiver", "name")
				.sort({ timestamp: -1, _id: -1 })
				.skip(skip)
				.limit(limit),
			Message.countDocuments(filter),
		]);
		res.json({ items, total, page, limit });
	} catch (err) {
		res.status(500).json({ message: "Server error fetching all messages" });
	}
});

router.get("/messages/:id", async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid message ID format." });
		}
		const message = await Message.findById(req.params.id).select("content isDeletedByAdmin");
		if (!message) return res.status(404).json({ message: "Message not found" });
		res.json({ _id: message._id, content: message.isDeletedByAdmin ? "Censored" : message.content });
	} catch (err) {
		res.status(500).json({ message: "Server error fetching message" });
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
