// How much database work a busy group chat costs.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn(async () => ({ isFlagged: false, reason: "", score: 0 })) }));
jest.mock("../utils/pushNotifications", () => ({ sendPushToUser: jest.fn().mockResolvedValue({ success: true }) }));

const { sendPushToUser } = require("../utils/pushNotifications");
const User = require("../models/User");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const { JWT_SECRET } = require("../config/jwtSecret");

const app = express();
app.use(express.json());
app.use("/api/groups", require("../routes/groups"));

let mongo;
jest.setTimeout(60000);
beforeAll(async () => {
	mongo = await MongoMemoryServer.create();
	// Jest cannot run the driver's dynamic import of "os", so hand it over directly.
	await mongoose.connect(mongo.getUri(), { runtimeAdapters: { os: require("os") } });
	await GroupMessage.init();
});
afterAll(async () => {
	mongoose.set("debug", false);
	await mongoose.disconnect();
	await mongo.stop();
});

let people;
const as = (user) => ({ Authorization: `Bearer ${jwt.sign({ userId: String(user._id) }, JWT_SECRET)}` });
const makeGroup = (members = people) => GroupChat.create({ name: "Crew", admin: members[0]._id, members: members.map((u) => ({ user: u._id, joinedAt: new Date(2026, 0, 1), lastReadAt: new Date(2026, 0, 1) })) });
const settle = () => new Promise((r) => setTimeout(r, 300)); // notifications go out after the reply

// Every database call made while `work` runs, as "collection.method".
const callsDuring = async (work) => {
	const calls = [];
	mongoose.set("debug", (collection, method) => calls.push(`${collection}.${method}`));
	try {
		await work();
	} finally {
		mongoose.set("debug", false);
	}
	return (pattern) => calls.filter((c) => pattern.test(c));
};

beforeEach(async () => {
	jest.clearAllMocks();
	await Promise.all([User.deleteMany({}), GroupChat.deleteMany({}), GroupMessage.deleteMany({})]);
	const device = [{ endpoint: "https://fcm.googleapis.com/fcm/send/1", keys: {} }];
	people = await User.insertMany(Array.from({ length: 12 }, (_, i) => ({ name: `P${i} Test`, email: `p${i}@gmu.edu`, password: "not-used", pushSubscriptions: i % 2 ? device : [] })));
});

it("a message to a group nobody was notified about takes one update, and looks at people with a device only", async () => {
	const group = await makeGroup();
	const calls = await callsDuring(async () => {
		await request(app).post(`/api/groups/${group._id}/messages`).set(as(people[0])).send({ content: "Courts at 7?" }).expect(201);
		await settle();
	});
	expect(calls(/^groupchats\.(update|findOneAndUpdate)/i)).toHaveLength(2); // the message itself, then everyone's 5 minutes
	expect(sendPushToUser.mock.calls.map(([user]) => user).sort()).toEqual(people.filter((_, i) => i % 2).map((u) => String(u._id)).sort());
});

it("two messages at the same moment notify each person once", async () => {
	const group = await makeGroup();
	await Promise.all([0, 2].map((i) => request(app).post(`/api/groups/${group._id}/messages`).set(as(people[i])).send({ content: "Hi" }).expect(201)));
	await settle();
	expect(sendPushToUser).toHaveBeenCalledTimes(6);
});

it("marking a group read is one update", async () => {
	const group = await makeGroup();
	const calls = await callsDuring(() => request(app).put(`/api/groups/${group._id}/read`).set(as(people[1])).expect(200));
	expect(calls(/^groupchats\./)).toHaveLength(1);
	const outsider = await User.create({ name: "Out", email: "out@gmu.edu", password: "not-used" });
	await request(app).put(`/api/groups/${group._id}/read`).set(as(outsider)).expect(403);
});

it("the inbox loads people in one go, and still names someone who left", async () => {
	for (let g = 0; g < 4; g += 1) {
		const group = await makeGroup(people.slice(0, 5));
		await GroupMessage.create({ group: group._id, sender: g ? people[g]._id : people[11]._id, content: `Hello ${g}` });
	}
	let res;
	const calls = await callsDuring(async () => {
		res = await request(app).get("/api/groups").set(as(people[0])).expect(200);
	});
	expect(calls(/^users\./).length).toBeLessThanOrEqual(2);
	expect(res.body.map((g) => g.lastMessage.sender.name).sort()).toEqual(["P1 Test", "P11 Test", "P2 Test", "P3 Test"]);
});

it("reads a page of a long chat straight from the index", async () => {
	const group = await makeGroup();
	const at = new Date();
	await GroupMessage.insertMany(Array.from({ length: 300 }, (_, i) => ({ group: group._id, sender: people[0]._id, content: "", timestamp: new Date(at.getTime() + Math.floor(i / 2)) })));
	const { executionStats } = await GroupMessage.collection.find({ group: group._id, timestamp: { $gte: new Date(2026, 0, 1) }, isDeletedByAdmin: { $ne: true } })
		.sort({ timestamp: -1, _id: -1 }).limit(31).explain("executionStats");
	expect(executionStats.totalDocsExamined).toBeLessThanOrEqual(31);
	const flagged = await GroupMessage.collection.find({ isFlagged: false }).sort({ timestamp: -1, _id: -1 }).limit(20).explain("executionStats");
	expect(flagged.executionStats.totalDocsExamined).toBeLessThanOrEqual(20);
});
