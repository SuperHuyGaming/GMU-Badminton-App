// server/routes/testLogin.js
// Tester sign-in for staging and local machines only (see config/testLogin.js for the four locks).
// server.js mounts this router only when testLoginAllowed(); every request is checked again here.
const express = require("express");
const rateLimit = require("express-rate-limit");
const { testLoginAllowed, checkTestLogin } = require("../config/testLogin");
const { userPayload, newSession } = require("../services/sessions");
const { findByEmailAnyCase } = require("../services/googleAccounts");

const router = express.Router();

const testLoginLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 30,
	message: { message: "Too many attempts, please try again later." },
});

router.post("/test-login", testLoginLimiter, async (req, res, next) => {
	try {
		if (!testLoginAllowed(process.env)) return res.status(404).json({ message: "Not found" });

		const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
		const secret = req.get("X-Test-Login-Secret");
		if (!checkTestLogin(process.env, { secret, email })) {
			return res.status(403).json({ message: "Test sign-in refused." });
		}

		// Only existing accounts: testers sign up normally once; this never creates accounts.
		let user = null;
		try {
			user = await findByEmailAnyCase(email.toLowerCase());
		} catch (_) {
			user = null; // ambiguous capitals: refuse like an unknown email
		}
		if (!user) return res.status(403).json({ message: "Test sign-in refused." });

		console.log(`[test-login] ${email} signed in at ${new Date().toISOString()} from ${req.ip}`);
		res.json({ ...(await newSession(user)), user: userPayload(user) });
	} catch (error) {
		next(error);
	}
});

module.exports = router;
