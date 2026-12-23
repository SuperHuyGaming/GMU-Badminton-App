// One email is one account, however it is typed.
const request = require("supertest");
const express = require("express");

jest.mock("../services/mailer", () => ({ sendEmail: jest.fn().mockResolvedValue({ sent: true }) }));
jest.mock("../services/authTokens", () => ({
	issueToken: jest.fn().mockResolvedValue({ token: "T" }), consumeToken: jest.fn(), countRecentTokens: jest.fn().mockResolvedValue(0),
}));

const bcrypt = require("bcryptjs");
const { sendEmail } = require("../services/mailer");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");

const app = express();
app.use(express.json());
app.use("/api/auth", require("../routes/auth"));

const MAYA = { _id: "690000000000000000000001", name: "Maya", email: "Maya@gmu.edu", password: "hash" };
const stored = (...users) => {
	User.findOne = jest.fn(async ({ email }) => users.find((u) => u.email === email) || null);
	User.find = jest.fn(async ({ email }) => users.filter((u) => email.test(u.email)));
};
const signUp = (over = {}) => request(app).post("/api/auth/register").send({
	firstName: "Maya", lastName: "Chen", email: "new@gmu.edu", password: "password1", ...over,
});
let saved;

beforeEach(() => {
	jest.clearAllMocks();
	saved = [];
	jest.spyOn(User.prototype, "save").mockImplementation(async function save() { saved.push(this.toObject()); return this; });
	RefreshToken.createToken = jest.fn().mockResolvedValue("REFRESH");
	jest.spyOn(bcrypt, "compare").mockResolvedValue(true);
	jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("signs in with other capitals than at sign-up, and with a space after it", async () => {
	stored(MAYA);
	for (const email of ["maya@gmu.edu", "MAYA@GMU.EDU", " Maya@gmu.edu "]) {
		const res = await request(app).post("/api/auth/login").send({ email, password: "x" });
		expect([email, res.status]).toEqual([email, 200]);
	}
});

it("signs in to the exact spelling when two old accounts differ only in capitals", async () => {
	stored(MAYA, { ...MAYA, _id: "690000000000000000000002", name: "Other", email: "maya@gmu.edu" });
	const res = await request(app).post("/api/auth/login").send({ email: "maya@gmu.edu", password: "x" });
	expect(res.body.user.name).toBe("Other");
	const unclear = await request(app).post("/api/auth/login").send({ email: "MAYA@gmu.edu", password: "x" });
	expect(unclear.status).toBe(400);
});

it("sends the reset link to the account's own address", async () => {
	stored(MAYA);
	await request(app).post("/api/auth/forgot-password").send({ email: "maya@gmu.edu" });
	await new Promise((r) => setTimeout(r, 30));
	expect(sendEmail.mock.calls[0][0].to).toBe("Maya@gmu.edu");
});

it("doesn't make a second account for the same email", async () => {
	stored(MAYA);
	const res = await signUp({ email: "maya@gmu.edu" });
	expect(res.body).toEqual({ code: "EMAIL_TAKEN", message: "An account with this email already exists." });
	expect(saved).toEqual([]);
});

it("saves a new email in small letters, without spaces", async () => {
	stored();
	expect((await signUp({ email: " New.Player@GMU.edu " })).status).toBe(201);
	expect(saved[0].email).toBe("new.player@gmu.edu");
});

it("saves names without the spaces around them, and refuses very long ones", async () => {
	stored();
	expect((await signUp({ firstName: " Maya ", lastName: "Chen " })).status).toBe(201);
	expect(saved[0]).toMatchObject({ name: "Maya Chen", firstName: "Maya", lastName: "Chen" });
	expect((await signUp({ firstName: "M".repeat(51) })).status).toBe(400);
});

it("tries another member number when the first is taken", async () => {
	stored();
	const numbers = [];
	User.prototype.save.mockImplementation(async function save() {
		numbers.push(this.internalId);
		if (numbers.length === 1) throw Object.assign(new Error("E11000"), { code: 11000, keyPattern: { internalId: 1 } });
		return this;
	});
	expect((await signUp()).status).toBe(201);
	expect(numbers).toHaveLength(2);
	expect(numbers.every((n) => /^UID-\d{5}$/.test(n))).toBe(true);
});

it("says so when the same email signs up twice at once", async () => {
	stored();
	User.prototype.save.mockRejectedValue(Object.assign(new Error("E11000"), { code: 11000, keyPattern: { email: 1 } }));
	const res = await signUp();
	expect([res.status, res.body.message]).toEqual([400, "An account with this email already exists."]);
});

it("refuses a password longer than the part that is checked", async () => {
	stored();
	const res = await signUp({ password: "é".repeat(40) });
	expect(res.status).toBe(400);
	expect(res.body.message).toMatch(/at most/);
});
