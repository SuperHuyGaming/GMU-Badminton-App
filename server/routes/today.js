// server/routes/today.js
// "Who's playing today": members say they're going or already here; Home lists them, friends first.
const express = require("express");
const PlayDay = require("../models/PlayDay");
const User = require("../models/User");
const { authMiddleware } = require("../middleware/auth");

const router = express.Router();

const HERE_FOR_MS = 3 * 60 * 60 * 1000; // "Here now" lasts 3 hours; after that they've likely gone home

// Today's date in Fairfax (YYYY-MM-DD), whatever time zone the server runs in.
const fairfaxDay = (now = new Date()) =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

// What a plan means right now: "going", "here", or null once a "Here now" is over 3 hours old.
const statusNow = (row, now) => {
	if (row.status !== "here") return "going";
	return row.hereAt && now - new Date(row.hereAt) < HERE_FOR_MS ? "here" : null;
};

const cleanEta = (eta) => (typeof eta === "string" ? eta.trim().slice(0, 20) : "");

router.get("/", authMiddleware, async (req, res, next) => {
	try {
		const now = new Date();
		const meId = req.user.id;
		const rows = await PlayDay.find({ day: fairfaxDay(now) });
		const me = await User.findById(meId, "friends");
		const friendIds = new Set((me?.friends || []).map(String));
		const people = await User.find({ _id: { $in: rows.map((r) => r.user) } }, "name profilePic skillLevel");
		const byId = new Map(people.map((u) => [String(u._id), u]));

		const going = [];
		const here = [];
		for (const row of rows) {
			const u = byId.get(String(row.user));
			const status = statusNow(row, now);
			if (!u || !status) continue; // deleted account, or left the gym
			const entry = {
				user: { _id: String(u._id), name: u.name, profilePic: u.profilePic || "", skillLevel: u.skillLevel },
				eta: row.eta || "",
				friend: friendIds.has(String(u._id)),
				me: String(u._id) === meId,
			};
			(status === "here" ? here : going).push(entry);
		}
		// You first, then friends, then everyone else by name.
		const order = (a, b) => b.me - a.me || b.friend - a.friend || a.user.name.localeCompare(b.user.name);
		going.sort(order);
		here.sort(order);

		const mine = rows.find((r) => String(r.user) === meId);
		const myStatus = mine ? statusNow(mine, now) : null;
		res.json({
			day: fairfaxDay(now),
			going,
			here,
			counts: { going: going.length, here: here.length },
			me: myStatus ? { status: myStatus, eta: mine.eta || "" } : null,
		});
	} catch (err) {
		next(err);
	}
});

router.put("/me", authMiddleware, async (req, res, next) => {
	try {
		const { status } = req.body || {};
		if (status !== "going" && status !== "here") {
			return res.status(400).json({ message: "Status must be going or here." });
		}
		const now = new Date();
		const key = { user: req.user.id, day: fairfaxDay(now) };
		const fields = { status, eta: cleanEta(req.body.eta) };
		if (status === "here") fields.hereAt = now;

		const existing = await PlayDay.findOne(key);
		if (existing) {
			await PlayDay.updateOne(key, status === "here" ? { $set: fields } : { $set: fields, $unset: { hereAt: 1 } });
		} else {
			try {
				await PlayDay.create({ ...key, ...fields });
			} catch (err) {
				if (err?.code !== 11000) throw err;
				await PlayDay.updateOne(key, { $set: fields }); // another tab created it first
			}
		}
		res.json({ status, eta: fields.eta });
	} catch (err) {
		next(err);
	}
});

router.delete("/me", authMiddleware, async (req, res, next) => {
	try {
		await PlayDay.deleteOne({ user: req.user.id, day: fairfaxDay() });
		res.json({ status: null });
	} catch (err) {
		next(err);
	}
});

module.exports = router;
module.exports.fairfaxDay = fairfaxDay;
