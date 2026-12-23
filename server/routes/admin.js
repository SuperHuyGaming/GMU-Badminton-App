// server/routes/admin.js
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Post = require("../models/Post");
const Reply = require("../models/Reply");
const Message = require("../models/Message");
const GroupMessage = require("../models/GroupMessage");
const GroupChat = require("../models/GroupChat");
const SiteVisit = require("../models/SiteVisit");
const Feedback = require("../models/Feedback");
const ProposedTournament = require("../models/ProposedTournament");
const { censored } = require("../utils/censored");
const { memberNames } = require("../utils/memberNames");
const { readPage, readSearch, readDate } = require("../utils/listQuery");
const feedCache = require("../utils/feedCache");
const { scanForSpam } = require("../services/spamScan");
const { deleteAccount } = require("../services/accountDeletion");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");

const router = express.Router();

const dateFilter = (query) => {
	const from = readDate(query.from);
	const to = readDate(query.to);
	return from || to ? { ...(from && { $gte: from }), ...(to && { $lt: to }) } : null;
};

router.use(authMiddleware);
router.use(adminMiddleware);

router.use("/chats", require("./adminChats"));
router.use("/groups", require("./adminGroups"));
router.use(require("./adminMembers"));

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
		// Group chats have their own queue (routes/adminGroups.js): flagged messages plus reported groups.
		const [flaggedGroupMessages, reportedGroups] = await Promise.all([
			GroupMessage.countDocuments({ isFlagged: true }),
			GroupChat.countDocuments({ "reports.0": { $exists: true } }),
		]);
		res.json({ tournaments, moderation, reportedMessages, groupReports: flaggedGroupMessages + reportedGroups, feedback, errors });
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
		if (req.query.unconfirmed === "1") filter.emailVerified = { $ne: true };
		const joined = dateFilter(req.query);
		if (joined) filter.createdAt = joined;
		const sort = req.query.sort === "active" ? { lastActive: -1, _id: -1 } : { createdAt: -1, _id: -1 };

		const [users, total] = await Promise.all([
			User.find(filter)
				.select("name email role createdAt lastActive")
				.sort(sort)
				.skip(skip)
				.limit(limit)
				.lean(),
			User.countDocuments(filter),
		]);
		const items = users.map(({ _id, name, email, role, createdAt, lastActive }) => ({ _id, name, email, role, createdAt, lastActive }));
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

		await deleteAccount(target._id, { io: req.app.get("io") || req.io });
		req.io?.in(String(target._id)).disconnectSockets(true);
		res.json({ message: "User and their content permanently deleted." });
	} catch (err) {
		// The clean-up can fail part-way; it is safe to press Delete again.
		console.error("[admin] delete user failed:", err);
		res.status(500).json({ message: "Could not finish deleting this user. Please try again." });
	}
});

// ==========================================
// SPAM & MODERATION ROUTES
// ==========================================

router.get("/spam-report", async (req, res) => {
	try {
		const { items, total, skippedDeleted } = await scanForSpam({ User, Post, Reply });
		res.json({
			items,
			total,
			skippedDeleted,
			scannedAt: new Date().toISOString(),
		});
	} catch (err) {
		res.status(500).json({ message: "Server error running spam check" });
	}
});

router.get("/flagged", async (req, res) => {
	try {
		const { page, limit, skip } = readPage(req.query);
		const [items, total] = await Promise.all([
			Post.find(NEEDS_REVIEW)
				.select("title content authorName timestamp status isFlagged spamReasons reports comments")
				.populate("reports.reportedBy", "name")
				.sort({ timestamp: -1, _id: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			Post.countDocuments(NEEDS_REVIEW),
		]);
		res.json({ items, total, page, limit });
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
		if (post.status === "deleted") {
			// Another admin hid it meanwhile. Showing it again is a decision of its own (posts/:id/restore).
			return res.status(409).json({ message: "Another admin already hid this post. Restore it from the hidden posts if that was a mistake." });
		}

		post.isFlagged = false;
		post.status = "active";
		post.reportCount = 0;
		post.reports = [];
		post.spamReasons = [];
		post.hiddenAt = null;
		post.hiddenBy = "";
		post.hiddenReason = "";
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
			for (const field of ["reports", "spamReasons", "hiddenBy", "hiddenReason"]) delete shared[field];
			for (const comment of shared.comments || []) {
				for (const entry of [comment, ...(comment.replies || [])]) {
					entry.reports = [];
					delete entry.spamReasons;
				}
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

const POST_CATEGORIES = ["general", "match_result", "gear_review", "meetup_rally", "training", "find_partner", "challenge_match", "qa_forum", "gear_exchange"];

router.get("/posts", async (req, res) => {
	try {
		const { page, limit, skip } = readPage(req.query);
		const search = readSearch(req.query.q);
		const hidden = req.query.status === "hidden";
		const filter = { status: hidden ? "deleted" : { $ne: "deleted" } };
		if (req.query.status === "reported") filter.isFlagged = true;
		if (POST_CATEGORIES.includes(req.query.category)) filter.category = req.query.category;
		const posted = dateFilter(req.query);
		if (posted) filter.timestamp = posted;
		if (search) filter.$or = [{ title: search }, { content: search }, { authorName: search }];

		const [posts, total] = await Promise.all([
			Post.find(filter)
				.select("title content authorId authorName targetDate timestamp status visibility isFlagged category hiddenAt hiddenBy hiddenReason")
				.sort(hidden ? { hiddenAt: -1, timestamp: -1, _id: -1 } : { timestamp: -1, _id: -1 })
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

		const deletedPost = await Post.findByIdAndUpdate(
			req.params.id,
			{
				status: "deleted",
				hiddenAt: new Date(),
				hiddenBy: req.user.name || "Admin",
				hiddenReason: typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 200) : "",
			},
			{ new: true }
		);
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

const restorePost = async (post) => {
	post.status = "active";
	post.hiddenAt = null;
	post.hiddenBy = "";
	post.hiddenReason = "";
	// A flag would keep it invisible to members and send it back to the moderation queue.
	post.isFlagged = false;
	post.reportCount = 0;
	post.reports = [];
	post.spamReasons = [];
	// Saving triggers PostSchema.post('save'), which upserts the ActivityFeed entry.
	await post.save();
};

router.put("/posts/restore", async (req, res) => {
	const { ids } = req.body || {};
	if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || !ids.every((id) => typeof id === "string" && /^[0-9a-f]{24}$/i.test(id))) {
		return res.status(400).json({ message: "Choose between 1 and 100 posts." });
	}
	try {
		const posts = await Post.find({ _id: { $in: ids }, status: "deleted" });
		const failed = [];
		for (const post of posts) {
			try {
				await restorePost(post);
			} catch (err) {
				console.error("Could not restore post", String(post._id), err?.message || err);
				failed.push(post.title || "Untitled");
			}
		}
		const restored = posts.length - failed.length;
		if (restored > 0) feedCache.invalidateFeed();
		if (failed.length > 0) return res.status(500).json({ message: `Restored ${restored}. Could not restore: ${failed.join(", ")}.` });
		res.json({ restored });
	} catch (err) {
		res.status(500).json({ message: "Could not restore these posts." });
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

		await restorePost(post);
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

router.get("/flagged-messages", async (req, res) => {
	try {
		const { page, limit, skip } = readPage(req.query);
		// No text: an admin opens the chat, with a reason, to read it (routes/adminChats.js).
		const [found, total] = await Promise.all([
			Message.find({ isFlagged: true })
				.select("sender receiver timestamp flagReason")
				.sort({ timestamp: -1, _id: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			Message.countDocuments({ isFlagged: true }),
		]);
		// Not populate(): that would drop the id of a deleted account, and the chat couldn't be opened.
		const person = await memberNames(found.flatMap((m) => [m.sender, m.receiver]));
		const items = found.map((m) => ({ ...m, sender: person(m.sender), receiver: person(m.receiver) }));
		res.json({ items, total, page, limit });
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
		res.json({ message: "Report dismissed." });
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
		const populatedMsg = censored(await Message.findById(msg._id).populate("sender", "_id name").populate("receiver", "_id name"));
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
