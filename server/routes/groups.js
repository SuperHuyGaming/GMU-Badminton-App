// server/routes/groups.js
// Group chats: friends start a group and talk together. Only current members can see a group,
// and each member sees only messages sent since they joined.
const express = require("express");
const mongoose = require("mongoose");
const xss = require("xss");
const rateLimit = require("express-rate-limit");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const User = require("../models/User");
const { authMiddleware } = require("../middleware/auth");
const { analyzeContent } = require("../utils/aiModeration");
const { sendPushToUser } = require("../utils/pushNotifications");

const { PERSON, groupView, messageView } = require("../services/groupViews");

const router = express.Router();

// Same pace limit as one-to-one messages.
const messageLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 100,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many messages sent, please slow down." },
});

// Reports: enough for real use, not enough to flood the admin queue.
const reportLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 20,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many reports, please try again later." },
});

const MAX_MEMBERS = 30;
const MIN_MEMBERS = 3; // you plus at least two friends

const cleanName = (name) => (typeof name === "string" ? name.trim().slice(0, 50) : "");

// What a member gets back about a group.

router.post("/", authMiddleware, async (req, res, next) => {
	try {
		const me = req.user.id;
		const ids = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds.map(String))].filter((x) => x !== me) : [];
		if (ids.some((x) => !mongoose.isValidObjectId(x))) return res.status(400).json({ message: "Some of those people aren't valid." });
		if (ids.length + 1 < MIN_MEMBERS) return res.status(400).json({ message: "Pick at least two friends for a group." });
		if (ids.length + 1 > MAX_MEMBERS) return res.status(400).json({ message: `A group can have up to ${MAX_MEMBERS} people.` });

		const creator = await User.findById(me, "friends");
		if (!creator) return res.status(404).json({ message: "Account not found." });
		const friends = new Set((creator.friends || []).map(String));
		if (ids.some((x) => !friends.has(x))) return res.status(403).json({ message: "You can only add your friends." });

		const now = new Date();
		const group = await GroupChat.create({
			name: cleanName(req.body.name),
			admin: me,
			members: [me, ...ids].map((user) => ({ user, joinedAt: now, lastReadAt: now })),
			createdAt: now,
			lastActivityAt: now,
		});
		await group.populate("members.user", PERSON);
		const view = groupView(group);
		const io = req.app.get("io");
		for (const m of view.members) io?.to(String(m.user._id)).emit("groupUpdated", view);
		res.status(201).json(view);
	} catch (err) {
		next(err);
	}
});

// What a member may see: messages since they joined, minus any an admin removed.
// Flagged messages still show, as in one-to-one chats; they go to the admin queue and skip push.
const visibleTo = (groupId, member) => ({
	group: groupId,
	timestamp: { $gte: member.joinedAt },
	isDeletedByAdmin: { $ne: true },
});


const PUSH_GAP_MS = 5 * 60 * 1000;

// Phone notifications for a new message: everyone but the sender who hasn't muted the group, at most
// once per 5 minutes per group. Each member's slot is claimed with one conditional update, so two
// messages sent at the same moment can't both notify the same person.
async function notifyMembers(group, senderId, view) {
	const now = new Date();
	const cutoff = new Date(now.getTime() - PUSH_GAP_MS);
	const firstName = (view.sender?.name || "Someone").trim().split(/\s+/)[0];
	const body = `${firstName}: ${view.kind === "photo" ? "Photo" : view.content}`.slice(0, 140);
	const payload = { title: group.name || "Group chat", body, url: `/messages?group=${group._id}`, tag: `group-${group._id}` };
	const targets = group.members.filter((m) => String(m.user) !== String(senderId) && !m.muted);
	await Promise.all(
		targets.map(async (m) => {
			const claimed = await GroupChat.updateOne(
				{
					_id: group._id,
					members: { $elemMatch: { user: m.user, muted: { $ne: true }, $or: [{ lastPushAt: null }, { lastPushAt: { $lte: cutoff } }] } },
				},
				{ $set: { "members.$.lastPushAt": now } },
			);
			if (claimed.modifiedCount === 1) await sendPushToUser(String(m.user), payload).catch(() => {});
		}),
	);
}

const tell = (io, userIds, event, payload) => {
	for (const u of userIds) io?.to(String(u)).emit(event, payload);
};

// Loads the group and checks the caller is in it. Sends the error reply and returns null if not.
async function loadMembership(req, res) {
	const { groupId } = req.params;
	if (!mongoose.isValidObjectId(groupId)) {
		res.status(400).json({ message: "That group link isn't valid." });
		return null;
	}
	const group = await GroupChat.findById(groupId);
	if (!group) {
		res.status(404).json({ message: "This group no longer exists." });
		return null;
	}
	const member = group.members.find((m) => String(m.user) === req.user.id);
	if (!member) {
		res.status(403).json({ message: "You're not in this group." });
		return null;
	}
	return { group, member };
}

router.get("/", authMiddleware, async (req, res, next) => {
	try {
		const groups = await GroupChat.find({ "members.user": req.user.id }).sort({ lastActivityAt: -1 }).populate("members.user", PERSON);
		const views = await Promise.all(
			groups.map(async (group) => {
				const member = group.members.find((m) => m.user && String(m.user._id) === req.user.id);
				const mine = { ...member.toObject(), user: member.user._id };
				const visible = visibleTo(group._id, mine);
				const [last, unread] = await Promise.all([
					GroupMessage.findOne(visible).sort({ timestamp: -1 }).populate("sender", PERSON),
					GroupMessage.countDocuments({ ...visible, timestamp: { $gte: mine.joinedAt, $gt: mine.lastReadAt }, sender: { $ne: mine.user } }),
				]);
				return { ...groupView(group), lastMessage: last ? messageView(last) : null, unread, muted: Boolean(mine.muted) };
			}),
		);
		res.json(views);
	} catch (err) {
		next(err);
	}
});

router.get("/:groupId", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		await found.group.populate("members.user", PERSON);
		res.json({ ...groupView(found.group), muted: Boolean(found.member.muted) });
	} catch (err) {
		next(err);
	}
});

router.get("/:groupId/messages", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		const { group, member } = found;
		const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
		const filter = visibleTo(group._id, member);
		if (req.query.before) {
			if (!mongoose.isValidObjectId(req.query.before)) return res.status(400).json({ message: "Bad page marker." });
			const pivot = await GroupMessage.findOne({ _id: req.query.before, group: group._id }, "timestamp");
			if (pivot) filter.$and = [{ $or: [{ timestamp: { $lt: pivot.timestamp } }, { timestamp: pivot.timestamp, _id: { $lt: pivot._id } }] }];
		}
		const page = await GroupMessage.find(filter).sort({ timestamp: -1, _id: -1 }).limit(limit + 1).populate("sender", PERSON);
		const hasMore = page.length > limit;
		res.json({
			messages: page.slice(0, limit).reverse().map(messageView),
			hasMore,
			readBy: group.members.map((m) => ({ user: String(m.user), lastReadAt: m.lastReadAt })),
		});
	} catch (err) {
		next(err);
	}
});

router.post("/:groupId/messages", authMiddleware, messageLimiter, async (req, res, next) => {
	try {
		const { content } = req.body;
		if (typeof content !== "string" || !content.trim()) return res.status(400).json({ message: "Message can't be empty." });
		if (content.trim().length > 2000) return res.status(400).json({ message: "Messages can be up to 2,000 characters." });
		const found = await loadMembership(req, res);
		if (!found) return;
		const { group } = found;

		const clean = xss(content.trim());
		// A moderation outage must not stop people talking; the message just goes unchecked.
		const check = await analyzeContent(clean).catch(() => null);
		const now = new Date();
		const msg = await GroupMessage.create({
			group: group._id,
			sender: req.user.id,
			kind: "text",
			content: clean,
			timestamp: now,
			isFlagged: Boolean(check?.isFlagged),
			flagReason: check?.reason || "",
			toxicityScore: check?.score || 0,
		});
		await GroupChat.updateOne(
			{ _id: group._id, "members.user": req.user.id },
			{ $set: { lastActivityAt: now, "members.$.lastReadAt": now } },
		);
		await msg.populate("sender", PERSON);
		const view = messageView(msg);
		tell(req.app.get("io"), group.members.map((m) => m.user), "groupMessage", view);
		res.status(201).json(view);
		// Flagged messages never reach anyone's lock screen, as in one-to-one chats.
		if (!msg.isFlagged) notifyMembers(group, req.user.id, view).catch((err) => console.error("Group push failed:", err.message));
	} catch (err) {
		next(err);
	}
});

const cleanReason = (reason) => (typeof reason === "string" ? xss(reason.trim()).slice(0, 300) : "");

// A member reports one message: it goes to the admin queue (routes/adminGroups.js).
router.post("/:groupId/messages/:messageId/report", authMiddleware, reportLimiter, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		if (!mongoose.isValidObjectId(req.params.messageId)) return res.status(400).json({ message: "That message link isn't valid." });
		const msg = await GroupMessage.findOne({ _id: req.params.messageId, ...visibleTo(found.group._id, found.member) });
		if (!msg) return res.status(404).json({ message: "Message not found." });
		if (msg.kind === "system" || String(msg.sender) === req.user.id) return res.status(400).json({ message: "You can't report that message." });
		const reason = cleanReason(req.body?.reason);
		// Once per member: a repeat changes nothing, so no one can keep re-flagging a dismissed message.
		// An existing reason (for example the automatic "toxic") is kept; reports carry their own reasons.
		await GroupMessage.updateOne(
			{ _id: msg._id, "reports.by": { $ne: req.user.id } },
			{
				$push: { reports: { by: req.user.id, reason, at: new Date() } },
				$set: { isFlagged: true, ...(!msg.flagReason && { flagReason: "Reported by a member" }) },
			},
		);
		res.json({ message: "Thanks. An admin will look at it." });
	} catch (err) {
		next(err);
	}
});

// A member reports the whole group. Each member counts once.
router.post("/:groupId/report", authMiddleware, reportLimiter, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		await GroupChat.updateOne(
			{ _id: found.group._id, "reports.by": { $ne: req.user.id } },
			{ $push: { reports: { by: req.user.id, reason: cleanReason(req.body?.reason), at: new Date() } } },
		);
		res.json({ message: "Thanks. An admin will look at this group." });
	} catch (err) {
		next(err);
	}
});

router.put("/:groupId/mute", authMiddleware, async (req, res, next) => {
	try {
		if (typeof req.body.muted !== "boolean") return res.status(400).json({ message: "Say true or false for muted." });
		const found = await loadMembership(req, res);
		if (!found) return;
		await GroupChat.updateOne({ _id: found.group._id, "members.user": req.user.id }, { $set: { "members.$.muted": req.body.muted } });
		res.json({ muted: req.body.muted });
	} catch (err) {
		next(err);
	}
});

router.put("/:groupId/read", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		const now = new Date();
		await GroupChat.updateOne({ _id: found.group._id, "members.user": req.user.id }, { $set: { "members.$.lastReadAt": now } });
		tell(req.app.get("io"), found.group.members.map((m) => m.user), "groupRead", { group: String(found.group._id), user: req.user.id, lastReadAt: now });
		res.json({ lastReadAt: now });
	} catch (err) {
		next(err);
	}
});

module.exports = router;
