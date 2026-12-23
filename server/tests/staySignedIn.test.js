// A session lasts for 30 days after the app was last used, so people who play every week stay signed in
// and keep getting notifications.
const request = require("supertest");
const express = require("express");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");

const app = express();
app.use(express.json());
app.use("/api/auth", require("../routes/auth"));

const DAY = 24 * 60 * 60 * 1000;
const USER = "690000000000000000000001";
const inDays = (n) => new Date(Date.now() + n * DAY);
const refresh = () => request(app).post("/api/auth/refreshtoken").send({ refreshToken: "T" });
const session = (days) => {
	RefreshToken.findOne = jest.fn().mockResolvedValue({ _id: "s1", user: USER, token: "T", expiryDate: inDays(days) });
};
const daysLeft = (date) => Math.round((new Date(date) - Date.now()) / DAY);

beforeEach(() => {
	User.findById = jest.fn().mockResolvedValue({ _id: USER, name: "Maya" });
	RefreshToken.updateOne = jest.fn().mockResolvedValue({});
	RefreshToken.findByIdAndDelete = jest.fn().mockResolvedValue({});
	jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("a new session lasts 30 days", async () => {
	let saved;
	jest.spyOn(RefreshToken.prototype, "save").mockImplementation(async function save() { saved = this; return this; });
	await RefreshToken.createToken({ _id: USER });
	expect(daysLeft(saved.expiryDate)).toBe(30);
});

it("using the app starts the 30 days again, at most once a day", async () => {
	session(3);
	expect((await refresh()).status).toBe(200);
	const [filter, update] = RefreshToken.updateOne.mock.calls[0];
	expect(filter).toEqual({ _id: "s1" });
	expect(daysLeft(update.$set.expiryDate)).toBe(30);

	session(29.5);
	expect((await refresh()).status).toBe(200);
	expect(RefreshToken.updateOne).toHaveBeenCalledTimes(1);
});

it("a session nobody used for that long still ends", async () => {
	session(-1);
	expect((await refresh()).status).toBe(403);
	expect(RefreshToken.updateOne).not.toHaveBeenCalled();
});

it("a failed extension doesn't sign anyone out", async () => {
	session(3);
	RefreshToken.updateOne.mockRejectedValue(new Error("busy"));
	expect((await refresh()).status).toBe(200);
});
