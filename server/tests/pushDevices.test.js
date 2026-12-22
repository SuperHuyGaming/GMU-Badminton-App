// Which account a browser's notifications belong to, against a real database.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const pushRoutes = require("../routes/push");
const authRoutes = require("../routes/auth");
const { JWT_SECRET } = require("../config/jwtSecret");

const app = express();
app.use(express.json());
app.use("/api/push", pushRoutes);
app.use("/api/auth", authRoutes);

const device = (name) => ({ endpoint: `https://push.example/${name}`, keys: { auth: `a-${name}`, p256dh: `p-${name}` } });
const post = (user, path, body) =>
	request(app).post(`/api/push/${path}`).set("Authorization", `Bearer ${jwt.sign({ id: String(user._id) }, JWT_SECRET)}`).send(body);
const devicesOf = async (user) => (await User.findById(user._id).lean()).pushSubscriptions.map((s) => s.endpoint.split("/").pop());

let mongo;
let anna;
let ben;
jest.setTimeout(60000);
beforeAll(async () => {
	mongo = await MongoMemoryServer.create();
	// Jest cannot run the driver's dynamic import of "os", so hand it over directly.
	await mongoose.connect(mongo.getUri(), { runtimeAdapters: { os: require("os") } });
});
afterAll(async () => {
	await mongoose.disconnect();
	await mongo.stop();
});
beforeEach(async () => {
	await User.deleteMany({});
	[anna, ben] = await Promise.all(["Anna", "Ben"].map((name) => User.create({ name, email: `${name.toLowerCase()}@gmu.edu`, password: "Password1!" })));
});

it("moves a shared browser to the account that signs in on it, and leaves the first person's phone alone", async () => {
	await post(anna, "subscribe", device("shared-laptop")).expect(201);
	await post(anna, "subscribe", device("anna-phone")).expect(201);
	await post(ben, "subscribe", device("shared-laptop")).expect(201);
	expect(await devicesOf(anna)).toEqual(["anna-phone"]);
	expect(await devicesOf(ben)).toEqual(["shared-laptop"]);
});

it("stops only this device when someone signs out", async () => {
	await post(anna, "subscribe", device("laptop")).expect(201);
	await post(anna, "subscribe", device("phone")).expect(201);
	await post(anna, "unsubscribe", { endpoint: device("laptop").endpoint }).expect(200);
	expect(await devicesOf(anna)).toEqual(["phone"]);
});

it("keeps every device when two change at the same moment", async () => {
	await post(anna, "subscribe", device("laptop")).expect(201);
	await Promise.all([
		post(anna, "unsubscribe", { endpoint: device("laptop").endpoint }),
		post(anna, "subscribe", device("phone")),
		post(anna, "subscribe", device("tablet")),
	]);
	expect((await devicesOf(anna)).sort()).toEqual(["phone", "tablet"]);
});

it("only moves a browser for someone who has its keys", async () => {
	await post(anna, "subscribe", device("laptop")).expect(201);
	const { endpoint } = device("laptop");
	for (const keys of [{ auth: "", p256dh: "" }, { auth: " ", p256dh: "p-laptop" }]) await post(ben, "subscribe", { endpoint, keys }).expect(400);
	await post(ben, "subscribe", { endpoint, keys: { auth: "guess", p256dh: "p-laptop" } });
	await post(ben, "subscribe", { endpoint, keys: { auth: "a-laptop", p256dh: "guess" } });
	expect(await devicesOf(anna)).toEqual(["laptop"]);
});

it("registers a browser once, however many tabs ask", async () => {
	await Promise.all(Array.from({ length: 8 }, () => post(anna, "subscribe", device("laptop"))));
	expect(await devicesOf(anna)).toEqual(["laptop"]);
});

it("keeps only what sending needs, and takes new keys for a known browser", async () => {
	await post(anna, "subscribe", { ...device("laptop"), extra: "x".repeat(50) }).expect(201);
	await post(anna, "subscribe", { ...device("laptop"), keys: { auth: "new", p256dh: "newer" } }).expect(201);
	const { pushSubscriptions } = await User.findById(anna._id).lean();
	expect(pushSubscriptions).toEqual([{ endpoint: device("laptop").endpoint, expirationTime: null, keys: { auth: "new", p256dh: "newer" } }]);
});

describe("signing out with a browser's address", () => {
	const signOut = (body) => request(app).post("/api/auth/logout").send(body);
	beforeEach(async () => {
		await RefreshToken.deleteMany({});
		await post(anna, "subscribe", device("laptop")).expect(201);
		await post(anna, "subscribe", device("phone")).expect(201);
	});

	it("takes that browser off the account the session belonged to", async () => {
		const refreshToken = await RefreshToken.createToken(anna);
		await signOut({ refreshToken, pushEndpoint: device("laptop").endpoint }).expect(204);
		expect(await devicesOf(anna)).toEqual(["phone"]);
		expect(await RefreshToken.countDocuments()).toBe(0);
	});

	it("changes nobody's notifications without that person's own session", async () => {
		const { endpoint } = device("laptop");
		await signOut({ pushEndpoint: endpoint }).expect(204);
		await signOut({ refreshToken: "made-up", pushEndpoint: endpoint }).expect(204);
		await signOut({ refreshToken: await RefreshToken.createToken(ben), pushEndpoint: endpoint }).expect(204);
		await signOut({ refreshToken: await RefreshToken.createToken(anna), pushEndpoint: { $ne: "" } }).expect(204);
		expect(await devicesOf(anna)).toEqual(["laptop", "phone"]);
	});
});

it("says whether a browser is registered to the person asking", async () => {
	await post(anna, "subscribe", device("laptop")).expect(201);
	const { endpoint } = device("laptop");
	expect((await post(anna, "status", { endpoint }).expect(200)).body).toEqual({ registered: true });
	expect((await post(ben, "status", { endpoint }).expect(200)).body).toEqual({ registered: false });
	await post(anna, "status", { endpoint: { $ne: "" } }).expect(400);
	await request(app).post("/api/push/status").send({ endpoint }).expect(401);
});
