const request = require("supertest");
const express = require("express");

jest.mock("../models/User");
jest.mock("../models/RefreshToken");
jest.mock("../services/googleIdentity", () => ({ verifyGoogleCredential: jest.fn() }));
jest.mock("../services/invites", () => ({ befriendInviter: jest.fn().mockResolvedValue(true) }));
jest.mock("../services/googleAccounts", () => {
	class GoogleAccountConflict extends Error {}
	class GoogleEmailAmbiguous extends Error {}
	class GoogleEmailUnverified extends Error {}
	class GoogleSignInTooOld extends Error {}
	class GoogleNoAccount extends Error {
		constructor(profile) {
			super("No account");
			this.profile = profile;
		}
	}
	const actual = jest.requireActual("../services/googleAccounts");
	return { findOrLinkGoogleUser: jest.fn(), GoogleAccountConflict, GoogleEmailAmbiguous, GoogleEmailUnverified, GoogleNoAccount, GoogleSignInTooOld, findByEmailAnyCase: actual.findByEmailAnyCase };
});

const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { verifyGoogleCredential } = require("../services/googleIdentity");
const { findOrLinkGoogleUser, GoogleAccountConflict, GoogleEmailAmbiguous, GoogleEmailUnverified, GoogleNoAccount } = require("../services/googleAccounts");
const { befriendInviter } = require("../services/invites");
const authRoutes = require("../routes/auth");
const testLoginRoutes = require("../routes/testLogin");

const app = express();
app.set("trust proxy", true);
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/auth", testLoginRoutes);

let ip = 0;
const call = (method, path) => request(app)[method](path).set("X-Forwarded-For", `10.1.0.${++ip}`);

const member = (overrides = {}) => ({
	_id: "660000000000000000000001",
	name: "Maya Chen",
	email: "maya@gmu.edu",
	role: "user",
	onboardingComplete: true,
	emailVerified: true,
	...overrides,
});

const env = { ...process.env };
beforeEach(() => {
	jest.clearAllMocks();
	process.env = { ...env, GOOGLE_AUTH_ENABLED: "true", GOOGLE_CLIENT_ID: "client-123.apps.googleusercontent.com" };
	RefreshToken.createToken = jest.fn().mockResolvedValue("REFRESH");
	jest.spyOn(console, "log").mockImplementation(() => {});
	jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	process.env = { ...env };
	jest.restoreAllMocks();
});

describe("GET /api/auth/config", () => {
	it("tells the sign-in page whether Google is on and which client id to use", async () => {
		const res = await call("get", "/api/auth/config");
		expect(res.body).toEqual({ googleEnabled: true, googleClientId: "client-123.apps.googleusercontent.com", testLoginEnabled: false });
	});

	it("reports Google off when switched off or missing a client id, and test sign-in on only on staging", async () => {
		process.env.GOOGLE_AUTH_ENABLED = "false";
		process.env.APP_ENV = "staging";
		process.env.ENABLE_TEST_LOGIN = "true";
		const res = await call("get", "/api/auth/config");
		expect(res.body).toEqual({ googleEnabled: false, googleClientId: null, testLoginEnabled: true });
	});
});

describe("POST /api/auth/google", () => {
	it("is not there (404) while Google sign-in is switched off", async () => {
		process.env.GOOGLE_AUTH_ENABLED = "false";
		const res = await call("post", "/api/auth/google").send({ credential: "x" });
		expect(res.statusCode).toBe(404);
		expect(verifyGoogleCredential).not.toHaveBeenCalled();
	});

	it("checks the token against this environment's client id, then signs the member in", async () => {
		verifyGoogleCredential.mockResolvedValue({ sub: "g1", email: "maya@gmu.edu", emailVerified: true });
		findOrLinkGoogleUser.mockResolvedValue({ user: member(), isNewUser: false });

		const res = await call("post", "/api/auth/google").send({ credential: "id-token" });

		expect(res.statusCode).toBe(200);
		expect(verifyGoogleCredential).toHaveBeenCalledWith("id-token", "client-123.apps.googleusercontent.com");
		expect(res.body.accessToken).toEqual(expect.any(String));
		expect(res.body.refreshToken).toBe("REFRESH");
		expect(res.body.isNewUser).toBe(false);
		expect(res.body.user).toMatchObject({ email: "maya@gmu.edu", emailVerified: true, hasPassword: false });
	});

	it("returns isNewUser and onboardingComplete:false for a first-time Google member", async () => {
		verifyGoogleCredential.mockResolvedValue({ sub: "g2", email: "new@gmu.edu", emailVerified: true });
		findOrLinkGoogleUser.mockResolvedValue({ user: member({ email: "new@gmu.edu", onboardingComplete: false }), isNewUser: true });
		const res = await call("post", "/api/auth/google").send({ credential: "id-token" });
		expect(res.body.isNewUser).toBe(true);
		expect(res.body.user.onboardingComplete).toBe(false);
	});

	it("answers a bad, expired or foreign token with one generic message", async () => {
		verifyGoogleCredential.mockRejectedValue(new Error("Wrong recipient, payload audience != requiredAudience"));
		const res = await call("post", "/api/auth/google").send({ credential: "forged" });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe("Google sign-in failed. Please try again.");
		expect(res.body.code).toBe("GOOGLE_CREDENTIAL_INVALID");
		expect(JSON.stringify(res.body)).not.toContain("audience");
	});

	it("rejects a missing or non-string credential without calling Google", async () => {
		const res = await call("post", "/api/auth/google").send({ credential: { $gt: "" } });
		expect(res.statusCode).toBe(400);
		expect(verifyGoogleCredential).not.toHaveBeenCalled();
	});

	it("answers 409 when the email belongs to an account linked to another Google account", async () => {
		verifyGoogleCredential.mockResolvedValue({ sub: "g1", email: "maya@gmu.edu", emailVerified: true });
		findOrLinkGoogleUser.mockRejectedValue(new GoogleAccountConflict("conflict"));
		const res = await call("post", "/api/auth/google").send({ credential: "id-token" });
		expect(res.statusCode).toBe(409);
		expect(res.body.message).toBe("That email belongs to an account linked to a different Google account.");
	});
});

describe("POST /api/auth/google, more cases", () => {
	it("tells an existing member when their old password was switched off", async () => {
		verifyGoogleCredential.mockResolvedValue({ sub: "g1", email: "maya@gmu.edu", emailVerified: true });
		findOrLinkGoogleUser.mockResolvedValue({ user: member(), isNewUser: false, passwordCleared: true });
		const res = await call("post", "/api/auth/google").send({ credential: "id-token" });
		expect(res.body.passwordCleared).toBe(true);
	});

	it("explains capital-letter duplicates differently from a different Google account", async () => {
		verifyGoogleCredential.mockResolvedValue({ sub: "g1", email: "maya@gmu.edu", emailVerified: true });
		findOrLinkGoogleUser.mockRejectedValue(new GoogleEmailAmbiguous("dupes"));
		const res = await call("post", "/api/auth/google").send({ credential: "id-token" });
		expect(res.statusCode).toBe(409);
		expect(res.body.message).toBe("More than one account uses this email. Please contact the club to merge them.");
	});

	it("answers 400 (not 500) when Google has not verified the email", async () => {
		verifyGoogleCredential.mockResolvedValue({ sub: "g1", email: "maya@gmu.edu", emailVerified: false });
		findOrLinkGoogleUser.mockRejectedValue(new GoogleEmailUnverified("unverified"));
		const res = await call("post", "/api/auth/google").send({ credential: "id-token" });
		expect(res.statusCode).toBe(400);
	});
});

describe("POST /api/auth/test-login", () => {
	const SECRET = "letmein-123-letmein-123-xyz";
	const staging = { APP_ENV: "staging", ENABLE_TEST_LOGIN: "true", TEST_LOGIN_SECRET: SECRET, TEST_LOGIN_ALLOWLIST: "tester@gmu.edu" };

	it("does not exist (404) unless the switch is on, even with the right secret", async () => {
		const res = await call("post", "/api/auth/test-login").set("X-Test-Login-Secret", SECRET).send({ email: "tester@gmu.edu" });
		expect(res.statusCode).toBe(404);
	});

	it("on staging signs in an allow-listed tester with the secret, and logs the use", async () => {
		Object.assign(process.env, staging);
		User.find = jest.fn().mockResolvedValue([member({ email: "tester@gmu.edu" })]);
		const res = await call("post", "/api/auth/test-login").set("X-Test-Login-Secret", SECRET).send({ email: "tester@gmu.edu" });
		expect(res.statusCode).toBe(200);
		expect(res.body.refreshToken).toBe("REFRESH");
		expect(console.log.mock.calls.flat().join(" ")).toMatch(/test-login.*tester@gmu.edu/);
	});

	it("refuses a wrong secret or an email not on the list", async () => {
		Object.assign(process.env, staging);
		User.find = jest.fn().mockResolvedValue([member()]);
		const wrong = await call("post", "/api/auth/test-login").set("X-Test-Login-Secret", "nope").send({ email: "tester@gmu.edu" });
		expect(wrong.statusCode).toBe(403);
		expect(wrong.body.message).toBe("Test sign-in refused.");
		const stranger = await call("post", "/api/auth/test-login").set("X-Test-Login-Secret", SECRET).send({ email: "maya@gmu.edu" });
		expect(stranger.statusCode).toBe(403);
	});

	it("finds the tester's account whatever capitals they type", async () => {
		Object.assign(process.env, staging);
		User.find = jest.fn().mockResolvedValue([member({ email: "tester@gmu.edu" })]);
		const res = await call("post", "/api/auth/test-login").set("X-Test-Login-Secret", SECRET).send({ email: "Tester@GMU.edu" });
		expect(res.statusCode).toBe(200);
	});

	it("refuses an allowed tester email that has no account (it never creates accounts)", async () => {
		Object.assign(process.env, staging);
		User.find = jest.fn().mockResolvedValue([]);
		const res = await call("post", "/api/auth/test-login").set("X-Test-Login-Secret", SECRET).send({ email: "tester@gmu.edu" });
		expect(res.statusCode).toBe(403);
	});
});

describe("POST /api/auth/google: sign in vs sign up", () => {
	const PROFILE = { sub: "g9", email: "new@gmu.edu", emailVerified: true, givenName: "Sam", familyName: "Lee" };

	it("signing in never creates an account: no account yet gets NO_ACCOUNT with the Google name and email", async () => {
		verifyGoogleCredential.mockResolvedValue(PROFILE);
		findOrLinkGoogleUser.mockRejectedValue(new GoogleNoAccount({ email: "new@gmu.edu", firstName: "Sam", lastName: "Lee" }));

		const res = await call("post", "/api/auth/google").send({ credential: "id-token" });

		expect(res.statusCode).toBe(404);
		expect(res.body).toEqual({
			code: "NO_ACCOUNT",
			message: "There's no account for this Google account yet. Sign up to create one.",
			profile: { email: "new@gmu.edu", firstName: "Sam", lastName: "Lee" },
		});
		expect(findOrLinkGoogleUser).toHaveBeenCalledWith(PROFILE, { signup: null });
		expect(res.body.accessToken).toBeUndefined();
	});

	it("signing up passes the confirmed names and skill level on", async () => {
		verifyGoogleCredential.mockResolvedValue(PROFILE);
		findOrLinkGoogleUser.mockResolvedValue({ user: member({ email: "new@gmu.edu", onboardingComplete: false }), isNewUser: true });

		const res = await call("post", "/api/auth/google").send({
			credential: "id-token",
			mode: "signup",
			firstName: " Sam ",
			lastName: "Lee",
			skillLevel: "C Level",
		});

		expect(res.statusCode).toBe(200);
		expect(res.body.isNewUser).toBe(true);
		expect(findOrLinkGoogleUser).toHaveBeenCalledWith(PROFILE, { signup: { firstName: "Sam", lastName: "Lee", skillLevel: "C Level" } });
	});

	it("signing up through an invite link makes the new member the inviter's friend", async () => {
		verifyGoogleCredential.mockResolvedValue(PROFILE);
		const newMember = member({ email: "new@gmu.edu", onboardingComplete: false });
		findOrLinkGoogleUser.mockResolvedValue({ user: newMember, isNewUser: true });

		await call("post", "/api/auth/google")
			.send({ credential: "id-token", mode: "signup", firstName: "Sam", lastName: "Lee", skillLevel: "C Level", inviteCode: "AbCd2345" })
			.expect(200);
		expect(befriendInviter).toHaveBeenCalledWith(expect.objectContaining({ email: "new@gmu.edu" }), "AbCd2345", undefined);
	});

	it("does not use an invite code when an existing member signs in", async () => {
		verifyGoogleCredential.mockResolvedValue(PROFILE);
		findOrLinkGoogleUser.mockResolvedValue({ user: member(), isNewUser: false });
		befriendInviter.mockClear();
		await call("post", "/api/auth/google").send({ credential: "id-token", inviteCode: "AbCd2345" }).expect(200);
		expect(befriendInviter).not.toHaveBeenCalled();
	});

	it.each([
		[{ firstName: "", lastName: "Lee", skillLevel: "C Level" }, "First and last name are required."],
		[{ firstName: "Sam", lastName: "x".repeat(51), skillLevel: "C Level" }, "Names must be 50 characters or fewer."],
		[{ firstName: "Sam", lastName: "Lee", skillLevel: "Pro" }, "Choose a skill level."],
	])("refuses bad sign-up details %j before calling Google", async (details, message) => {
		const res = await call("post", "/api/auth/google").send({ credential: "id-token", mode: "signup", ...details });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe(message);
		expect(verifyGoogleCredential).not.toHaveBeenCalled();
	});
});
