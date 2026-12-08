// Admins looking into private chats. Mounted by routes/admin.js, which lets only admins through.
// An admin must say why before a chat opens. The answer goes in the access log (models/ChatAccess.js),
// and that entry is the only way to the text: no other admin route returns it. Looking changes nothing
// in the chat, so nothing is marked as read.
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const Message = require("../models/Message");
const ChatAccess = require("../models/ChatAccess");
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

// Turns ids into { _id, name }, for lists where some accounts may be gone.
const namesFor = async (ids) => {
	const people = await User.find({ _id: { $in: [...new Set(ids.map(String))] } }).select("name").lean();
	const names = new Map(people.map((p) => [String(p._id), p.name]));
	return (id) => ({ _id: String(id), name: names.get(String(id)) || "Deleted user" });
};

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
	const { user } = req.query;
	if (user !== undefined && !isId(user)) return res.status(400).json({ message: "Invalid user ID format." });

	const match = {};
	const search = readSearch(req.query.q);
	if (user) {
		const id = new mongoose.Types.ObjectId(user);
		match.$or = [{ sender: id }, { receiver: id }];
	}
	if (search) {
		const found = await User.find({ $or: [{ name: search }, { email: search }] }).select("_id").limit(PEOPLE_MATCHED).lean();
		const ids = found.map((p) => p._id);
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
	const person = await namesFor(rows.flatMap((r) => [r._id.a, r._id.b]));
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
	const person = await namesFor(entries.flatMap((e) => e.people));
	res.json({
		items: entries.map(({ _id, adminName, people, reason, openedAt }) => ({ _id, adminName, people: people.map(person), reason, openedAt })),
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
	const pass = await ChatAccess.findOne({ _id: req.params.id, admin: req.user.id, expiresAt: { $gt: new Date() } }).lean();
	if (!pass) return res.status(403).json({ message: "Your time to read this chat ran out. Open it again." });

	const filter = between(pass.people);
	const { before } = req.query;
	if (before !== undefined) {
		const last = isId(before) ? await Message.findOne({ _id: before, ...filter }).select("timestamp").lean() : null;
		if (!last) return res.status(400).json({ message: "That message isn't in this chat." });
		filter.$and = [{ $or: [{ timestamp: { $lt: last.timestamp } }, { timestamp: last.timestamp, _id: { $lt: last._id } }] }];
	}
	const found = await Message.find(filter)
		.select("sender receiver content timestamp isFlagged flagReason isDeletedByAdmin")
		.sort({ timestamp: -1, _id: -1 })
		.limit(MESSAGES_PER_PAGE + 1)
		.lean();
	const person = await namesFor(pass.people);
	res.json({
		people: pass.people.map(person),
		messages: found
			.slice(0, MESSAGES_PER_PAGE)
			.reverse()
			.map((m) => (m.isDeletedByAdmin ? { ...m, content: "Censored" } : m)),
		hasMore: found.length > MESSAGES_PER_PAGE,
		expiresAt: pass.expiresAt,
	});
}));

module.exports = router;
