// Many students share one campus address, so a limit per address must leave room for a whole club, while
// one account being guessed at still gets stopped.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/jwtSecret");

jest.mock("../services/mailer", () => ({ sendEmail: jest.fn().mockResolvedValue({ sent: true }) }));
jest.mock("../services/databaseSearch", () => ({ findPlayers: jest.fn().mockResolvedValue([]), findPosts: jest.fn() }));
jest.mock("axios");

const axios = require("axios");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const clientIp = require("../middleware/clientIp");

const app = express();
app.set("trust proxy", 1);
app.use(clientIp);
app.use(express.json());
app.get("/ip", (req, res) => res.json({ ip: req.ip }));
app.use("/api/auth", require("../routes/auth"));
app.use("/api/search", require("../routes/search"));

const from = (test, address) => test.set("X-Forwarded-For", address);
const statuses = async (count, send) => {
	const seen = [];
	for (let i = 0; i < count; i += 1) seen.push((await send(i)).status);
	return [...new Set(seen)];
};

const savedRender = process.env.RENDER;
beforeEach(() => {
	User.find = jest.fn().mockResolvedValue([]);
	User.findOne = jest.fn(async ({ email }) => ({ _id: "690000000000000000000001", name: "Maya", email, password: "hash" }));
	User.findById = jest.fn().mockResolvedValue({ _id: "690000000000000000000001", name: "Maya" });
	jest.spyOn(User.prototype, "save").mockImplementation(async function save() { return this; });
	RefreshToken.createToken = jest.fn().mockResolvedValue("REFRESH");
	RefreshToken.findOne = jest.fn().mockResolvedValue({ user: "690000000000000000000001", token: "REFRESH", expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) });
	RefreshToken.verifyExpiration = jest.fn().mockReturnValue(false);
	jest.spyOn(bcrypt, "compare").mockImplementation(async (typed) => typed === "right");
	jest.spyOn(bcrypt, "hash").mockResolvedValue("hash");
	jest.spyOn(console, "error").mockImplementation(() => {});
	axios.get.mockRejectedValue(new Error("no search service"));
	delete process.env.RENDER;
});
afterEach(() => {
	if (savedRender === undefined) delete process.env.RENDER;
	else process.env.RENDER = savedRender;
	jest.restoreAllMocks();
});

describe("whose address counts", () => {
	const ask = (headers) => request(app).get("/ip").set({ "X-Forwarded-For": "10.0.0.9", ...headers });

	it("is the visitor's own on Render, not the last proxy's", async () => {
		process.env.RENDER = "true";
		expect((await ask({ "CF-Connecting-IP": "203.0.113.7" })).body.ip).toBe("203.0.113.7");
		expect((await ask({ "CF-Connecting-IP": "2001:db8::7" })).body.ip).toBe("2001:db8::7");
	});

	it("ignores a header that is not an address, and the header anywhere else than on Render", async () => {
		process.env.RENDER = "true";
		expect((await ask({ "CF-Connecting-IP": "me" })).body.ip).toBe("10.0.0.9");
		expect((await ask({})).body.ip).toBe("10.0.0.9");
		delete process.env.RENDER;
		expect((await ask({ "CF-Connecting-IP": "203.0.113.7" })).body.ip).toBe("10.0.0.9");
	});
});

describe("a club on one network", () => {
	const login = (address, email, password) => from(request(app).post("/api/auth/login"), address).send({ email, password });

	it("can sign in all at once", async () => {
		expect(await statuses(60, (i) => login("198.51.100.1", `player${i}@gmu.edu`, "right"))).toEqual([200]);
	});

	it("can sign up all at once", async () => {
		User.findOne = jest.fn().mockResolvedValue(null);
		expect(await statuses(40, (i) => from(request(app).post("/api/auth/register"), "198.51.100.2").send({
			firstName: "New", lastName: "Player", email: `new${i}@gmu.edu`, password: "password1",
		}))).toEqual([201]);
	});

	it("can stay signed in", async () => {
		expect(await statuses(200, () => from(request(app).post("/api/auth/refreshtoken"), "198.51.100.3").send({ refreshToken: "REFRESH" }))).toEqual([200]);
	});

	it("can search while others search", async () => {
		const search = (id) => from(request(app).get("/api/search?q=ma"), "198.51.100.4")
			.set("Authorization", `Bearer ${jwt.sign({ id, userId: id }, JWT_SECRET)}`);
		expect(await statuses(100, () => search("690000000000000000000001"))).toEqual([200]);
		expect(await statuses(100, () => search("690000000000000000000002"))).toEqual([200]);
	});
});

describe("guessing", () => {
	const login = (address, email, password = "wrong") => from(request(app).post("/api/auth/login"), address).send({ email, password });

	it("one account's password stops after 10 wrong tries, and only for that account", async () => {
		expect(await statuses(10, () => login("198.51.100.5", "maya@gmu.edu"))).toEqual([400]);
		expect((await login("198.51.100.5", "MAYA@gmu.edu ".trim())).status).toBe(429);
		expect((await login("198.51.100.5", "ben@gmu.edu", "right")).status).toBe(200);
	});

	it("many accounts from one address stops too", async () => {
		expect(await statuses(100, (i) => login("198.51.100.6", `guess${i}@gmu.edu`))).toEqual([400]);
		expect((await login("198.51.100.6", "one-more@gmu.edu")).status).toBe(429);
	});
});

it("tries on a locked account don't use up the tries of everyone else on the network", async () => {
	const login = (email, password) => from(request(app).post("/api/auth/login"), "198.51.100.7").send({ email, password });
	expect(await statuses(110, () => login("maya@gmu.edu", "wrong"))).toEqual([400, 429]);
	expect((await login("ben@gmu.edu", "right")).status).toBe(200);
});

describe("two older accounts that differ only in capitals", () => {
	const account = (id, email, emailVerified) => ({ _id: id, name: "Maya", email, emailVerified, password: id });

	it("sign in to the confirmed one, whichever way the email is typed", async () => {
		const confirmed = account("690000000000000000000001", "Maya@gmu.edu", true);
		const other = account("690000000000000000000002", "maya@gmu.edu", false);
		User.find = jest.fn().mockResolvedValue([other, confirmed]);
		User.findOne = jest.fn(async ({ email }) => [other, confirmed].find((u) => u.email === email) || null);
		bcrypt.compare.mockImplementation(async (typed, hash) => typed === "right" && hash === confirmed._id);
		for (const email of ["maya@gmu.edu", "Maya@gmu.edu", "MAYA@gmu.edu"]) {
			const res = await from(request(app).post("/api/auth/login"), "198.51.100.8").send({ email, password: "right" });
			expect([email, res.status]).toEqual([email, 200]);
		}
	});
});
