// One-to-one chat safety: only photos from our own uploads are marked as photos, and message text is
// always stored scrambled, once.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { startMongo } = require("./helpers/mongo");

jest.mock("../utils/aiModeration", () => ({
	analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false, reason: "", score: 0 }),
}));

const User = require("../models/User");
const Message = require("../models/Message");
const { encrypt } = require("../utils/encryption");
const messageRoutes = require("../routes/messages");
const adminRoutes = require("../routes/admin");
const { JWT_SECRET } = require("../config/jwtSecret");

const emitted = [];
const io = { to: () => ({ emit: (event, payload) => emitted.push({ event, payload }) }) };
const app = express();
app.use(express.json());
app.set("io", io);
app.use((req, _res, next) => {
	req.io = io;
	next();
});
app.use("/api/messages", messageRoutes);
app.use("/api/admin", adminRoutes);

const OURS = "https://res.cloudinary.com/our-club/image/upload/v1/gmu_badminton_live/court.png";
const LOCAL = "https://res.cloudinary.com/mock_cloud/image/upload/v1/local/1.png";

let mongo;
let anna;
let ben;
let admin;
const cloudBefore = process.env.CLOUDINARY_CLOUD_NAME;
const as = (user) => `Bearer ${jwt.sign({ id: String(user._id), role: user.role }, JWT_SECRET)}`;
const send = (content) => request(app).post("/api/messages").set("Authorization", as(anna)).send({ receiverId: String(ben._id), content });
const thread = () => request(app).get(`/api/messages/${ben._id}/${anna._id}?peek=1`).set("Authorization", as(ben));
const recent = () => request(app).get(`/api/messages/recent/${ben._id}`).set("Authorization", as(ben));
// What the database really holds, past the model's hooks.
const stored = (id) => Message.collection.findOne({ _id: new mongoose.Types.ObjectId(String(id)) });

jest.setTimeout(60000);
beforeAll(async () => {
	mongo = await startMongo();
	// Jest cannot run the driver's dynamic import of "os", so hand it over directly.
	await mongoose.connect(mongo.getUri(), { runtimeAdapters: { os: require("os") } });
});
afterAll(async () => {
	if (cloudBefore === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
	else process.env.CLOUDINARY_CLOUD_NAME = cloudBefore;
	await mongoose.disconnect();
	await mongo.stop();
});
beforeEach(async () => {
	process.env.CLOUDINARY_CLOUD_NAME = "our-club";
	emitted.length = 0;
	await Promise.all([User.deleteMany({}), Message.deleteMany({})]);
	const person = (name, role = "user") => User.create({ name, email: `${name.toLowerCase()}@gmu.edu`, password: "Password1!", role });
	[anna, ben, admin] = [await person("Anna"), await person("Ben"), await person("Ada", "admin")];
});

describe("which messages are photos", () => {
	it("marks a photo from our own uploads everywhere it is sent", async () => {
		const res = await send(OURS);
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ content: OURS, isPhoto: true, sender: { name: "Anna" } });
		const live = emitted.filter((e) => e.event === "privateMessage");
		expect(live).toHaveLength(2);
		for (const { payload } of live) expect(JSON.parse(JSON.stringify(payload))).toMatchObject({ content: OURS, isPhoto: true });
		expect((await thread()).body.messages[0]).toMatchObject({ content: OURS, isPhoto: true });
		expect((await recent()).body[0].lastMessage).toMatchObject({ content: OURS, isPhoto: true });
	});

	it("marks a photo sent before this rule existed", async () => {
		await Message.collection.insertOne({ sender: anna._id, receiver: ben._id, content: encrypt(OURS), read: false, timestamp: new Date() });
		expect((await thread()).body.messages[0]).toMatchObject({ content: OURS, isPhoto: true });
	});

	it("marks the stand-in photo of a server without photo storage", async () => {
		delete process.env.CLOUDINARY_CLOUD_NAME;
		expect((await send(LOCAL)).body.isPhoto).toBe(true);
	});

	it.each([
		"https://tracker.example/pixel.png",
		"https://res.cloudinary.com/someone-else/image/upload/v1/pixel.png",
		"https://res.cloudinary.com/our-club/image/upload/../../../someone-else/image/upload/v1/pixel.png",
		"https://res.cloudinary.com/our-club/image/fetch/https://tracker.example/pixel.png",
		"https://res.cloudinary.com/our-club/image/upload/l_text:Arial_80:hi/v1/gmu_badminton_live/court.png",
		"https://res.cloudinary.com/our-club/image/upload/w_9000/v1/gmu_badminton_live/court.png",
		"https://res.cloudinary.com/our-club/image/upload/v1/w_9000/%2e%2e/court.png",
		"https://someone@res.cloudinary.com/our-club/image/upload/v1/gmu_badminton_live/court.png",
		"https://res.cloudinary.com:8443/our-club/image/upload/v1/gmu_badminton_live/court.png",
		"https://res.cloudinary.com/our-club/image/upload/",
		"https://res.cloudinary.com.tracker.example/our-club/image/upload/v1/pixel.png",
		`look ${OURS}`,
	])("does not mark %s", async (content) => {
		const res = await send(content);
		expect(res.status).toBe(200);
		expect(res.body.content).toBe(content);
		expect(res.body.isPhoto).toBeUndefined();
		expect((await thread()).body.messages[0].isPhoto).toBeUndefined();
		expect((await recent()).body[0].lastMessage.isPhoto).toBeUndefined();
	});

	it("does not mark a photo an admin removed", async () => {
		const { body } = await send(OURS);
		await request(app).delete(`/api/admin/messages/${body._id}`).set("Authorization", as(admin)).expect(200);
		const [message] = (await thread()).body.messages;
		expect(message.isPhoto).toBeUndefined();
		expect(message.content).not.toContain("cloudinary");
	});
});

describe("message text in the database", () => {
	it.each(["ENC: hello", "ENC:a:b:c", "see you at 6"])("scrambles %s and reads it back", async (content) => {
		const { body } = await send(content);
		expect(body.content).toBe(content);
		const row = await stored(body._id);
		expect(row.content).toMatch(/^ENC:[0-9a-f]{32}:[0-9a-f]{32}:[0-9a-f]+$/);
		expect((await thread()).body.messages[0].content).toBe(content);
		expect((await recent()).body[0].lastMessage.content).toBe(content);
	});

	it("leaves the stored text alone when a message is reported or removed", async () => {
		const { body } = await send("ENC:a:b:c");
		const before = (await stored(body._id)).content;
		await request(app).post(`/api/messages/report/${body._id}`).set("Authorization", as(ben)).expect(200);
		expect(await stored(body._id)).toMatchObject({ content: before, isFlagged: true, flagReason: "Reported by user" });
		await request(app).delete(`/api/admin/messages/${body._id}`).set("Authorization", as(admin)).expect(200);
		expect(await stored(body._id)).toMatchObject({ content: before, isDeletedByAdmin: true, isFlagged: false });
	});

	it("does not lose text it can't read when the message is reported", async () => {
		const errors = jest.spyOn(console, "error").mockImplementation(() => {});
		const unreadable = `ENC:${"0".repeat(32)}:${"0".repeat(32)}:abcd`;
		const { insertedId } = await Message.collection.insertOne({ sender: anna._id, receiver: ben._id, content: unreadable, read: false, timestamp: new Date() });
		await request(app).post(`/api/messages/report/${insertedId}`).set("Authorization", as(ben)).expect(200);
		expect((await stored(insertedId)).content).toBe(unreadable);
		errors.mockRestore();
	});

	it("scrambles text changed on a loaded message, and only once when saving is tried again", async () => {
		const { body } = await send("first");
		const loaded = await Message.findById(body._id);
		loaded.content = "ENC: second";
		const write = jest.spyOn(Message.collection, "updateOne").mockRejectedValueOnce(new Error("connection lost"));
		await expect(loaded.save()).rejects.toThrow("connection lost");
		write.mockRestore();
		await loaded.save();
		expect((await Message.findById(body._id)).content).toBe("ENC: second");
	});
});

describe("idempotent clientMessageId", () => {
	beforeEach(async () => {
		await Message.createIndexes();
	});

	it("returns the same saved message on repeat and concurrent sends without emitting twice", async () => {
		const post = (clientMessageId, user = anna, to = ben) =>
			request(app)
				.post("/api/messages")
				.set("Authorization", as(user))
				.send({ receiverId: String(to._id), content: "See you at 7", clientMessageId });

		const [r1, r2] = await Promise.all([post("dm-race-1"), post("dm-race-1")]);
		expect(r1.status).toBe(200);
		expect(r2.status).toBe(200);
		expect(r1.body._id).toBe(r2.body._id);
		expect(r1.body.clientMessageId).toBe("dm-race-1");
		expect(r2.body).toEqual(r1.body);
		expect(await Message.countDocuments({ sender: anna._id })).toBe(1);
		// One round of socket emits (receiver + sender), not two
		expect(emitted.filter((e) => e.event === "privateMessage")).toHaveLength(2);

		// A later retry also returns the exact same saved message without re-emitting
		emitted.length = 0;
		const r3 = await post("dm-race-1");
		expect(r3.status).toBe(200);
		expect(r3.body).toEqual(r1.body);
		expect(await Message.countDocuments({ sender: anna._id })).toBe(1);
		expect(emitted).toHaveLength(0);

		// Thread history also returns clientMessageId
		expect((await thread()).body.messages[0].clientMessageId).toBe("dm-race-1");

		// A different sender can use the same clientMessageId (unique per sender)
		const fromBen = await post("dm-race-1", ben, anna);
		expect(fromBen.status).toBe(200);
		expect(fromBen.body._id).not.toBe(r1.body._id);

		// Old clients with no clientMessageId can still send multiple messages
		const old1 = await send("old one");
		const old2 = await send("old two");
		expect(old1.status).toBe(200);
		expect(old2.status).toBe(200);
		expect(old1.body._id).not.toBe(old2.body._id);
	});
});
