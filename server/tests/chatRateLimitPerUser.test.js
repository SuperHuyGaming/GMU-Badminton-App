// Chat and photo limits must count per signed-in user, not per network address: students on campus
// Wi-Fi share one address, so one busy group chat would stop everyone else there from sending.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/jwtSecret");

jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn() }));

const app = express();
app.use(express.json());
app.use("/api/messages", require("../routes/messages"));
app.use("/api/groups", require("../routes/groups"));
app.use("/api/upload", require("../routes/upload"));

const tokenFor = (id) => jwt.sign({ id, userId: id, role: "user" }, JWT_SECRET);
const anna = tokenFor("690000000000000000000001");
const ben = tokenFor("690000000000000000000002");
const GROUP = "690000000000000000000009";

// Each request is refused as invalid (400) after the limit has counted it, so no database is needed.
describe.each([
	["one-to-one messages", "/api/messages", 100],
	["group messages", `/api/groups/${GROUP}/messages`, 100],
	["group reports", "/api/groups/not-an-id/report", 20],
	["photo uploads", "/api/upload/image", 30],
])("%s", (_name, url, max) => {
	const send = async (token) => (await request(app).post(url).set("Authorization", `Bearer ${token}`).send({})).status;

	it("stops one person at the limit, and nobody else on the same network", async () => {
		for (let i = 0; i < max; i += 1) expect(await send(anna)).toBe(400);
		expect(await send(anna)).toBe(429);
		expect(await send(ben)).toBe(400);
	});
});
