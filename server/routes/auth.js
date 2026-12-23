const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { validateRegistration, validateLogin } = require("../middleware/validator");
const { authMiddleware } = require("../middleware/auth");
const { issueToken, consumeToken, countRecentTokens, ownerOf } = require("../services/authTokens");
const { sendEmail } = require("../services/mailer");
const { resetPasswordEmail, verifyEmailEmail } = require("../services/authEmails");
const {
	loginLimits, googleLimiter, registerLimiter, forgotLimiter, linkLimiter, accountLimiter, verifySendLimiter, refreshLimiter,
} = require("../middleware/authLimits");
const { getSiteUrl } = require("../utils/siteUrl");
const isEmail = require("../utils/isEmail");
const { generateAccessToken, userPayload, newSession, issuedBeforeCredentialChange } = require("../services/sessions");
const { verifyGoogleCredential } = require("../services/googleIdentity");
const { deleteAccount } = require("../services/accountDeletion");
const { befriendInviter, rememberInviter, claimInvite } = require("../services/invites");
const { reserveAdminDeletion, releaseAdminDeletion } = require("../services/adminDeletion");
const { saveNewMember } = require("../services/memberNumbers");
const {
	findOrLinkGoogleUser,
	findByEmailAnyCase,
	anyCase,
	GoogleAccountConflict,
	GoogleEmailAmbiguous,
	GoogleEmailUnverified,
	GoogleSignInTooOld,
	GoogleNoAccount,
} = require("../services/googleAccounts");
const { testLoginAllowed } = require("../config/testLogin");

const router = express.Router();

const RESET_TTL_MS = 30 * 60 * 1000;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const EMAILS_PER_HOUR = 3;
const HOUR_MS = 60 * 60 * 1000;
const MAX_NAME = 50;
const LONG_NAME = `Names must be ${MAX_NAME} characters or fewer.`;
const MIN_PASSWORD = 6;
// bcrypt reads only the first 72 bytes; anything longer would be silently ignored.
const MAX_PASSWORD_BYTES = 72;

const FORGOT_ANSWER = "If that email has an account, a reset link is on its way.";
const BAD_LINK = "This link is invalid or has expired.";
const GOOGLE_ONLY = "This account uses Google sign-in. Continue with Google, or use Forgot password to add a password.";
const NO_EMAIL_SERVICE = "Email is not set up yet. Please try again later.";

// What is wrong with a new password, or null when it is fine.
const passwordProblem = (value) => {
	if (typeof value !== "string" || value.length < MIN_PASSWORD) {
		return `Password must be at least ${MIN_PASSWORD} characters.`;
	}
	if (Buffer.byteLength(value, "utf8") > MAX_PASSWORD_BYTES) {
		return `Password must be at most ${MAX_PASSWORD_BYTES} characters.`;
	}
	return null;
};
const hashPassword = async (password) => bcrypt.hash(password, await bcrypt.genSalt(10));

const EMAIL_TAKEN = { code: "EMAIL_TAKEN", message: "An account with this email already exists." };
const ALREADY_CONFIRMED = "Your email is already confirmed.";

// The body's email without the spaces a phone keyboard adds.
const trimEmail = (req, _res, next) => {
	if (typeof req.body?.email === "string") req.body.email = req.body.email.trim();
	next();
};

// The account for an email in any capitals. Older accounts may differ only in capitals: a confirmed one wins, as
// with Google, then the exact spelling.
const findByEmail = async (email) => {
	const exact = await User.findOne({ email });
	if (exact?.emailVerified) return exact;
	try {
		return (await findByEmailAnyCase(email)) || exact;
	} catch (err) {
		if (err instanceof GoogleEmailAmbiguous) return exact;
		throw err;
	}
};

// Sends a confirmation link. Failures are logged, never shown: email is a convenience here.
async function sendVerificationEmail(userId, email) {
	const { token } = await issueToken({ userId, type: "verify", ttlMs: VERIFY_TTL_MS });
	const link = `${getSiteUrl()}/verify-email?token=${token}`;
	const { sent } = await sendEmail({ to: email, ...verifyEmailEmail(link) });
	return sent;
}

// POST: Register a new user
router.post("/register", registerLimiter, trimEmail, validateRegistration, async (req, res, next) => {
	try {
		const { email, password, skillLevel } = req.body;
		const [firstName, lastName] = [req.body.firstName, req.body.lastName].map((part) => (typeof part === "string" ? part.trim() : undefined));

		const problem = [firstName, lastName].some((part) => part?.length > MAX_NAME) ? LONG_NAME : passwordProblem(password);
		if (problem) return res.status(400).json({ message: problem });

		const taken = (await User.findOne({ email })) || (await User.find({ email: anyCase(email) })).length > 0;
		if (taken) return res.status(400).json(EMAIL_TAKEN);

		const hashedPassword = await hashPassword(password);

		const name = firstName && lastName ? `${firstName} ${lastName}` : (req.body.name || "Unknown");

		const user = new User({
			name,
			firstName,
			lastName,
			email: email.toLowerCase(),
			password: hashedPassword,
			skillLevel: skillLevel || "D Level",
			onboardingComplete: false,
			emailVerified: false,
		});
		// Friends with the inviter once this email is confirmed (see /verify-email).
		if (req.body.inviteCode) await rememberInviter(user, req.body.inviteCode);
		try {
			await saveNewMember(user);
		} catch (err) {
			// The same form sent twice at once.
			if (err?.code === 11000 && err.keyPattern?.email) return res.status(400).json(EMAIL_TAKEN);
			throw err;
		}

		const accessToken = generateAccessToken(user);
		const refreshToken = await RefreshToken.createToken(user);

		res.status(201).json({
			accessToken,
			refreshToken,
			user: userPayload(user, { emailVerified: false, hasPassword: true }),
		});

		// After the response: sign-up never waits on (or fails because of) the email service.
		sendVerificationEmail(user._id, user.email).catch((err) =>
			console.error("Sign-up confirmation email failed:", err?.message || err)
		);
	} catch (error) {
		next(error);
	}
});

// POST: Login an existing user
router.post("/login", trimEmail, loginLimits, validateLogin, async (req, res, next) => {
	try {
		const { email, password } = req.body;

		const user = await findByEmail(email);
		if (!user) {
			return res
				.status(400)
				.json({ message: "Invalid email or password." });
		}

		// Accounts made with Google have no password until the member sets one.
		if (!user.password) {
			return res.status(400).json({ message: GOOGLE_ONLY, code: "GOOGLE_ONLY" });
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
			user: userPayload(user),
		});
	} catch (error) {
		next(error);
	}
});

// Google sign-in is switched on per environment, without a code release (GOOGLE_AUTH_ENABLED).
const googleClientId = () => (process.env.GOOGLE_CLIENT_ID || "").trim();
const googleEnabled = () => String(process.env.GOOGLE_AUTH_ENABLED || "").trim().toLowerCase() === "true" && Boolean(googleClientId());

// GET: What the sign-in page should offer.
router.get("/config", (req, res) => {
	const enabled = googleEnabled();
	res.json({
		googleEnabled: enabled,
		googleClientId: enabled ? googleClientId() : null,
		testLoginEnabled: testLoginAllowed(process.env),
	});
});

const SKILL_LEVELS = ["D Level", "C Level", "B Level"];
// The names and skill level from the "sign up with Google" form, or an error message.
const googleSignupDetails = (body) => {
	const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
	const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
	if (!firstName || !lastName) return { problem: "First and last name are required." };
	if (firstName.length > MAX_NAME || lastName.length > MAX_NAME) return { problem: LONG_NAME };
	if (!SKILL_LEVELS.includes(body.skillLevel)) return { problem: "Choose a skill level." };
	return { signup: { firstName, lastName, skillLevel: body.skillLevel } };
};

// POST: Sign in with Google, or (mode "signup") create an account with Google. Signing in never
// creates an account: an unknown Google account gets NO_ACCOUNT, and the screen moves the person
// to sign-up with their Google name filled in.
router.post("/google", googleLimiter, async (req, res, next) => {
	if (!googleEnabled()) return res.status(404).json({ message: "Not found" });
	const body = req.body || {};
	const credential = body.credential;
	if (typeof credential !== "string" || credential.length === 0 || credential.length > 4096) {
		return res.status(400).json({ message: "Google sign-in failed. Please try again." });
	}

	let signup = null;
	if (body.mode === "signup") {
		const details = googleSignupDetails(body);
		if (details.problem) return res.status(400).json({ message: details.problem });
		signup = details.signup;
	}

	let profile;
	try {
		profile = await verifyGoogleCredential(credential, googleClientId());
	} catch (err) {
		console.error("Google token rejected:", err?.message || err);
		// The code lets the sign-up screen tell an expired Google sign-in apart from other errors.
		return res.status(400).json({ code: "GOOGLE_CREDENTIAL_INVALID", message: "Google sign-in failed. Please try again." });
	}

	try {
		const { user, isNewUser, passwordCleared } = await findOrLinkGoogleUser(profile, { signup });
		if (isNewUser && body.inviteCode) await befriendInviter(user, body.inviteCode, req.app.get("io"));
		res.json({ ...(await newSession(user)), user: userPayload(user), isNewUser, passwordCleared: Boolean(passwordCleared) });
		if (passwordCleared) dropLiveConnections(req, user._id);
	} catch (err) {
		if (err instanceof GoogleNoAccount) {
			return res.status(404).json({
				code: "NO_ACCOUNT",
				message: "There's no account for this Google account yet. Sign up to create one.",
				profile: err.profile,
			});
		}
		if (err instanceof GoogleSignInTooOld) {
			return res.status(400).json({ code: "GOOGLE_CREDENTIAL_INVALID", message: "Please press Continue with Google again." });
		}
		if (err instanceof GoogleAccountConflict) {
			return res.status(409).json({ message: "That email belongs to an account linked to a different Google account." });
		}
		if (err instanceof GoogleEmailAmbiguous) {
			return res.status(409).json({ message: "More than one account uses this email. Please contact the club to merge them." });
		}
		if (err instanceof GoogleEmailUnverified) {
			return res.status(400).json({ message: "Google sign-in failed. Please try again." });
		}
		next(err);
	}
});

// POST: Email a one-time reset link. Always the same answer, so it never reveals who is a member.
router.post("/forgot-password", forgotLimiter, async (req, res, next) => {
	try {
		const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
		if (!isEmail(email)) {
			return res.status(400).json({ message: "Please enter a valid email address." });
		}

		// Answer first, then look up and send: members and non-members get the same answer in the
		// same time.
		res.json({ message: FORGOT_ANSWER });

		try {
			const user = await findByEmail(email);
			if (!user) return;
			const recent = await countRecentTokens({ userId: user._id, type: "reset", windowMs: HOUR_MS });
			if (recent >= EMAILS_PER_HOUR) return;
			const { token } = await issueToken({ userId: user._id, type: "reset", ttlMs: RESET_TTL_MS });
			const link = `${getSiteUrl()}/reset-password?token=${token}`;
			await sendEmail({ to: user.email, ...resetPasswordEmail(link) });
		} catch (err) {
			console.error("Password reset email failed:", err?.message || err);
		}
	} catch (error) {
		next(error);
	}
});

// Closes the account's live connections, which would go on receiving its messages after the sessions ended. Do it
// after the answer: this device connects again with the new session in it.
const dropLiveConnections = (req, userId) => req.app.get("io")?.in(String(userId)).disconnectSockets(true);

// POST: Choose a new password from an emailed link. Signs the account out everywhere.
router.post("/reset-password", linkLimiter, async (req, res, next) => {
	try {
		const { token, password } = req.body || {};
		// Check the password first: a typo must not use up the one-time link.
		const problem = passwordProblem(password);
		if (problem) {
			return res.status(400).json({ message: problem });
		}

		const userId = await consumeToken({ token, type: "reset" });
		const user = userId ? await User.findById(userId) : null;
		if (!user) {
			return res.status(400).json({ message: BAD_LINK });
		}

		user.password = await hashPassword(password);
		user.credentialsChangedAt = new Date();
		user.pushSubscriptions = [];
		// Reading the email proves the address works.
		user.emailVerified = true;
		if (!user.emailVerifiedAt) user.emailVerifiedAt = new Date();
		await user.save();
		await RefreshToken.deleteMany({ user: user._id });
		await claimInvite(user._id, req.app.get("io"));

		res.json({ message: "Password updated. Please sign in." });
		dropLiveConnections(req, user._id);
	} catch (error) {
		next(error);
	}
});

// POST: Confirm an email address from an emailed link.
router.post("/verify-email", linkLimiter, async (req, res, next) => {
	try {
		const userId = await consumeToken({ token: req.body?.token, type: "verify" });
		const user = userId ? await User.findById(userId) : null;
		if (!user) {
			// Mail services open links to scan them, which uses the link up before the member taps it.
			const owner = await ownerOf({ token: req.body?.token, type: "verify" });
			if (owner && (await User.findById(owner))?.emailVerified) {
				return res.json({ message: ALREADY_CONFIRMED, emailVerified: true });
			}
			return res.status(400).json({ message: BAD_LINK });
		}

		user.emailVerified = true;
		user.emailVerifiedAt = new Date();
		await user.save();
		await claimInvite(user._id, req.app.get("io"));

		res.json({ message: "Email confirmed.", emailVerified: true });
	} catch (error) {
		next(error);
	}
});

// POST: Send (or resend) the confirmation link to the signed-in member.
router.post("/verify-email/send", authMiddleware, verifySendLimiter, async (req, res, next) => {
	try {
		const user = await User.findById(req.user.userId);
		if (!user) return res.status(404).json({ message: "Account not found." });

		if (user.emailVerified) {
			return res.json({ message: ALREADY_CONFIRMED, emailVerified: true });
		}

		const recent = await countRecentTokens({ userId: user._id, type: "verify", windowMs: HOUR_MS });
		if (recent >= EMAILS_PER_HOUR) {
			return res.status(429).json({ message: "Please wait before asking for another link." });
		}

		const sent = await sendVerificationEmail(user._id, user.email);
		if (!sent && process.env.NODE_ENV === "production") {
			return res.status(503).json({ message: NO_EMAIL_SERVICE });
		}
		res.json({ message: "Confirmation email sent." });
	} catch (error) {
		next(error);
	}
});

// GET: What the account has, for the settings screen and the banner.
router.get("/account", authMiddleware, async (req, res, next) => {
	try {
		const user = await User.findById(req.user.userId);
		if (!user) return res.status(404).json({ message: "Account not found." });

		res.json({
			email: user.email,
			hasPassword: Boolean(user.password),
			emailVerified: Boolean(user.emailVerified),
			googleLinked: Boolean(user.googleId),
		});
	} catch (error) {
		next(error);
	}
});

// Ends every session, and the notifications of every browser except the one at `pushEndpoint` ("" for
// none). An older app doesn't send it; then notifications stay as they are.
const signOutEverywhere = async (user, pushEndpoint) => {
	await RefreshToken.deleteMany({ user: user._id });
	if (typeof pushEndpoint === "string") {
		await User.updateOne({ _id: user._id }, { $pull: { pushSubscriptions: { endpoint: { $ne: pushEndpoint } } } });
	}
};

// POST: Add a password to an account that has none (one made with Google).
router.post("/set-password", authMiddleware, accountLimiter, async (req, res, next) => {
	try {
		const { password } = req.body || {};
		const problem = passwordProblem(password);
		if (problem) {
			return res.status(400).json({ message: problem });
		}

		// A session that started before the last credential change may not add a password (closes the
		// gap where a pre-registered account's old token sets one right after the owner links Google).
		const current = await User.findById(req.user.userId);
		if (!current) return res.status(404).json({ message: "Account not found." });
		if (issuedBeforeCredentialChange(req.user, current)) {
			return res.status(401).json({ message: "Please sign in again." });
		}

		// Write only if the account still has no password, in one step, so two requests can't race.
		const user = await User.findOneAndUpdate(
			{ _id: req.user.userId, $or: [{ password: { $exists: false } }, { password: null }, { password: "" }] },
			{ $set: { password: await hashPassword(password), credentialsChangedAt: new Date() } },
			{ new: true }
		);
		if (!user) {
			return res.status(400).json({ message: "This account already has a password." });
		}

		// A new way in was added: sign out every other device, keep this one.
		await signOutEverywhere(user, req.body?.pushEndpoint);
		res.json({ message: "Password set.", hasPassword: true, ...(await newSession(user)) });
		dropLiveConnections(req, user._id);
	} catch (error) {
		next(error);
	}
});

// POST: Change the password; the current one is required.
router.post("/change-password", authMiddleware, accountLimiter, async (req, res, next) => {
	try {
		const { currentPassword, newPassword } = req.body || {};
		const problem = passwordProblem(newPassword);
		if (problem) {
			return res.status(400).json({ message: problem });
		}

		const user = await User.findById(req.user.userId);
		if (!user) return res.status(404).json({ message: "Account not found." });
		if (issuedBeforeCredentialChange(req.user, user)) {
			return res.status(401).json({ message: "Please sign in again." });
		}
		if (!user.password) {
			return res.status(400).json({ message: "This account has no password yet. Use Set a password." });
		}

		const isMatch = typeof currentPassword === "string" && (await bcrypt.compare(currentPassword, user.password));
		if (!isMatch) {
			return res.status(400).json({ message: "Current password is incorrect." });
		}

		user.password = await hashPassword(newPassword);
		user.credentialsChangedAt = new Date();
		await user.save();
		// Sign out every other device (someone else may know the old password); keep this one.
		await signOutEverywhere(user, req.body?.pushEndpoint);
		res.json({ message: "Password changed.", ...(await newSession(user)) });
		dropLiveConnections(req, user._id);
	} catch (error) {
		next(error);
	}
});

// DELETE: Delete my account and everything I made. The member types their account email to
// confirm, plus their password when the account has one.
router.delete("/account", authMiddleware, accountLimiter, async (req, res, next) => {
	try {
		const { confirmEmail, password } = req.body || {};

		const user = await User.findById(req.user.userId);
		if (!user) return res.status(404).json({ message: "Account not found." });
		if (issuedBeforeCredentialChange(req.user, user)) {
			return res.status(401).json({ message: "Please sign in again." });
		}

		const typed = typeof confirmEmail === "string" ? confirmEmail.trim().toLowerCase() : "";
		if (!typed || typed !== String(user.email || "").trim().toLowerCase()) {
			return res.status(400).json({ message: "Type your account email exactly to confirm." });
		}
		if (user.password) {
			const isMatch = typeof password === "string" && (await bcrypt.compare(password, user.password));
			if (!isMatch) return res.status(400).json({ message: "Password is incorrect." });
		}
		const isAdmin = user.role === "admin";
		if (isAdmin && !(await reserveAdminDeletion(user._id))) {
			return res.status(400).json({ message: "You are the only admin. Make someone else an admin first." });
		}

		try {
			await deleteAccount(user._id, { io: req.app.get("io") || req.io });
		} catch (err) {
			if (isAdmin) await releaseAdminDeletion(user._id).catch(() => {});
			throw err;
		}
		req.io?.in(String(user._id)).disconnectSockets(true);
		res.json({ message: "Your account has been deleted." });
	} catch (error) {
		next(error);
	}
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
		await RefreshToken.extend(refreshToken);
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
		const { refreshToken: requestToken, pushEndpoint } = req.body;
		if (requestToken && typeof requestToken === "string") {
			const session = await RefreshToken.findOneAndDelete({ token: requestToken });
			// The browser they signed out of stops getting this account's notifications. The access token may
			// have expired by now, so the session itself says whose they are.
			if (session && pushEndpoint && typeof pushEndpoint === "string") {
				await User.updateOne({ _id: session.user }, { $pull: { pushSubscriptions: { endpoint: pushEndpoint } } });
			}
		}
		res.status(204).send();
	} catch (error) {
		next(error);
	}
});

module.exports = router;
