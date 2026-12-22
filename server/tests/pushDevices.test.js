// Which account a browser's notifications belong to, against a real database.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");
const User = require("../models/User");
const pushRoutes = require("../routes/push");
const { JWT_SECRET } = require("../config/jwtSecret");

const app = express();
app.use(express.json());
app.use("/api/push", pushRoutes);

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

it("says whether a browser is registered to the person asking", async () => {
	await post(anna, "subscribe", device("laptop")).expect(201);
	const { endpoint } = device("laptop");
	expect((await post(anna, "status", { endpoint }).expect(200)).body).toEqual({ registered: true });
	expect((await post(ben, "status", { endpoint }).expect(200)).body).toEqual({ registered: false });
	await post(anna, "status", { endpoint: { $ne: "" } }).expect(400);
	await request(app).post("/api/push/status").send({ endpoint }).expect(401);
});
