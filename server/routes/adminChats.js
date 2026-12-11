// Admins looking into private chats. Mounted by routes/admin.js, which lets only admins through.
// An admin must say why before a chat opens. The answer goes in the access log (models/ChatAccess.js),
// and that entry is the only way to the text: no other admin route returns it. Looking changes nothing
// in the chat, so nothing is marked as read.
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Message = require("../models/Message");
const ChatAccess = require("../models/ChatAccess");
const GroupChat = require("../models/GroupChat");
const { memberNames } = require("../utils/memberNames");
const { readPage, readSearch, readDate } = require("../utils/listQuery");

const router = express.Router();

const PASS_MINUTES = 30;
const REASON_MIN = 5;
const REASON_MAX = 300;
const MESSAGES_PER_PAGE = 50;
const RECENT_DAYS = 90;
const PEOPLE_MATCHED = 500;

const isId = (value) => typeof value === "string" && /^[0-9a-f]{24}$/i.test(value);
const between = ([a, b]) => ({ $or: [{ sender: a, receiver: b }, { sender: b, receiver: a }] });

const guard = (handler) => async (req, res) => {
	res.set("Cache-Control", "no-store");
	try {
		await handler(req, res);
	} catch (err) {
		console.error("[admin chats]", err?.message || err);
		res.status(500).json({ message: "Something went wrong. Please try again." });
	}
};

// Who talks to whom: one row per pair of people, no text.
router.get("/", guard(async (req, res) => {
	const { page, limit, skip } = readPage(req.query);
	const { user, with: other } = req.query;
	if ([user, other].some((id) => id !== undefined && !isId(id)) || (other && !user)) return res.status(400).json({ message: "Invalid user ID format." });

	const match = {};
	const search = readSearch(req.query.q);
	if (user) {
		const id = new mongoose.Types.ObjectId(user);
		match.$or = other ? between([id, new mongoose.Types.ObjectId(other)]).$or : [{ sender: id }, { receiver: id }];
	}
	if (search) {
		const found = await User.find({ $or: [{ name: search }, { email: search }] }).select("_id").limit(PEOPLE_MATCHED).lean();
		// On one member's chats, a name searches the other person.
		const ids = found.map((p) => p._id).filter((id) => String(id) !== user?.toLowerCase());
		match.$and = [{ $or: [{ sender: { $in: ids } }, { receiver: { $in: ids } }] }];
	}
	const from = readDate(req.query.from);
	const to = readDate(req.query.to);
	if (from || to) match.timestamp = { ...(from && { $gte: from }), ...(to && { $lt: to }) };
	// Grouping every message ever sent would get slower each year.
	else if (!user && !search) match.timestamp = { $gte: new Date(Date.now() - RECENT_DAYS * 86400000) };

	const firstIsSmaller = { $lt: ["$sender", "$receiver"] };
	const [result] = await Message.aggregate([
		{ $match: match },
		{
			$group: {
				_id: {
					a: { $cond: [firstIsSmaller, "$sender", "$receiver"] },
					b: { $cond: [firstIsSmaller, "$receiver", "$sender"] },
				},
				count: { $sum: 1 },
				reported: { $sum: { $cond: ["$isFlagged", 1, 0] } },
				lastAt: { $max: "$timestamp" },
			},
		},
		{ $sort: { lastAt: -1, _id: 1 } },
		{ $facet: { items: [{ $skip: skip }, { $limit: limit }], total: [{ $count: "n" }] } },
	]);
	const rows = result?.items || [];
	const person = await memberNames(rows.flatMap((r) => [r._id.a, r._id.b]), { withEmail: true });
	res.json({
		items: rows.map(({ _id, count, reported, lastAt }) => ({
			_id: `${_id.a}-${_id.b}`,
			people: [person(_id.a), person(_id.b)],
			count,
			reported,
			lastAt,
		})),
		total: result?.total?.[0]?.n || 0,
		page,
		limit,
	});
}));

router.get("/access-log", guard(async (req, res) => {
	const { page, limit, skip } = readPage(req.query);
	const [entries, total] = await Promise.all([
		ChatAccess.find({}).sort({ openedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
		ChatAccess.countDocuments({}),
	]);
	const groupIds = [...new Set(entries.map((e) => e.group).filter(Boolean).map(String))];
	const [person, groups] = await Promise.all([
		memberNames(entries.flatMap((e) => e.people), { withEmail: true }),
		groupIds.length ? GroupChat.find({ _id: { $in: groupIds } }).select("name").lean() : [],
	]);
	const foundGroups = new Map(groups.map((g) => [String(g._id), g]));
	const groupInfo = (id) => {
		if (!id) return null;
		const key = String(id);
		const found = foundGroups.get(key);
		return { _id: key, name: found ? found.name?.trim() || "Unnamed group" : "Deleted group" };
	};
	res.json({
		items: entries.map(({ _id, adminName, people, group, reason, openedAt }) => ({
			_id,
			adminName,
			people: people.map((id) => person(id)),
			group: groupInfo(group),
			reason,
			openedAt,
		})),
		total,
		page,
		limit,
	});
}));

router.post("/open", guard(async (req, res) => {
	const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
	if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
		return res.status(400).json({ message: `Say why you need to read this chat (${REASON_MIN} to ${REASON_MAX} characters).` });
	}
	const given = req.body.people;
	if (!Array.isArray(given) || given.length !== 2 || !given.every(isId)) {
		return res.status(400).json({ message: "Choose a chat between two people." });
	}
	const people = given.map((id) => id.toLowerCase()).sort();
	if (people[0] === people[1]) return res.status(400).json({ message: "Choose a chat between two people." });
	if (!(await Message.exists(between(people)))) return res.status(404).json({ message: "These two people have no messages." });

	const admin = await User.findById(req.user.id).select("name").lean();
	const entry = await ChatAccess.create({
		admin: req.user.id,
		adminName: admin?.name || "Admin",
		people,
		reason,
		expiresAt: new Date(Date.now() + PASS_MINUTES * 60000),
	});
	res.status(201).json({ id: String(entry._id), expiresAt: entry.expiresAt });
}));

router.get("/open/:id", guard(async (req, res) => {
	if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid ID format." });
	// group: null, so a pass to read a group can never open a private chat between two of its members.
	const pass = await ChatAccess.findOne({ _id: req.params.id, admin: req.user.id, group: null, expiresAt: { $gt: new Date() } }).lean();
	if (!pass) return res.status(403).json({ message: "Your time to read this chat ran out. Open it again." });

	// The newest messages, or those `before`, `after` or `around` a given one.
	const pair = between(pass.people);
	const mode = ["before", "after", "around"].find((name) => req.query[name] !== undefined);
	let start = null;
	if (mode) {
		const from = req.query[mode];
		start = isId(from) ? await Message.findOne({ _id: from, ...pair }).select("timestamp").lean() : null;
		if (!start) return res.status(400).json({ message: "That message isn't in this chat." });
	}
	const size = mode === "around" ? MESSAGES_PER_PAGE / 2 : MESSAGES_PER_PAGE;
	const read = (op, idOp, order) => {
		const past = start && { $or: [{ timestamp: { [op]: start.timestamp } }, { timestamp: start.timestamp, _id: { [idOp]: start._id } }] };
		return Message.find(past ? { $and: [pair, past] } : pair)
			.select("sender receiver content timestamp isFlagged flagReason isDeletedByAdmin")
			.sort({ timestamp: order, _id: order })
			.limit(size + 1)
			.lean();
	};
	// "Around" includes the message itself.
	const older = mode === "after" ? [] : await read("$lt", mode === "around" ? "$lte" : "$lt", -1);
	const newer = mode === "after" || mode === "around" ? await read("$gt", "$gt", 1) : [];
	const shown = [...older.slice(0, size).reverse(), ...newer.slice(0, size)];
	const person = await memberNames(pass.people);
	res.json({
		people: pass.people.map(person),
		messages: shown.map((m) => (m.isDeletedByAdmin ? { ...m, content: "Censored" } : m)),
		hasMore: older.length > size,
		hasNewer: newer.length > size,
		expiresAt: pass.expiresAt,
	});
}));

module.exports = router;
