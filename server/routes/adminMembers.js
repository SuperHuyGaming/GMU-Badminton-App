// Looking at the site from one member's side, and everyone's comments. View-only, apart from
// clearing a spam mark; nothing here signs in as the member. Mounted by routes/admin.js, which lets only admins through.
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Post = require("../models/Post");
const { listActivity } = require("../services/adminActivity");
const { readPage, readSearch, readDate } = require("../utils/listQuery");
const { feedHandler } = require("./feed");

const router = express.Router();

const MEMBER_FIELDS = "name email role createdAt lastActive skillLevel homeUniversity bio profilePic emailVerified hideFromSearch friends rsvpedTournaments";

const guard = (handler) => async (req, res, next) => {
	res.set("Cache-Control", "no-store");
	try {
		await handler(req, res, next);
	} catch (err) {
		console.error("[admin members]", err?.message || err);
		res.status(500).json({ message: "Something went wrong. Please try again." });
	}
};

router.param("id", (req, res, next, id) => {
	if (!/^[0-9a-f]{24}$/i.test(id)) return res.status(400).json({ message: "Invalid user ID format." });
	req.memberId = id.toLowerCase();
	next();
});

router.get("/comments", guard(async (req, res) => {
	const { page, limit, skip } = readPage(req.query);
	const found = await listActivity({ search: readSearch(req.query.q), flagged: req.query.show === "reported", spam: req.query.show === "spam", skip, limit });
	res.json({ ...found, page, limit });
}));

// One post, hidden or not, with every comment and reply.
const said = (c) => ({
	_id: c._id,
	authorId: c.authorId || "",
	authorName: c.authorName || "",
	text: c.content || "",
	at: c.timestamp,
	flagged: Boolean(c.isFlagged),
	spam: c.spamReasons || [],
});

router.get("/posts/:postId", guard(async (req, res) => {
	const { postId } = req.params;
	if (!/^[0-9a-f]{24}$/i.test(postId)) return res.status(400).json({ message: "Invalid post ID format." });
	const post = await Post.findById(postId).select("title content authorId authorName timestamp status visibility imageUrl imageUrls videoUrl audioUrl isFlagged spamReasons comments").lean();
	if (!post) return res.status(404).json({ message: "Post not found." });
	const images = post.imageUrls?.length ? post.imageUrls : [post.imageUrl].filter(Boolean);
	res.json({
		...said(post),
		title: post.title || "",
		status: post.status,
		visibility: post.visibility,
		images,
		hasVideoOrSound: Boolean(post.videoUrl || post.audioUrl),
		comments: (post.comments || []).map((c) => ({ ...said(c), replies: (c.replies || []).map(said) })),
	});
}));

// The spam rules were wrong about this comment or reply.
router.put("/comments/:commentId/not-spam", guard(async (req, res) => {
	const { commentId } = req.params;
	if (!/^[0-9a-f]{24}$/i.test(commentId)) return res.status(400).json({ message: "Invalid comment ID format." });
	const id = new mongoose.Types.ObjectId(commentId);
	const [comment, reply] = await Promise.all([
		Post.updateOne({ "comments._id": id }, { $unset: { "comments.$[c].spamReasons": "" } }, { arrayFilters: [{ "c._id": id }] }),
		Post.updateOne({ "comments.replies._id": id }, { $unset: { "comments.$[c].replies.$[r].spamReasons": "" } }, { arrayFilters: [{ "c.replies._id": id }, { "r._id": id }] }),
	]);
	if (!comment.matchedCount && !reply.matchedCount) return res.status(404).json({ message: "Comment not found." });
	res.json({ message: "Marked as not spam." });
}));

router.get("/members/:id", guard(async (req, res) => {
	const [member, posts] = await Promise.all([
		User.findById(req.memberId).select(MEMBER_FIELDS).lean(),
		Post.countDocuments({ authorId: req.memberId }),
	]);
	if (!member) return res.status(404).json({ message: "User not found" });
	const { friends, rsvpedTournaments, ...rest } = member;
	res.json({ ...rest, friendCount: friends?.length || 0, tournamentCount: rsvpedTournaments?.length || 0, postCount: posts });
}));

router.get("/members/:id/activity", guard(async (req, res) => {
	const { page, limit, skip } = readPage(req.query);
	const found = await listActivity({
		memberId: req.memberId,
		search: readSearch(req.query.q),
		kind: req.query.kind,
		from: readDate(req.query.from),
		to: readDate(req.query.to),
		skip,
		limit,
	});
	res.json({ ...found, page, limit });
}));

// The community feed exactly as this member gets it: the same code, run for them as an ordinary member.
router.get("/members/:id/feed", guard(async (req, res, next) => {
	if (!(await User.exists({ _id: req.memberId }))) return res.status(404).json({ message: "User not found" });
	req.user = { id: req.memberId, userId: req.memberId, role: "user" };
	await feedHandler(req, res, next);
}));

module.exports = router;
