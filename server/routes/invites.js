// server/routes/invites.js
const express = require("express");
const rateLimit = require("express-rate-limit");
const { authMiddleware } = require("../middleware/auth");
const { inviteCodeFor, resetInviteCode, findInviter } = require("../services/invites");

const router = express.Router();

// Public lookups are cheap to guess at; keep guessing slow.
// Per address, and a whole club can open the same link on one campus network.
const lookupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });

router.get("/mine", authMiddleware, async (req, res, next) => {
	try {
		const code = await inviteCodeFor(req.user.id);
		if (!code) return res.status(404).json({ message: "Account not found." });
		res.json({ code });
	} catch (err) {
		next(err);
	}
});

// "New link": the old one stops working (e.g. it was posted somewhere public).
router.post("/mine/reset", authMiddleware, async (req, res, next) => {
	try {
		const code = await resetInviteCode(req.user.id);
		if (!code) return res.status(404).json({ message: "Account not found." });
		res.json({ code });
	} catch (err) {
		next(err);
	}
});

// The welcome page: only the inviter's first name and photo, nothing else.
router.get("/:code", lookupLimiter, async (req, res, next) => {
	try {
		const inviter = await findInviter(req.params.code);
		if (!inviter) return res.status(404).json({ message: "This invite link isn't valid." });
		res.json({ firstName: inviter.firstName || inviter.name?.split(/\s+/)[0] || "", profilePic: inviter.profilePic || "" });
	} catch (err) {
		next(err);
	}
});

module.exports = router;
