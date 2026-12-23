// server/services/authTokens.js
// Issue and redeem one-time links (password reset, email verification).
const crypto = require("crypto");
const AuthToken = require("../models/AuthToken");

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// A new link retires the user's earlier unused links of the same type, so only the newest works.
async function issueToken({ userId, type, ttlMs }) {
	const now = new Date();
	await AuthToken.updateMany({ userId, type, usedAt: null }, { $set: { usedAt: now } });
	const token = crypto.randomBytes(32).toString("hex");
	const expiresAt = new Date(now.getTime() + ttlMs);
	await AuthToken.create({ userId, type, tokenHash: hashToken(token), expiresAt });
	return { token, expiresAt };
}

// Marks the token used in the same step that checks it, so a link works exactly once even when
// two requests race. Returns the user's id, or null for an unknown, used, expired or wrong-type link.
async function consumeToken({ token, type }) {
	if (typeof token !== "string" || token.length === 0 || token.length > 200) return null;
	const now = new Date();
	const doc = await AuthToken.findOneAndUpdate(
		{ tokenHash: hashToken(token), type, usedAt: null, expiresAt: { $gt: now } },
		{ $set: { usedAt: now } }
	);
	return doc ? String(doc.userId) : null;
}

// The user a link was made for, used or not (until MongoDB removes it), or null.
async function ownerOf({ token, type }) {
	if (typeof token !== "string" || token.length === 0 || token.length > 200) return null;
	const doc = await AuthToken.findOne({ tokenHash: hashToken(token), type });
	return doc ? String(doc.userId) : null;
}

async function countRecentTokens({ userId, type, windowMs }) {
	return AuthToken.countDocuments({ userId, type, createdAt: { $gt: new Date(Date.now() - windowMs) } });
}

module.exports = { hashToken, issueToken, consumeToken, countRecentTokens, ownerOf };
