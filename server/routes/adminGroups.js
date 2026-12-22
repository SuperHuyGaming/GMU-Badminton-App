// server/routes/adminGroups.js
// Admins and group chats. Mounted by routes/admin.js, which lets only admins through.
// The queues list flagged messages and reported groups without any text. To read a group an admin
// must give a reason, which is logged (models/ChatAccess.js) and opens the group for 30 minutes,
// the same rule as one-to-one chats (routes/adminChats.js).
const express = require("express");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const ChatAccess = require("../models/ChatAccess");
const User = require("../models/User");
const { memberNames } = require("../utils/memberNames");
const { readPage } = require("../utils/listQuery");
const { deleteIfAbandoned } = require("../services/groupMembership");

const router = express.Router();

const PASS_MINUTES = 30;
const REASON_MIN = 5;
const REASON_MAX = 300;
const MESSAGES_PER_PAGE = 50;

const isId = (value) => typeof value === "string" && /^[0-9a-f]{24}$/i.test(value);

const guard = (handler) => async (req, res) => {
	res.set("Cache-Control", "no-store");
	try {
		await handler(req, res);
	} catch (err) {
		console.error("[admin groups]", err?.message || err);
		res.status(500).json({ message: "Something went wrong. Please try again." });
	}
};

const groupNames = async (ids) => {
	const groups = await GroupChat.find({ _id: { $in: ids } }).select("name").lean();
	const found = new Map(groups.map((g) => [String(g._id), g]));
	return (gid) => ({ _id: String(gid), name: found.get(String(gid))?.name || (found.has(String(gid)) ? "Unnamed group" : "Deleted group") });
};

// Flagged group messages, newest first. No text: open the group with a reason to read it.
router.get("/flagged", guard(async (req, res) => {
	const { page, limit, skip } = readPage(req.query);
	const [found, total] = await Promise.all([
		GroupMessage.find({ isFlagged: true }).select("group sender timestamp flagReason reports").sort({ timestamp: -1, _id: -1 }).skip(skip).limit(limit).lean(),
		GroupMessage.countDocuments({ isFlagged: true }),
	]);
	// Reporters and their own words are shown, like reported groups; the message text is not.
	const reporters = found.flatMap((m) => (m.reports || []).map((r) => r.by));
	const [person, group] = await Promise.all([memberNames([...found.map((m) => m.sender).filter(Boolean), ...reporters]), groupNames(found.map((m) => m.group))]);
	res.json({
		items: found.map((m) => ({
			_id: String(m._id),
			group: group(m.group),
			sender: m.sender ? person(m.sender) : null,
			timestamp: m.timestamp,
			flagReason: m.flagReason,
			reports: (m.reports || []).map((r) => ({ by: person(r.by), reason: r.reason, at: r.at })),
		})),
		total,
		page,
		limit,
	});
}));

// Groups members reported, most reports first, with each reporter and their reason. No chat text.
router.get("/reported", guard(async (req, res) => {
	const { page, limit, skip } = readPage(req.query);
	const filter = { "reports.0": { $exists: true } };
	const [found, total] = await Promise.all([
		GroupChat.aggregate([
			{ $match: filter },
			{ $project: { name: 1, reports: 1, memberCount: { $size: "$members" }, reportCount: { $size: "$reports" }, lastReportAt: { $max: "$reports.at" } } },
			{ $sort: { reportCount: -1, lastReportAt: -1, _id: 1 } },
			{ $skip: skip },
			{ $limit: limit },
		]),
		GroupChat.countDocuments(filter),
	]);
	const person = await memberNames(found.flatMap((g) => g.reports.map((r) => r.by)));
	res.json({
		items: found.map((g) => ({
			...g,
			_id: String(g._id),
			name: g.name || "Unnamed group",
			reports: g.reports.map((r) => ({ by: person(r.by), reason: r.reason, at: r.at })),
		})),
		total,
		page,
		limit,
	});
}));

// The admin looked and found nothing to act on: the group leaves the queue.
router.put("/:id/reports/dismiss", guard(async (req, res) => {
	if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid group ID format." });
	const group = await GroupChat.findById(req.params.id).select("reports.by").lean();
	if (!group) return res.status(404).json({ message: "Group not found" });
	// Only the reports read above, so one that arrives at this moment stays in the queue.
	const dismissed = (group.reports || []).map((r) => r.by);
	await GroupChat.updateOne(
		{ _id: group._id },
		{ $pull: { reports: { by: { $in: dismissed } } }, $addToSet: { dismissedReporters: { $each: dismissed } } },
	);
	await deleteIfAbandoned(req.params.id);
	res.json({ message: "Reports dismissed." });
}));

router.put("/messages/:id/dismiss", guard(async (req, res) => {
	if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid message ID format." });
	const msg = await GroupMessage.findOneAndUpdate({ _id: req.params.id }, { $set: { isFlagged: false, flagReason: "" } }).select("group").lean();
	if (!msg) return res.status(404).json({ message: "Message not found" });
	await deleteIfAbandoned(msg.group);
	res.json({ message: "Report dismissed." });
}));

// Censor: members no longer see the message (it stays in the database). If everyone has left the
// group and this was the last thing to review, the emptied group is cleaned up, as after a dismiss.
router.delete("/messages/:id", guard(async (req, res) => {
	if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid message ID format." });
	const msg = await GroupMessage.findOneAndUpdate({ _id: req.params.id }, { $set: { isDeletedByAdmin: true, isFlagged: false } }, { new: true }).lean();
	if (!msg) return res.status(404).json({ message: "Message not found" });
	const group = await GroupChat.findById(msg.group).select("members.user").lean();
	for (const m of group?.members || []) req.io?.to(String(m.user)).emit("groupMessageRemoved", { group: String(msg.group), _id: String(msg._id) });
	await deleteIfAbandoned(msg.group);
	res.json({ message: "Message censored by admin" });
}));

// Opening a group to read it: a reason first, logged, valid for 30 minutes.
router.post("/open", guard(async (req, res) => {
	const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
	if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
		return res.status(400).json({ message: `Say why you need to read this group (${REASON_MIN} to ${REASON_MAX} characters).` });
	}
	if (!isId(req.body?.groupId)) return res.status(400).json({ message: "Choose a group." });
	const group = await GroupChat.findById(req.body.groupId).select("members.user").lean();
	if (!group) return res.status(404).json({ message: "This group no longer exists." });

	const admin = await User.findById(req.user.id).select("name").lean();
	const entry = await ChatAccess.create({
		admin: req.user.id,
		adminName: admin?.name || "Admin",
		people: group.members.map((m) => m.user),
		group: group._id,
		reason,
		expiresAt: new Date(Date.now() + PASS_MINUTES * 60000),
	});
	res.status(201).json({ id: String(entry._id), expiresAt: entry.expiresAt });
}));

router.get("/open/:id", guard(async (req, res) => {
	if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid ID format." });
	const pass = await ChatAccess.findOne({ _id: req.params.id, admin: req.user.id, group: { $ne: null }, expiresAt: { $gt: new Date() } }).lean();
	if (!pass) return res.status(403).json({ message: "Your time to read this group ran out. Open it again." });

	// The newest messages, or those `before`, `after` or `around` a given one (as for one-to-one chats),
	// so a reported message opens in view however many messages came after it.
	const mode = ["before", "after", "around"].find((name) => req.query[name] !== undefined);
	let start = null;
	if (mode) {
		const from = req.query[mode];
		start = isId(from) ? await GroupMessage.findOne({ _id: from, group: pass.group }).select("timestamp").lean() : null;
		if (!start) return res.status(400).json({ message: "That message isn't in this group." });
	}
	const size = mode === "around" ? MESSAGES_PER_PAGE / 2 : MESSAGES_PER_PAGE;
	const read = (op, idOp, order) => {
		const past = start && { $or: [{ timestamp: { [op]: start.timestamp } }, { timestamp: start.timestamp, _id: { [idOp]: start._id } }] };
		return GroupMessage.find(past ? { $and: [{ group: pass.group }, past] } : { group: pass.group })
			.select("sender kind content photoUrl timestamp isFlagged flagReason isDeletedByAdmin")
			.sort({ timestamp: order, _id: order })
			.limit(size + 1)
			.lean();
	};
	// "Around" includes the message itself.
	const older = mode === "after" ? [] : await read("$lt", mode === "around" ? "$lte" : "$lt", -1);
	const newer = mode === "after" || mode === "around" ? await read("$gt", "$gt", 1) : [];
	const shown = [...older.slice(0, size).reverse(), ...newer.slice(0, size)];
	const [person, group] = await Promise.all([memberNames(shown.map((m) => m.sender).filter(Boolean)), groupNames([pass.group])]);
	res.json({
		group: group(pass.group),
		messages: shown.map((m) => ({ ...m, sender: m.sender ? person(m.sender) : null, content: m.isDeletedByAdmin ? "Censored" : m.content, photoUrl: m.isDeletedByAdmin ? "" : m.photoUrl || "" })),
		hasMore: older.length > size,
		hasNewer: newer.length > size,
		expiresAt: pass.expiresAt,
	});
}));

module.exports = router;
