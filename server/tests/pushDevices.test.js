// Which account a browser's notifications belong to, against a real database.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("web-push", () => ({ setVapidDetails: jest.fn(), sendNotification: jest.fn() }));
jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn(async () => ({ isFlagged: false, reason: "", score: 0 })) }));

const webpush = require("web-push");
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const pushRoutes = require("../routes/push");
const authRoutes = require("../routes/auth");
const messageRoutes = require("../routes/messages");
const { sendPushToUser } = require("../utils/pushNotifications");
const { findOrLinkGoogleUser } = require("../services/googleAccounts");
const { issueToken } = require("../services/authTokens");
const { JWT_SECRET } = require("../config/jwtSecret");

const app = express();
app.use(express.json());
app.use("/api/push", pushRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);

const device = (name) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { auth: `a-${name}`, p256dh: `p-${name}` } });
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
	webpush.sendNotification.mockReset().mockResolvedValue({ statusCode: 201 });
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

describe("which devices can be registered", () => {
	const at = (endpoint, keys = device("x").keys) => post(anna, "subscribe", { endpoint, keys });

	it("takes the addresses browsers give out", async () => {
		for (const endpoint of [
			"https://fcm.googleapis.com/fcm/send/1",
			"https://jmt17.google.com/fcm/send/2",
			"https://updates.push.services.mozilla.com/wpush/v2/3",
			"https://web.push.apple.com/4",
			"https://wns2-by3p.notify.windows.com/w/?token=5",
		]) await at(endpoint).expect(201);
		expect(await devicesOf(anna)).toHaveLength(5);
	});

	it("takes nothing else", async () => {
		for (const endpoint of [
			"https://push.example/1",
			"https://127.0.0.1/1",
			"https://fcm.googleapis.com.push.example/1",
			"https://fcm.googleapis.com@push.example/1",
			"https://notgoogle.com/1",
			"https://fcm.googleapis.com:8443/1",
			"https://",
			`https://fcm.googleapis.com/${"x".repeat(3000)}`,
		]) await at(endpoint).expect(400);
		await at(device("x").endpoint, { auth: "a".repeat(300), p256dh: "p" }).expect(400);
		expect(await devicesOf(anna)).toEqual([]);
	});

	it("keeps a person's ten newest", async () => {
		for (let n = 1; n <= 12; n += 1) await post(anna, "subscribe", device(`d${n}`)).expect(201);
		expect(await devicesOf(anna)).toEqual(Array.from({ length: 10 }, (_, i) => `d${i + 3}`));
	});
});

describe("sending", () => {
	const store = (user, ...devices) => User.updateOne({ _id: user._id }, { pushSubscriptions: devices });

	it("skips and forgets a stored device that isn't a browser's push service", async () => {
		await store(anna, { endpoint: "https://push.example/old", keys: { auth: "a", p256dh: "p" } }, device("laptop"));
		expect(await sendPushToUser(String(anna._id), { title: "Hi", body: "There" })).toMatchObject({ success: true, sentCount: 1 });
		expect(webpush.sendNotification.mock.calls.map(([d]) => d.endpoint)).toEqual([device("laptop").endpoint]);
		expect(await devicesOf(anna)).toEqual(["laptop"]);
	});

	it("keeps a device added while a message notification is on its way", async () => {
		await store(ben, device("old"));
		webpush.sendNotification.mockImplementation(async () => {
			await User.updateOne({ _id: ben._id }, { $push: { pushSubscriptions: device("new") } });
			throw Object.assign(new Error("gone"), { statusCode: 410 });
		});
		await User.updateOne({ _id: anna._id }, { friends: [ben._id] });
		await User.updateOne({ _id: ben._id }, { friends: [anna._id] });
		await request(app).post("/api/messages").set("Authorization", `Bearer ${jwt.sign({ id: String(anna._id) }, JWT_SECRET)}`).send({ receiverId: String(ben._id), content: "Court 2?" }).expect(200);
		for (let n = 0; n < 40 && (await devicesOf(ben)).includes("old"); n += 1) await new Promise((r) => setTimeout(r, 25));
		expect(await devicesOf(ben)).toEqual(["new"]);
	});
});

describe("when a password change signs out the other devices", () => {
	beforeEach(async () => {
		await User.updateOne({ _id: anna._id }, { password: await require("bcryptjs").hash("Password1!", 4) });
		for (const name of ["laptop", "phone"]) await post(anna, "subscribe", device(name)).expect(201);
	});
	const change = (body) =>
		request(app).post("/api/auth/change-password").set("Authorization", `Bearer ${jwt.sign({ userId: String(anna._id) }, JWT_SECRET)}`)
			.send({ currentPassword: "Password1!", newPassword: "Password2!", ...body }).expect(200);

	it("stops their notifications, and keeps them on here", async () => {
		await change({ pushEndpoint: device("laptop").endpoint });
		expect(await devicesOf(anna)).toEqual(["laptop"]);
	});

	it("stops all of them when notifications are off here", async () => {
		await change({ pushEndpoint: "" });
		expect(await devicesOf(anna)).toEqual([]);
	});

	it("changes nothing for an older app that doesn't say which browser it is", async () => {
		await change({});
		expect(await devicesOf(anna)).toEqual(["laptop", "phone"]);
	});

	it("stops every device after a reset by email", async () => {
		const { token } = await issueToken({ userId: anna._id, type: "reset", ttlMs: 60000 });
		await request(app).post("/api/auth/reset-password").send({ token, password: "Password2!" }).expect(200);
		expect(await devicesOf(anna)).toEqual([]);
	});

	it("stops every device when the owner takes over an unconfirmed account with Google", async () => {
		await User.updateOne({ _id: anna._id }, { emailVerified: false });
		await findOrLinkGoogleUser({ sub: "g1", email: "anna@gmu.edu", emailVerified: true, givenName: "Anna" });
		expect(await devicesOf(anna)).toEqual([]);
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
