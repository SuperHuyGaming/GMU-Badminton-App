jest.mock("../models/User");
jest.mock("../models/RefreshToken");
jest.mock("../models/DeletedAccount");

const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { findOrLinkGoogleUser, GoogleAccountConflict, GoogleEmailUnverified, GoogleNoAccount, GoogleSignInTooOld, findByEmailAnyCase } = require("../services/googleAccounts");

const DeletedAccount = require("../models/DeletedAccount");

const deletedAt = (when) => {
	DeletedAccount.find = jest.fn(() => ({ lean: () => Promise.resolve(when ? [{ deletedAt: new Date(when) }] : []) }));
};

const SIGNUP = { signup: { firstName: "Maya", lastName: "Chen", skillLevel: "C Level" } };

const PROFILE = {
	sub: "google-sub-1",
	email: "maya@gmu.edu",
	emailVerified: true,
	name: "Maya Chen",
	givenName: "Maya",
	familyName: "Chen",
	picture: "https://lh3.googleusercontent.com/photo.jpg",
};

const stored = (overrides = {}) => ({
	_id: "660000000000000000000001",
	email: "maya@gmu.edu",
	name: "Maya Chen",
	password: "hash",
	emailVerified: true,
	profilePic: "",
	save: jest.fn().mockResolvedValue(undefined),
	...overrides,
});

beforeEach(() => {
	jest.clearAllMocks();
	deletedAt(null);
	User.findOne = jest.fn().mockResolvedValue(null);
	User.find = jest.fn().mockResolvedValue([]);
	RefreshToken.deleteMany = jest.fn().mockResolvedValue({});
	User.mockImplementation((data) => ({ ...data, _id: "660000000000000000000009", save: jest.fn().mockResolvedValue(undefined) }));
});

describe("findOrLinkGoogleUser", () => {
	it("will not recreate a deleted account from a Google sign-in made before the deletion", async () => {
		deletedAt(2_000_000);
		await expect(findOrLinkGoogleUser({ ...PROFILE, issuedAt: 1999 }, SIGNUP)).rejects.toBeInstanceOf(GoogleSignInTooOld);
		await expect(findOrLinkGoogleUser(PROFILE, SIGNUP)).rejects.toBeInstanceOf(GoogleSignInTooOld);
		expect(User).not.toHaveBeenCalled();
	});

	it("lets someone sign up again with a new Google sign-in after deleting", async () => {
		deletedAt(2_000_000);
		expect((await findOrLinkGoogleUser({ ...PROFILE, issuedAt: 2001 }, SIGNUP)).isNewUser).toBe(true);
	});

	it("refuses a Google account whose email Google has not verified", async () => {
		await expect(findOrLinkGoogleUser({ ...PROFILE, emailVerified: false })).rejects.toBeInstanceOf(GoogleEmailUnverified);
	});

	it("signs in the member already linked to this Google account", async () => {
		const user = stored({ googleId: "google-sub-1" });
		User.findOne = jest.fn().mockResolvedValue(user);
		const result = await findOrLinkGoogleUser(PROFILE);
		expect(User.findOne).toHaveBeenCalledWith({ googleId: "google-sub-1" });
		expect(result).toEqual({ user, isNewUser: false, passwordCleared: false });
	});

	it("links a confirmed member with the same email (any capitals), keeping their password", async () => {
		const user = stored({ email: "Maya@GMU.edu", emailVerified: true });
		User.find = jest.fn().mockResolvedValue([user]);

		const result = await findOrLinkGoogleUser(PROFILE);

		const query = User.find.mock.calls[0][0];
		expect(query.email).toBeInstanceOf(RegExp);
		expect(query.email.test("MAYA@gmu.EDU")).toBe(true);
		expect(query.email.test("xmaya@gmu.edu")).toBe(false); // anchored
		expect(user.googleId).toBe("google-sub-1");
		expect(user.password).toBe("hash");
		expect(user.save).toHaveBeenCalled();
		expect(RefreshToken.deleteMany).not.toHaveBeenCalled();
		expect(result.isNewUser).toBe(false);
	});

	it("an UNCONFIRMED account with that email may have been made by someone else: clear its password and sessions before linking", async () => {
		const user = stored({ emailVerified: false, password: "attacker-hash" });
		User.find = jest.fn().mockResolvedValue([user]);

		await findOrLinkGoogleUser(PROFILE);

		expect(user.password).toBeUndefined();
		expect(user.emailVerified).toBe(true);
		expect(user.emailVerifiedAt).toBeInstanceOf(Date);
		expect(user.googleId).toBe("google-sub-1");
		expect(RefreshToken.deleteMany).toHaveBeenCalledWith({ user: user._id });
		// Stamps the change, so access tokens issued before it can no longer change the password.
		expect(user.credentialsChangedAt).toBeInstanceOf(Date);
	});

	it("refuses when the email's account is linked to a different Google account", async () => {
		User.find = jest.fn().mockResolvedValue([stored({ googleId: "someone-else" })]);
		await expect(findOrLinkGoogleUser(PROFILE)).rejects.toBeInstanceOf(GoogleAccountConflict);
	});

	it("with two accounts differing only in capitals, uses the exact match", async () => {
		const exact = stored({ _id: "a", email: "maya@gmu.edu" });
		const other = stored({ _id: "b", email: "Maya@gmu.edu" });
		User.find = jest.fn().mockResolvedValue([other, exact]);
		const result = await findOrLinkGoogleUser(PROFILE);
		expect(result.user).toBe(exact);
	});

	it("with two accounts differing only in capitals and no exact match, refuses rather than guess", async () => {
		User.find = jest.fn().mockResolvedValue([stored({ email: "Maya@gmu.edu" }), stored({ email: "MAYA@gmu.edu" })]);
		await expect(findOrLinkGoogleUser(PROFILE)).rejects.toThrow(/different capitals/);
	});

	it("creates a new member from the Google profile, confirmed, with onboarding still to do", async () => {
		const result = await findOrLinkGoogleUser(PROFILE, SIGNUP);
		expect(result.isNewUser).toBe(true);
		const data = User.mock.calls[0][0];
		expect(data).toMatchObject({
			name: "Maya Chen",
			firstName: "Maya",
			lastName: "Chen",
			email: "maya@gmu.edu",
			googleId: "google-sub-1",
			emailVerified: true,
			profilePic: "https://lh3.googleusercontent.com/photo.jpg",
			onboardingComplete: false,
		});
		expect(data.password).toBeUndefined();
		expect(result.user.internalId).toMatch(/^UID-\d{5}$/);
		expect(result.user.save).toHaveBeenCalled();
	});

	it("stores the email in lower case and falls back to the email's name when Google gives no name", async () => {
		await findOrLinkGoogleUser({ ...PROFILE, email: "Sam.Rivera@GMU.edu", name: "", givenName: "", familyName: "" }, { signup: {} });
		const data = User.mock.calls[0][0];
		expect(data.email).toBe("sam.rivera@gmu.edu");
		expect(data.name).toBe("sam.rivera");
	});

	it("if two first sign-ins race, the loser finds the account the winner created", async () => {
		const winner = stored({ googleId: "google-sub-1" });
		User.mockImplementation((data) => ({ ...data, save: jest.fn().mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 })) }));
		User.findOne = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(winner);
		const result = await findOrLinkGoogleUser(PROFILE, SIGNUP);
		expect(result).toEqual({ user: winner, isNewUser: false, passwordCleared: false });
	});

	it("a confirmed account always beats an unconfirmed look-alike that differs only in capitals", async () => {
		const real = stored({ _id: "real", email: "Maya@gmu.edu", emailVerified: true });
		const squatter = stored({ _id: "squat", email: "maya@gmu.edu", emailVerified: false });
		User.find = jest.fn().mockResolvedValue([squatter, real]);
		const result = await findOrLinkGoogleUser(PROFILE);
		expect(result.user).toBe(real);
		expect(squatter.save).not.toHaveBeenCalled();
	});

	it("an unconfirmed look-alike cannot block Google sign-in for the confirmed owner", async () => {
		const real = stored({ _id: "real", email: "Maya@gmu.edu", emailVerified: true });
		const squatter = stored({ _id: "squat", email: "MAYA@gmu.edu", emailVerified: false });
		expect(await findByEmailAnyCase("maya@gmu.edu", [squatter, real])).toBe(real);
	});

	it("signs the pre-registered account out before AND after saving the link (a failure in between leaves no session)", async () => {
		const user = stored({ emailVerified: false });
		User.find = jest.fn().mockResolvedValue([user]);
		await findOrLinkGoogleUser(PROFILE);
		expect(RefreshToken.deleteMany).toHaveBeenCalledTimes(2);
		expect(RefreshToken.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(user.save.mock.invocationCallOrder[0]);
	});

	it("reports when it switched off an existing password, so the screen can explain it", async () => {
		const user = stored({ emailVerified: false, password: "old" });
		User.find = jest.fn().mockResolvedValue([user]);
		const result = await findOrLinkGoogleUser(PROFILE);
		expect(result.passwordCleared).toBe(true);
	});
});

describe("findOrLinkGoogleUser: no silent sign-up", () => {
	it("signing IN with a Google account that has no member account creates nothing and says so", async () => {
		await expect(findOrLinkGoogleUser(PROFILE)).rejects.toBeInstanceOf(GoogleNoAccount);
		expect(User).not.toHaveBeenCalled();
	});

	it("the no-account answer carries the Google name and email so the sign-up form can be filled in", async () => {
		const err = await findOrLinkGoogleUser(PROFILE).catch((e) => e);
		expect(err.profile).toEqual({ email: "maya@gmu.edu", firstName: "Maya", lastName: "Chen" });
	});

	it("signing UP creates the member with the names and skill level they confirmed", async () => {
		const result = await findOrLinkGoogleUser(PROFILE, { signup: { firstName: " Maya-Lin ", lastName: "Chen", skillLevel: "B Level" } });
		expect(result.isNewUser).toBe(true);
		expect(User.mock.calls[0][0]).toMatchObject({
			name: "Maya-Lin Chen",
			firstName: "Maya-Lin",
			lastName: "Chen",
			skillLevel: "B Level",
			googleId: "google-sub-1",
			emailVerified: true,
		});
	});

	it("signing up with a Google account that already has a member account just signs them in", async () => {
		const linked = stored({ googleId: "google-sub-1" });
		User.findOne = jest.fn().mockResolvedValue(linked);
		const result = await findOrLinkGoogleUser(PROFILE, SIGNUP);
		expect(result).toEqual({ user: linked, isNewUser: false, passwordCleared: false });
		expect(User).not.toHaveBeenCalled();
	});
});
