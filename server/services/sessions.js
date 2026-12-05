// server/services/sessions.js
// Shared by every way of signing in: the access token, the user object the screens get, and a
// fresh session (access + refresh token).
const jwt = require("jsonwebtoken");
const RefreshToken = require("../models/RefreshToken");
const { JWT_SECRET } = require("../config/jwtSecret");

const generateAccessToken = (user) =>
	jwt.sign(
		{
			id: user._id.toString(),
			userId: user._id.toString(),
			role: user.role,
			name: user.name,
		},
		JWT_SECRET,
		{ expiresIn: "15m" }
	);

// hasPassword/emailVerified drive the password settings and the "confirm your email" banner;
// the password hash itself is never sent.
const userPayload = (user, overrides = {}) => ({
	id: user._id,
	name: user.name,
	firstName: user.firstName,
	lastName: user.lastName,
	internalId: user.internalId,
	email: user.email,
	skillLevel: user.skillLevel,
	role: user.role,
	profilePic: user.profilePic,
	// Only sent when the account has a value: older accounts stay undefined (no wizard).
	...(typeof user.onboardingComplete === "boolean" ? { onboardingComplete: user.onboardingComplete } : {}),
	emailVerified: Boolean(user.emailVerified),
	hasPassword: Boolean(user.password),
	...overrides,
});

const newSession = async (user) => ({
	accessToken: generateAccessToken(user),
	refreshToken: await RefreshToken.createToken(user),
});

module.exports = { generateAccessToken, userPayload, newSession };
