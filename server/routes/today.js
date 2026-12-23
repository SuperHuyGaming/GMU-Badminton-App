// server/routes/today.js
// "Who's playing today": members say they're going or already here; Home lists them, friends first.
const express = require("express");
const PlayDay = require("../models/PlayDay");
const User = require("../models/User");
const Notification = require("../models/Notification");
const { sendPushToUser } = require("../utils/pushNotifications");
const { authMiddleware } = require("../middleware/auth");

const router = express.Router();

const HERE_FOR_MS = 3 * 60 * 60 * 1000; // "Here now" lasts 3 hours; after that they've likely gone home
const CROWD_FOR_MS = 45 * 60 * 1000; // a crowd report is only useful for 45 minutes
const CROWD_LEVELS = ["quiet", "normal", "packed"];

// Today's date in Fairfax (YYYY-MM-DD), whatever time zone the server runs in.
const fairfaxDay = (now = new Date()) =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

// What a plan means right now: "going", "here", or null when cancelled or a "Here now" is over 3 hours old.
const statusNow = (row, now) => {
	if (row.status === "off") return null;
	if (row.status !== "here") return "going";
	return row.hereAt && now - new Date(row.hereAt) < HERE_FOR_MS ? "here" : null;
};

const cleanEta = (eta) => (typeof eta === "string" ? eta.trim().slice(0, 20) : "");

// The newest crowd report under 45 minutes old from someone still at the gym, or null.
const latestCrowd = (rows, now) => {
	const fresh = rows.filter((r) => r.crowd && r.crowdAt && now - new Date(r.crowdAt) < CROWD_FOR_MS && statusNow(r, now) === "here");
	if (fresh.length === 0) return null;
	const newest = fresh.reduce((a, b) => (new Date(b.crowdAt) > new Date(a.crowdAt) ? b : a));
	return { level: newest.crowd, minutesAgo: Math.floor((now - new Date(newest.crowdAt)) / 60000) };
};

// The one alert a day: tell the member's friends they're going or already here.
// Never fails the save; a missed alert is better than a lost plan.
async function alertFriends(io, meId, status, eta) {
	try {
		const me = await User.findById(meId, "name friends hideFromSearch");
		if (me?.hideFromSearch) return; // not on the list, so there is nothing to show friends
		const friends = (me?.friends || []).map(String);
		if (friends.length === 0) return;
		const message =
			status === "here" ? `${me.name} is at the gym now.` : `${me.name} is going to the gym today${eta ? ` (${eta})` : ""}.`;
		const docs = friends.map((id) => ({ targetUserId: id, message, link: "/", type: "FRIEND_PLAYING_TODAY", actorId: String(meId) }));
		const saved = await Notification.insertMany(docs);
		for (const n of saved) io?.to(String(n.targetUserId)).emit("newNotification", n);
		// Phone pushes in the background: never hold up the reply.
		for (const id of friends) {
			sendPushToUser(id, { title: "GMU Badminton", body: message, url: "/", tag: `today-${meId}` }).catch((err) =>
				console.error("Friend alert push failed:", err?.message || err)
			);
		}
	} catch (err) {
		console.error("Friend alert failed:", err?.message || err);
	}
}

router.get("/", authMiddleware, async (req, res, next) => {
	try {
		const now = new Date();
		const meId = req.user.id;
		const [rows, me] = await Promise.all([PlayDay.find({ day: fairfaxDay(now) }), User.findById(meId, "friends")]);
		const friendIds = new Set((me?.friends || []).map(String));
		const people = await User.find({ _id: { $in: rows.map((r) => r.user) } }, "name profilePic skillLevel hideFromSearch");
		const byId = new Map(people.map((u) => [String(u._id), u]));

		const going = [];
		const here = [];
		for (const row of rows) {
			const u = byId.get(String(row.user));
			const status = statusNow(row, now);
			if (!u || !status) continue; // deleted account, or left the gym
			if (u.hideFromSearch && String(u._id) !== meId) continue; // chose not to be listed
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
			crowd: latestCrowd(rows, now),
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

		// One plan per member per day: update it, or create it on the first tap.
		// Leaving "here" also drops their crowd report: they're no longer there to know.
		const update = status === "here" ? { $set: fields } : { $set: fields, $unset: { hereAt: 1, crowd: 1, crowdAt: 1 } };
		const result = await PlayDay.updateOne(key, update, { upsert: true });
		res.json({ status, eta: fields.eta });
		// Only the first plan of the day creates the row, so friends hear about it once.
		if (result?.upsertedCount) await alertFriends(req.app.get("io"), req.user.id, status, fields.eta);
	} catch (err) {
		next(err);
	}
});

router.delete("/me", authMiddleware, async (req, res, next) => {
	try {
		// Kept as "off" rather than deleted, so coming back the same day doesn't alert friends again.
		await PlayDay.updateOne({ user: req.user.id, day: fairfaxDay() }, { $set: { status: "off" }, $unset: { hereAt: 1, crowd: 1, crowdAt: 1 } });
		res.json({ status: null });
	} catch (err) {
		next(err);
	}
});

// Someone at the gym says how busy it is.
router.put("/crowd", authMiddleware, async (req, res, next) => {
	try {
		const { level } = req.body || {};
		if (!CROWD_LEVELS.includes(level)) return res.status(400).json({ message: "Crowd level must be quiet, normal or packed." });
		const now = new Date();
		const key = { user: req.user.id, day: fairfaxDay(now) };
		const mine = await PlayDay.findOne(key);
		if (!mine || statusNow(mine, now) !== "here") {
			return res.status(403).json({ message: "Tap Here now first, then say how busy it is." });
		}
		await PlayDay.updateOne(key, { $set: { crowd: level, crowdAt: now } });
		res.json({ crowd: { level, minutesAgo: 0 } });
	} catch (err) {
		next(err);
	}
});

module.exports = router;
module.exports.fairfaxDay = fairfaxDay;
