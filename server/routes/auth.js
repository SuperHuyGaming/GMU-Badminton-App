const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { validateRegistration, validateLogin } = require("../middleware/validator");

const router = express.Router();

const authLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 10,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many attempts from this IP, please try again after 15 minutes." },
});

const { JWT_SECRET } = require("../config/jwtSecret");

// Helper to generate access token
const generateAccessToken = (user) => {
	return jwt.sign(
		{
			id: user._id.toString(),
			userId: user._id.toString(),
			role: user.role,
			name: user.name,
		},
		JWT_SECRET,
		{ expiresIn: "15m" },
	);
};

// POST: Register a new user
router.post("/register", authLimiter, validateRegistration, async (req, res, next) => {
	try {
		const { firstName, lastName, email, password, skillLevel } = req.body;

		let user = await User.findOne({ email });
		if (user) {
			return res.status(400).json({
				message: "An account with this email already exists.",
			});
		}

		const salt = await bcrypt.genSalt(10);
		const hashedPassword = await bcrypt.hash(password, salt);

		const name = firstName && lastName ? `${firstName} ${lastName}` : (req.body.name || "Unknown");
		const internalId = `UID-${Math.floor(10000 + Math.random() * 90000)}`;

		user = new User({
			name,
			firstName,
			lastName,
			internalId,
			email,
			password: hashedPassword,
			skillLevel: skillLevel || "D Level",
			onboardingComplete: false,
		});
		await user.save();

		const accessToken = generateAccessToken(user);
		const refreshToken = await RefreshToken.createToken(user);

		res.status(201).json({
			accessToken,
			refreshToken,
			user: {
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
			},
		});
	} catch (error) {
		next(error);
	}
});

// POST: Login an existing user
router.post("/login", authLimiter, validateLogin, async (req, res, next) => {
	try {
		const { email, password } = req.body;

		const user = await User.findOne({ email });
		if (!user) {
			return res
				.status(400)
				.json({ message: "Invalid email or password." });
		}

		const isMatch = await bcrypt.compare(password, user.password);
		if (!isMatch) {
			return res
				.status(400)
				.json({ message: "Invalid email or password." });
		}

		const accessToken = generateAccessToken(user);
		const refreshToken = await RefreshToken.createToken(user);

		res.json({
			accessToken,
			refreshToken,
			user: {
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
			},
		});
	} catch (error) {
		next(error);
	}
});

const refreshLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 60,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many refresh token requests, please try again later." },
});

// POST: Refresh Access Token
router.post("/refreshtoken", refreshLimiter, async (req, res, next) => {
	const { refreshToken: requestToken } = req.body;

	if (!requestToken || typeof requestToken !== "string") {
		return res.status(403).json({ message: "Refresh Token is required!" });
	}

	try {
		let refreshToken = await RefreshToken.findOne({ token: requestToken });

		if (!refreshToken) {
			return res
				.status(403)
				.json({ message: "Refresh token is not in database!" });
		}

		if (RefreshToken.verifyExpiration(refreshToken)) {
			await RefreshToken.findByIdAndDelete(refreshToken._id);
			return res.status(403).json({
				message:
					"Refresh token was expired. Please make a new signin request",
			});
		}

		let user = await User.findById(refreshToken.user);
		if (!user) {
			await RefreshToken.findByIdAndDelete(refreshToken._id);
			return res.status(403).json({ message: "User belonging to this token no longer exists" });
		}
		let newAccessToken = generateAccessToken(user);

		return res.status(200).json({
			accessToken: newAccessToken,
			refreshToken: refreshToken.token,
		});
	} catch (err) {
		next(err);
	}
});

// POST: Logout
router.post("/logout", async (req, res, next) => {
	try {
		const { refreshToken: requestToken } = req.body;
		if (requestToken && typeof requestToken === "string") {
			await RefreshToken.findOneAndDelete({ token: requestToken });
		}
		res.status(204).send();
	} catch (error) {
		next(error);
	}
});

module.exports = router;
