const request = require("supertest");
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

jest.mock("../models/User");
jest.mock("../models/RefreshToken");
jest.mock("../services/authTokens", () => ({
	issueToken: jest.fn(),
	consumeToken: jest.fn(),
	countRecentTokens: jest.fn(),
	ownerOf: jest.fn(),
}));
jest.mock("../services/mailer", () => ({ sendEmail: jest.fn() }));

const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { issueToken, consumeToken, countRecentTokens, ownerOf } = require("../services/authTokens");
const { sendEmail } = require("../services/mailer");
const { JWT_SECRET } = require("../config/jwtSecret");
const authRoutes = require("../routes/auth");

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);

const USER_ID = "660000000000000000000001";
const SAME_ANSWER = "If that email has an account, a reset link is on its way.";
const BAD_LINK = "This link is invalid or has expired.";
const bearer = (iat) => `Bearer ${jwt.sign(iat ? { userId: USER_ID, role: "user", iat } : { userId: USER_ID, role: "user" }, JWT_SECRET)}`;

// A stored user: a plain object with the fields the routes read, plus save().
const makeUser = (overrides = {}) => ({
	_id: USER_ID,
	name: "Maya Chen",
	email: "maya@example.com",
	role: "user",
	password: undefined,
	emailVerified: false,
	save: jest.fn().mockResolvedValue(undefined),
	...overrides,
});

// Each test uses its own client IP so the per-IP sign-in rate limit never trips across tests.
let ip = 0;
const call = (method, path) => request(app)[method](path).set("X-Forwarded-For", `10.0.0.${++ip}`);
app.set("trust proxy", true);

beforeEach(() => {
	jest.clearAllMocks();
	process.env.FRONTEND_URL = "https://staging.example.com";
	issueToken.mockResolvedValue({ token: "TOKEN123", expiresAt: new Date(Date.now() + 1000) });
	countRecentTokens.mockResolvedValue(0);
	ownerOf.mockResolvedValue(null);
	sendEmail.mockResolvedValue({ sent: true });
	RefreshToken.deleteMany = jest.fn().mockResolvedValue({});
	RefreshToken.createToken = jest.fn().mockResolvedValue("REFRESH");
	jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe("POST /api/auth/forgot-password", () => {
	it("emails a 30-minute reset link to a member and gives the standard answer", async () => {
		User.findOne = jest.fn().mockResolvedValue(makeUser({ password: "hash" }));

		const res = await call("post", "/api/auth/forgot-password").send({ email: "maya@example.com" });

		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe(SAME_ANSWER);
		expect(issueToken).toHaveBeenCalledWith({ userId: USER_ID, type: "reset", ttlMs: 30 * 60 * 1000 });
		const mail = sendEmail.mock.calls[0][0];
		expect(mail.to).toBe("maya@example.com");
		expect(mail.text).toContain("https://staging.example.com/reset-password?token=TOKEN123");
		expect(mail.html).toContain("https://staging.example.com/reset-password?token=TOKEN123");
	});

	it("gives the same answer for an unknown email and sends nothing (no member lookup by outsiders)", async () => {
		User.findOne = jest.fn().mockResolvedValue(null);
		User.find = jest.fn().mockResolvedValue([]);
		const res = await call("post", "/api/auth/forgot-password").send({ email: "nobody@example.com" });
		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe(SAME_ANSWER);
		expect(issueToken).not.toHaveBeenCalled();
		expect(sendEmail).not.toHaveBeenCalled();
	});

	it("stops after 3 reset emails an hour but still gives the same answer", async () => {
		User.findOne = jest.fn().mockResolvedValue(makeUser());
		countRecentTokens.mockResolvedValue(3);
		const res = await call("post", "/api/auth/forgot-password").send({ email: "maya@example.com" });
		expect(res.body.message).toBe(SAME_ANSWER);
		expect(sendEmail).not.toHaveBeenCalled();
	});

	it("still gives the same answer when the email service fails", async () => {
		User.findOne = jest.fn().mockResolvedValue(makeUser());
		sendEmail.mockRejectedValue(new Error("Resend down"));
		const res = await call("post", "/api/auth/forgot-password").send({ email: "maya@example.com" });
		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe(SAME_ANSWER);
	});

	it("rejects a missing or non-string email without a database lookup", async () => {
		User.findOne = jest.fn();
		const res = await call("post", "/api/auth/forgot-password").send({ email: { $ne: null } });
		expect(res.statusCode).toBe(400);
		expect(User.findOne).not.toHaveBeenCalled();
	});
});

describe("POST /api/auth/reset-password", () => {
	it("sets the new password, marks the email confirmed and signs the account out everywhere", async () => {
		const user = makeUser({ password: "old-hash" });
		consumeToken.mockResolvedValue(USER_ID);
		User.findById = jest.fn().mockResolvedValue(user);

		const res = await call("post", "/api/auth/reset-password").send({ token: "TOKEN123", password: "brand-new-pass" });

		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe("Password updated. Please sign in.");
		expect(consumeToken).toHaveBeenCalledWith({ token: "TOKEN123", type: "reset" });
		expect(await bcrypt.compare("brand-new-pass", user.password)).toBe(true);
		expect(user.emailVerified).toBe(true);
		expect(user.save).toHaveBeenCalled();
		expect(RefreshToken.deleteMany).toHaveBeenCalledWith({ user: USER_ID });
	});

	it("refuses a used, expired or unknown link", async () => {
		consumeToken.mockResolvedValue(null);
		const res = await call("post", "/api/auth/reset-password").send({ token: "nope", password: "brand-new-pass" });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe(BAD_LINK);
	});

	it("checks the password before using up the link, so a typo does not waste it", async () => {
		const res = await call("post", "/api/auth/reset-password").send({ token: "TOKEN123", password: "123" });
		expect(res.statusCode).toBe(400);
		expect(consumeToken).not.toHaveBeenCalled();
	});
});

describe("email verification", () => {
	it("POST /verify-email confirms the address from a valid link", async () => {
		const user = makeUser();
		consumeToken.mockResolvedValue(USER_ID);
		User.findById = jest.fn().mockResolvedValue(user);

		const res = await call("post", "/api/auth/verify-email").send({ token: "TOKEN123" });

		expect(res.statusCode).toBe(200);
		expect(res.body).toEqual({ message: "Email confirmed.", emailVerified: true });
		expect(consumeToken).toHaveBeenCalledWith({ token: "TOKEN123", type: "verify" });
		expect(user.emailVerified).toBe(true);
		expect(user.emailVerifiedAt).toBeInstanceOf(Date);
	});

	it("POST /verify-email refuses a bad link", async () => {
		consumeToken.mockResolvedValue(null);
		const res = await call("post", "/api/auth/verify-email").send({ token: "nope" });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe(BAD_LINK);
	});

	it("POST /verify-email says the email is confirmed when a mail scanner opened the link first", async () => {
		consumeToken.mockResolvedValue(null);
		ownerOf.mockResolvedValue(USER_ID);
		User.findById = jest.fn().mockResolvedValue(makeUser({ emailVerified: true }));
		const res = await call("post", "/api/auth/verify-email").send({ token: "TOKEN123" });
		expect(res.statusCode).toBe(200);
		expect(res.body).toEqual({ message: "Your email is already confirmed.", emailVerified: true });
		expect(ownerOf).toHaveBeenCalledWith({ token: "TOKEN123", type: "verify" });
	});

	it("POST /verify-email still refuses an old link while the email is not confirmed", async () => {
		consumeToken.mockResolvedValue(null);
		ownerOf.mockResolvedValue(USER_ID);
		User.findById = jest.fn().mockResolvedValue(makeUser());
		const res = await call("post", "/api/auth/verify-email").send({ token: "TOKEN123" });
		expect(res.statusCode).toBe(400);
	});

	it("POST /verify-email/send needs sign-in", async () => {
		const res = await call("post", "/api/auth/verify-email/send");
		expect(res.statusCode).toBe(401);
	});

	it("POST /verify-email/send emails a 24-hour link", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser({ password: "hash" }));
		const res = await call("post", "/api/auth/verify-email/send").set("Authorization", bearer());
		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe("Confirmation email sent.");
		expect(issueToken).toHaveBeenCalledWith({ userId: USER_ID, type: "verify", ttlMs: 24 * 60 * 60 * 1000 });
		expect(sendEmail.mock.calls[0][0].text).toContain("https://staging.example.com/verify-email?token=TOKEN123");
	});

	it("POST /verify-email/send says so when the email is already confirmed", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser({ emailVerified: true }));
		const res = await call("post", "/api/auth/verify-email/send").set("Authorization", bearer());
		expect(res.statusCode).toBe(200);
		expect(res.body).toEqual({ message: "Your email is already confirmed.", emailVerified: true });
		expect(sendEmail).not.toHaveBeenCalled();
	});

	it("POST /verify-email/send allows 3 links an hour", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser());
		countRecentTokens.mockResolvedValue(3);
		const res = await call("post", "/api/auth/verify-email/send").set("Authorization", bearer());
		expect(res.statusCode).toBe(429);
		expect(res.body.message).toBe("Please wait before asking for another link.");
	});
});

describe("account and passwords for signed-in members", () => {
	it("GET /account tells the screens what the account has, never the password hash", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser({ password: "secret-hash", googleId: "g-1", emailVerified: true }));
		const res = await call("get", "/api/auth/account").set("Authorization", bearer());
		expect(res.statusCode).toBe(200);
		expect(res.body).toEqual({ email: "maya@example.com", hasPassword: true, emailVerified: true, googleLinked: true });
		expect(JSON.stringify(res.body)).not.toContain("secret-hash");
	});

	it("POST /set-password adds a password to an account that has none", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser({ googleId: "g-1" }));
		User.findOneAndUpdate = jest.fn().mockResolvedValue(makeUser({ googleId: "g-1", password: "hash" }));
		const res = await call("post", "/api/auth/set-password").set("Authorization", bearer()).send({ password: "first-pass" });
		expect(res.statusCode).toBe(200);
		expect(res.body).toMatchObject({ message: "Password set.", hasPassword: true });
	});

	it("POST /change-password needs the current password", async () => {
		const user = makeUser({ password: await bcrypt.hash("current-pass", 4) });
		User.findById = jest.fn().mockResolvedValue(user);

		const wrong = await call("post", "/api/auth/change-password").set("Authorization", bearer())
			.send({ currentPassword: "nope-nope", newPassword: "next-pass" });
		expect(wrong.statusCode).toBe(400);
		expect(wrong.body.message).toBe("Current password is incorrect.");

		const right = await call("post", "/api/auth/change-password").set("Authorization", bearer())
			.send({ currentPassword: "current-pass", newPassword: "next-pass" });
		expect(right.statusCode).toBe(200);
		expect(right.body.message).toBe("Password changed.");
		expect(await bcrypt.compare("next-pass", user.password)).toBe(true);
	});
});

describe("hardening from the security reviews", () => {
	it("forgot-password answers before doing the lookup and email work (response time reveals nothing)", async () => {
		let release;
		User.findOne = jest.fn(() => new Promise((r) => { release = () => r(makeUser()); }));
		const res = await call("post", "/api/auth/forgot-password").send({ email: "maya@example.com" });
		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe(SAME_ANSWER);
		release(); // the account lookup only finishes after the answer was sent
		await new Promise((r) => setImmediate(r));
		await new Promise((r) => setImmediate(r));
		expect(sendEmail).toHaveBeenCalled();
	});

	it("change-password signs out every other device and returns a fresh session for this one", async () => {
		const user = makeUser({ password: await bcrypt.hash("current-pass", 4) });
		User.findById = jest.fn().mockResolvedValue(user);
		const res = await call("post", "/api/auth/change-password").set("Authorization", bearer())
			.send({ currentPassword: "current-pass", newPassword: "next-pass" });
		expect(res.statusCode).toBe(200);
		expect(RefreshToken.deleteMany).toHaveBeenCalledWith({ user: USER_ID });
		expect(res.body.accessToken).toEqual(expect.any(String));
		expect(res.body.refreshToken).toBe("REFRESH");
	});

	it("set-password writes only if the account still has no password (one atomic step) and signs out other devices", async () => {
		const updated = makeUser({ password: "new-hash" });
		User.findById = jest.fn().mockResolvedValue(makeUser());
		User.findOneAndUpdate = jest.fn().mockResolvedValue(updated);
		const res = await call("post", "/api/auth/set-password").set("Authorization", bearer()).send({ password: "first-pass" });
		expect(res.statusCode).toBe(200);
		const [filter, update] = User.findOneAndUpdate.mock.calls[0];
		expect(filter).toEqual({ _id: USER_ID, $or: [{ password: { $exists: false } }, { password: null }, { password: "" }] });
		expect(await bcrypt.compare("first-pass", update.$set.password)).toBe(true);
		expect(RefreshToken.deleteMany).toHaveBeenCalledWith({ user: USER_ID });
		expect(res.body.refreshToken).toBe("REFRESH");
	});

	it("set-password refuses when a password appeared meanwhile (the atomic step found nothing)", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser());
		User.findOneAndUpdate = jest.fn().mockResolvedValue(null);
		const res = await call("post", "/api/auth/set-password").set("Authorization", bearer()).send({ password: "first-pass" });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe("This account already has a password.");
	});

	it("refuses passwords longer than 72 bytes (bcrypt would silently ignore the rest)", async () => {
		const res = await call("post", "/api/auth/reset-password").send({ token: "TOKEN123", password: "x".repeat(73) });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe("Password must be at most 72 characters.");
		expect(consumeToken).not.toHaveBeenCalled();
	});

	it("verify-email/send answers 503 when email is not set up in production, instead of claiming it sent", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser());
		sendEmail.mockResolvedValue({ sent: false });
		const prev = process.env.NODE_ENV;
		process.env.NODE_ENV = "production";
		try {
			const res = await call("post", "/api/auth/verify-email/send").set("Authorization", bearer());
			expect(res.statusCode).toBe(503);
			expect(res.body.message).toBe("Email is not set up yet. Please try again later.");
		} finally {
			process.env.NODE_ENV = prev;
		}
	});
});

describe("tokens issued before a credential change cannot change the password", () => {
	const changedAt = new Date("2026-12-05T01:00:00Z");
	const before = Math.floor(changedAt.getTime() / 1000) - 60; // a token from a minute earlier

	it("set-password refuses an access token older than the last credential change (Google link of a pre-registered account)", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser({ googleId: "g-1", credentialsChangedAt: changedAt }));
		User.findOneAndUpdate = jest.fn();
		const res = await call("post", "/api/auth/set-password").set("Authorization", bearer(before)).send({ password: "first-pass" });
		expect(res.statusCode).toBe(401);
		expect(res.body.message).toBe("Please sign in again.");
		expect(User.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it("change-password refuses an access token older than the last credential change", async () => {
		const user = makeUser({ password: await bcrypt.hash("current-pass", 4), credentialsChangedAt: changedAt });
		User.findById = jest.fn().mockResolvedValue(user);
		const res = await call("post", "/api/auth/change-password").set("Authorization", bearer(before))
			.send({ currentPassword: "current-pass", newPassword: "next-pass" });
		expect(res.statusCode).toBe(401);
		expect(user.save).not.toHaveBeenCalled();
	});

	it("a token issued in or after the second of the change still works", async () => {
		User.findById = jest.fn().mockResolvedValue(makeUser({ googleId: "g-1", credentialsChangedAt: changedAt }));
		User.findOneAndUpdate = jest.fn().mockResolvedValue(makeUser({ password: "h" }));
		const res = await call("post", "/api/auth/set-password").set("Authorization", bearer(Math.floor(changedAt.getTime() / 1000)))
			.send({ password: "first-pass" });
		expect(res.statusCode).toBe(200);
	});

	it("reset, set and change password all stamp credentialsChangedAt", async () => {
		const resetUser = makeUser({ password: "old" });
		consumeToken.mockResolvedValue(USER_ID);
		User.findById = jest.fn().mockResolvedValue(resetUser);
		await call("post", "/api/auth/reset-password").send({ token: "TOKEN123", password: "brand-new-pass" });
		expect(resetUser.credentialsChangedAt).toBeInstanceOf(Date);

		User.findById = jest.fn().mockResolvedValue(makeUser());
		User.findOneAndUpdate = jest.fn().mockResolvedValue(makeUser({ password: "h" }));
		await call("post", "/api/auth/set-password").set("Authorization", bearer()).send({ password: "first-pass" });
		expect(User.findOneAndUpdate.mock.calls[0][1].$set.credentialsChangedAt).toBeInstanceOf(Date);

		const changeUser = makeUser({ password: await bcrypt.hash("current-pass", 4) });
		User.findById = jest.fn().mockResolvedValue(changeUser);
		await call("post", "/api/auth/change-password").set("Authorization", bearer()).send({ currentPassword: "current-pass", newPassword: "next-pass" });
		expect(changeUser.credentialsChangedAt).toBeInstanceOf(Date);
	});
});

describe("sign-up and sign-in changes", () => {
	it("login to an account with no password explains it uses Google", async () => {
		User.findOne = jest.fn().mockResolvedValue(makeUser({ googleId: "g-1" }));
		const res = await call("post", "/api/auth/login").send({ email: "maya@example.com", password: "whatever" });
		expect(res.statusCode).toBe(400);
		expect(res.body.code).toBe("GOOGLE_ONLY");
		expect(res.body.message).toBe("This account uses Google sign-in. Continue with Google, or use Forgot password to add a password.");
	});

	it("login returns emailVerified and hasPassword for the screens", async () => {
		User.findOne = jest.fn().mockResolvedValue(makeUser({ password: await bcrypt.hash("pw-123456", 4), emailVerified: true }));
		const res = await call("post", "/api/auth/login").send({ email: "maya@example.com", password: "pw-123456" });
		expect(res.statusCode).toBe(200);
		expect(res.body.user).toMatchObject({ emailVerified: true, hasPassword: true });
	});

	it("register sends a confirmation email and reports the address as not yet confirmed", async () => {
		User.findOne = jest.fn().mockResolvedValue(null);
		User.find = jest.fn().mockResolvedValue([]);
		// A saved model instance: the fields given, plus an id and save().
		User.mockImplementation((data) => ({ ...data, _id: "660000000000000000000002", save: jest.fn().mockResolvedValue(undefined) }));
		const res = await call("post", "/api/auth/register").send({ firstName: "Sam", lastName: "Rivera", email: "sam@example.com", password: "pw-123456" });
		expect(res.statusCode).toBe(201);
		expect(res.body.user).toMatchObject({ emailVerified: false, hasPassword: true });
		await new Promise((r) => setImmediate(r)); // the email is sent without delaying the response
		expect(issueToken).toHaveBeenCalledWith(expect.objectContaining({ type: "verify" }));
		expect(sendEmail.mock.calls[0][0].to).toBe("sam@example.com");
	});
});
