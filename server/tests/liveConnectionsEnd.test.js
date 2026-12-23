// A live connection opened before a password change must not go on receiving the account's messages.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/jwtSecret");

jest.mock("../services/mailer", () => ({ sendEmail: jest.fn().mockResolvedValue({ sent: true }) }));
jest.mock("../services/authTokens", () => ({ ...jest.requireActual("../services/authTokens"), consumeToken: jest.fn() }));
jest.mock("../services/inviteFriends", () => ({ claimInvite: jest.fn(), befriendInviter: jest.fn() }), { virtual: true });

const bcrypt = require("bcryptjs");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { consumeToken } = require("../services/authTokens");

const ID = "690000000000000000000001";
const ended = [];
const io = { in: (room) => ({ disconnectSockets: (close) => ended.push([room, close]) }), to: () => ({ emit: () => {} }) };
const app = express();
app.set("io", io);
app.use(express.json());
app.use("/api/auth", require("../routes/auth"));
const signedIn = (test) => test.set("Authorization", `Bearer ${jwt.sign({ id: ID, userId: ID }, JWT_SECRET)}`);

let user;
beforeEach(() => {
	ended.length = 0;
	user = { _id: ID, name: "Maya", email: "maya@gmu.edu", password: "hash", save: jest.fn().mockResolvedValue() };
	User.findById = jest.fn().mockResolvedValue(user);
	User.findOneAndUpdate = jest.fn().mockResolvedValue(user);
	User.updateOne = jest.fn().mockResolvedValue({});
	RefreshToken.deleteMany = jest.fn().mockResolvedValue({});
	RefreshToken.createToken = jest.fn().mockResolvedValue("REFRESH");
	consumeToken.mockResolvedValue(ID);
	jest.spyOn(bcrypt, "compare").mockImplementation(async (typed) => typed === "right one");
	jest.spyOn(bcrypt, "hash").mockResolvedValue("hash");
});
afterEach(() => jest.restoreAllMocks());

it.each([
	["reset", () => request(app).post("/api/auth/reset-password").send({ token: "t".repeat(64), password: "password1" })],
	["changed", () => signedIn(request(app).post("/api/auth/change-password")).send({ currentPassword: "right one", newPassword: "password1" })],
	["set", () => signedIn(request(app).post("/api/auth/set-password")).send({ password: "password1" })],
])("ends when the password is %s", async (_name, send) => {
	const res = await send();
	expect([res.status, res.body.message]).toEqual([200, expect.any(String)]);
	expect(ended).toEqual([[ID, true]]);
});

it("stays when the current password was wrong", async () => {
	const res = await signedIn(request(app).post("/api/auth/change-password")).send({ currentPassword: "no", newPassword: "password1" });
	expect(res.status).toBe(400);
	expect(ended).toEqual([]);
});
