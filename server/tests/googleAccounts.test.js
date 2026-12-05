jest.mock("../models/User");
jest.mock("../models/RefreshToken");

const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { findOrLinkGoogleUser, GoogleAccountConflict } = require("../services/googleAccounts");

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
	User.findOne = jest.fn().mockResolvedValue(null);
	User.find = jest.fn().mockResolvedValue([]);
	RefreshToken.deleteMany = jest.fn().mockResolvedValue({});
	User.mockImplementation((data) => ({ ...data, _id: "660000000000000000000009", save: jest.fn().mockResolvedValue(undefined) }));
});

describe("findOrLinkGoogleUser", () => {
	it("refuses a Google account whose email Google has not verified", async () => {
		await expect(findOrLinkGoogleUser({ ...PROFILE, emailVerified: false })).rejects.toThrow(/not verified/i);
	});

	it("signs in the member already linked to this Google account", async () => {
		const user = stored({ googleId: "google-sub-1" });
		User.findOne = jest.fn().mockResolvedValue(user);
		const result = await findOrLinkGoogleUser(PROFILE);
		expect(User.findOne).toHaveBeenCalledWith({ googleId: "google-sub-1" });
		expect(result).toEqual({ user, isNewUser: false });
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
		await expect(findOrLinkGoogleUser(PROFILE)).rejects.toBeInstanceOf(GoogleAccountConflict);
	});

	it("creates a new member from the Google profile, confirmed, with onboarding still to do", async () => {
		const result = await findOrLinkGoogleUser(PROFILE);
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
		expect(data.internalId).toMatch(/^UID-\d{5}$/);
		expect(result.user.save).toHaveBeenCalled();
	});

	it("stores the email in lower case and falls back to the email's name when Google gives no name", async () => {
		await findOrLinkGoogleUser({ ...PROFILE, email: "Sam.Rivera@GMU.edu", name: "", givenName: "", familyName: "" });
		const data = User.mock.calls[0][0];
		expect(data.email).toBe("sam.rivera@gmu.edu");
		expect(data.name).toBe("sam.rivera");
	});

	it("if two first sign-ins race, the loser finds the account the winner created", async () => {
		const winner = stored({ googleId: "google-sub-1" });
		User.mockImplementation((data) => ({ ...data, save: jest.fn().mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 })) }));
		User.findOne = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(winner);
		const result = await findOrLinkGoogleUser(PROFILE);
		expect(result).toEqual({ user: winner, isNewUser: false });
	});
});
