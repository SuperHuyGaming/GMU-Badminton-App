const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/User");

const User = require("../models/User");
const { accountGuard } = require("../middleware/accountGuard");
const { JWT_SECRET } = require("../config/jwtSecret");

const ID = "660000000000000000000001";
const app = express();
app.use("/api", accountGuard);
app.all("*", (req, res) => res.json({ reached: true }));

const account = (result) => {
	User.findById = jest.fn(() => ({ select: () => ({ lean: () => result() }) }));
};
// A session from before the password changed must end at once, not up to 15 minutes later.
describe("after a password change", () => {
	const now = Math.floor(Date.now() / 1000);
	const callFrom = (iat) => request(app).get("/api/forum").set("Authorization", `Bearer ${jwt.sign({ userId: ID, role: "user", iat }, JWT_SECRET)}`);

	it("stops older sessions and keeps the one that changed it", async () => {
		account(() => Promise.resolve({ role: "user", credentialsChangedAt: new Date(now * 1000 + 400) }));
		expect((await callFrom(now - 60)).statusCode).toBe(401);
		expect((await callFrom(now)).statusCode).toBe(200);
	});
});

const call = (role, path = "/api/forum", options = {}) =>
	request(app).get(path).set("Authorization", `Bearer ${jwt.sign({ userId: ID, role }, JWT_SECRET, options)}`);

describe("accountGuard", () => {
	it.each([["user"], ["admin"]])("lets a current %s through", async (role) => {
		account(() => Promise.resolve({ role }));
		expect((await call(role)).statusCode).toBe(200);
	});

	it("stops a deleted account's token at once", async () => {
		account(() => Promise.resolve(null));
		expect((await call("user")).statusCode).toBe(401);
		expect((await call("user", "/api/auth/account")).statusCode).toBe(401);
	});

	it("stops a former admin's admin token at once", async () => {
		account(() => Promise.resolve({ role: "user" }));
		expect((await call("admin")).statusCode).toBe(401);
	});

	it("never blocks signing in or out", async () => {
		account(() => Promise.resolve(null));
		for (const path of ["/api/auth/login", "/api/auth/google/", "/api/auth/refreshtoken", "/api/auth/logout"]) {
			expect((await call("user", path)).statusCode).toBe(200);
		}
	});

	it("leaves guests and expired tokens to the route, without asking the database", async () => {
		account(() => Promise.resolve(null));
		expect((await request(app).get("/api/forum")).statusCode).toBe(200);
		expect((await call("user", "/api/forum", { expiresIn: -10 })).statusCode).toBe(200);
		expect(User.findById).not.toHaveBeenCalled();
	});

	it("does not let anyone through when the check fails", async () => {
		jest.spyOn(console, "error").mockImplementation(() => {});
		account(() => Promise.reject(new Error("db down")));
		expect((await call("admin")).statusCode).toBe(503);
	});
});
