// Access tokens are trusted until they expire (15 minutes), so on their own they outlive a deleted
// account, a removed admin role or a password change. This runs before every API route and answers 401 for those
// tokens: the app then asks for a new token, which signs a deleted member out and gives a former
// admin an ordinary member's token.
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const { JWT_SECRET } = require("../config/jwtSecret");
const { issuedBeforeCredentialChange } = require("../services/sessions");

// Signing in or out must work whatever old token the browser still sends.
const OPEN_PATHS = new Set([
	"/auth/login",
	"/auth/register",
	"/auth/google",
	"/auth/test-login",
	"/auth/refreshtoken",
	"/auth/logout",
	"/auth/config",
	"/auth/forgot-password",
	"/auth/reset-password",
	"/auth/verify-email",
	"/status",
]);

const isTokenCurrent = async (decoded) => {
	const id = String(decoded?.userId || decoded?.id || "");
	if (!mongoose.isValidObjectId(id)) return false;
	const user = await User.findById(id).select("role credentialsChangedAt").lean();
	if (!user || issuedBeforeCredentialChange(decoded, user)) return false;
	return decoded.role !== "admin" || user.role === "admin";
};

// Mount at /api, so req.path starts after it.
const accountGuard = async (req, res, next) => {
	const header = req.header("Authorization");
	const path = req.path.toLowerCase().replace(/\/+$/, "");
	if (!header || req.method === "OPTIONS" || OPEN_PATHS.has(path)) return next();

	let decoded;
	try {
		decoded = jwt.verify(header.split(" ")[1], JWT_SECRET);
	} catch {
		// Missing, broken or expired: each route already decides what that means.
		return next();
	}

	try {
		if (await isTokenCurrent(decoded)) return next();
	} catch (err) {
		console.error("Account check failed:", err?.message || err);
		return res.status(503).json({ message: "Please try again in a moment." });
	}
	return res.status(401).json({ message: "Please sign in again." });
};

module.exports = { accountGuard, isTokenCurrent };
