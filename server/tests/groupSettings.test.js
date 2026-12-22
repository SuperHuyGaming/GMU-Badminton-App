// Group settings (#370): rename, add, remove, make admin, leave.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn(async () => ({ isFlagged: false, reason: "", score: 0 })) }));
jest.mock("../utils/pushNotifications", () => ({ sendPushToUser: jest.fn().mockResolvedValue({ success: true }) }));

const User = require("../models/User");
const GroupChat = require("../models/GroupChat");
const groupRoutes = require("../routes/groups");
const { JWT_SECRET } = require("../config/jwtSecret");

const mockIo = { to: jest.fn(), emit: jest.fn() };
let emitted;
const app = express();
app.use(express.json());
app.set("io", mockIo);
app.use("/api/groups", groupRoutes);

let mongo;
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

let people;
const id = (who) => String(people[who]._id);
const as = (who) => ({ Authorization: `Bearer ${jwt.sign({ userId: id(who), role: "user" }, JWT_SECRET)}` });
const api = () => request(app);
// [room, event, payload] for everything sent live.
const sentTo = (who, event) => emitted.filter(([room, e]) => room === id(who) && e === event).map(([, , p]) => p);

beforeEach(async () => {
	jest.clearAllMocks();
	emitted = [];
	mockIo.to.mockImplementation((room) => ({ emit: (event, payload) => emitted.push([String(room), event, payload]) }));
	await mongoose.connection.db.dropDatabase();
	people = {};
	for (const [key, name] of [["huy", "Huy Truong"], ["anna", "Anna Lee"], ["ben", "Ben Cho"], ["sam", "Sam Park"], ["kim", "Kim Ng"]]) {
		people[key] = await User.create({ name, email: `${key}@gmu.edu`, password: "not-used-in-tests" });
	}
	// Huy is friends with everyone; Anna is also friends with Kim; Ben with nobody new.
	const friends = { huy: ["anna", "ben", "sam", "kim"], anna: ["huy", "ben", "kim"], ben: ["huy", "anna"], sam: ["huy"], kim: ["huy", "anna"] };
	for (const [who, list] of Object.entries(friends)) await User.updateOne({ _id: id(who) }, { friends: list.map(id) });
});

const createGroup = async () => (await api().post("/api/groups").set(as("huy")).send({ name: "Crew", memberIds: [id("anna"), id("ben")] })).body;
const notes = async (who, groupId) =>
	(await api().get(`/api/groups/${groupId}/messages`).set(as(who))).body.messages.filter((m) => m.kind === "system").map((m) => m.content);

describe("rename", () => {
	it("lets the admin rename, with a note in the chat", async () => {
		const g = await createGroup();
		const res = await api().put(`/api/groups/${g._id}/name`).set(as("huy")).send({ name: "  Friday crew  " });
		expect(res.status).toBe(200);
		expect(res.body.name).toBe("Friday crew");
		expect(await notes("anna", g._id)).toEqual(["Huy Truong named the group Friday crew"]);
		expect(sentTo("ben", "groupUpdated").at(-1)).toMatchObject({ name: "Friday crew" });
	});

	it("doesn't count my own change as unread for me, and keeps the name exactly as typed", async () => {
		const g = await createGroup();
		await api().put(`/api/groups/${g._id}/name`).set(as("huy")).send({ name: "A<B & co" });
		const unread = async (who) => (await api().get("/api/groups").set(as(who))).body[0].unread;
		expect(await unread("huy")).toBe(0);
		expect(await unread("anna")).toBe(1);
		expect((await GroupChat.findById(g._id)).name).toBe("A<B & co");
		expect(await notes("anna", g._id)).toEqual(["Huy Truong named the group A<B & co"]);
	});

	it("is admin-only", async () => {
		const g = await createGroup();
		expect((await api().put(`/api/groups/${g._id}/name`).set(as("anna")).send({ name: "Mine" })).status).toBe(403);
		expect((await api().put(`/api/groups/${g._id}/name`).set(as("sam")).send({ name: "Mine" })).status).toBe(403);
	});
});

describe("add people", () => {
	it("lets any member add their own friends, who see only messages from when they joined", async () => {
		const g = await createGroup();
		await api().post(`/api/groups/${g._id}/messages`).set(as("huy")).send({ content: "before Kim" });
		const res = await api().post(`/api/groups/${g._id}/members`).set(as("anna")).send({ memberIds: [id("kim")] });
		expect(res.status).toBe(200);
		expect(res.body.members).toHaveLength(4);
		const kimView = await api().get(`/api/groups/${g._id}/messages`).set(as("kim"));
		expect(kimView.body.messages.map((m) => m.content)).toEqual(["Anna Lee added Kim Ng"]);
		expect(sentTo("kim", "groupUpdated")).toHaveLength(1);
	});

	it("only adds your own current friends, and nobody twice", async () => {
		const g = await createGroup();
		expect((await api().post(`/api/groups/${g._id}/members`).set(as("ben")).send({ memberIds: [id("kim")] })).status).toBe(403);
		expect((await api().post(`/api/groups/${g._id}/members`).set(as("huy")).send({ memberIds: [id("anna")] })).status).toBe(400);
		expect((await api().post(`/api/groups/${g._id}/members`).set(as("huy")).send({ memberIds: [] })).status).toBe(400);
		expect((await api().post(`/api/groups/${g._id}/members`).set(as("sam")).send({ memberIds: [id("huy")] })).status).toBe(403);
	});

	it("keeps to 30 people", async () => {
		const g = await createGroup();
		const filler = Array.from({ length: 27 }, () => ({ user: new mongoose.Types.ObjectId(), joinedAt: new Date() }));
		await GroupChat.updateOne({ _id: g._id }, { $push: { members: { $each: filler } } });
		expect((await api().post(`/api/groups/${g._id}/members`).set(as("huy")).send({ memberIds: [id("sam")] })).status).toBe(400);
	});

	it("a re-added person sees only messages from their new join", async () => {
		const g = await createGroup();
		await api().delete(`/api/groups/${g._id}/members/${id("ben")}`).set(as("huy"));
		await api().post(`/api/groups/${g._id}/messages`).set(as("huy")).send({ content: "while Ben was out" });
		await api().post(`/api/groups/${g._id}/members`).set(as("huy")).send({ memberIds: [id("ben")] });
		const benView = await api().get(`/api/groups/${g._id}/messages`).set(as("ben"));
		expect(benView.body.messages.map((m) => m.content)).toEqual(["Huy Truong added Ben Cho"]);
	});
});

describe("remove and leave", () => {
	it("lets the admin remove someone: it goes from their list live and they get nothing more", async () => {
		const g = await createGroup();
		expect((await api().delete(`/api/groups/${g._id}/members/${id("ben")}`).set(as("anna"))).status).toBe(403);
		expect((await api().delete(`/api/groups/${g._id}/members/${id("ben")}`).set(as("huy"))).status).toBe(200);
		expect(sentTo("ben", "groupRemoved")).toEqual([{ group: g._id }]);
		expect(await notes("anna", g._id)).toEqual(["Huy Truong removed Ben Cho"]);

		emitted = [];
		await api().post(`/api/groups/${g._id}/messages`).set(as("anna")).send({ content: "after" });
		expect(sentTo("ben", "groupMessage")).toEqual([]);
		expect((await api().get(`/api/groups/${g._id}/messages`).set(as("ben"))).status).toBe(403);
		expect((await api().get("/api/groups").set(as("ben"))).body).toEqual([]);
	});

	it("won't remove anyone once the one removing is no longer admin (a hand-over at the same moment wins)", async () => {
		const g = await createGroup();
		const { removeFromGroup } = require("../services/groupMembership");
		await GroupChat.updateOne({ _id: g._id }, { admin: id("anna") });
		expect(await removeFromGroup(g._id, id("ben"), "Huy Truong removed Ben Cho", mockIo, { onlyIf: { admin: id("huy") } })).toBeNull();
		expect((await GroupChat.findById(g._id)).members).toHaveLength(3);
		expect(sentTo("ben", "groupRemoved")).toEqual([]);
	});

	it("doesn't let the admin remove themselves (that's leaving) or someone not in the group", async () => {
		const g = await createGroup();
		expect((await api().delete(`/api/groups/${g._id}/members/${id("huy")}`).set(as("huy"))).status).toBe(400);
		expect((await api().delete(`/api/groups/${g._id}/members/${id("sam")}`).set(as("huy"))).status).toBe(404);
	});

	it("lets anyone leave; when the admin leaves the earliest joined member takes over", async () => {
		const g = await createGroup();
		await api().post(`/api/groups/${g._id}/members`).set(as("huy")).send({ memberIds: [id("sam")] });
		expect((await api().post(`/api/groups/${g._id}/leave`).set(as("huy"))).status).toBe(200);
		expect(sentTo("huy", "groupRemoved")).toEqual([{ group: g._id }]);
		const saved = await GroupChat.findById(g._id);
		expect(String(saved.admin)).toBe(id("anna"));
		expect(await notes("anna", g._id)).toEqual(["Huy Truong added Sam Park", "Huy Truong left the group", "Anna Lee is now the admin"]);
	});

	it("deletes the group when the last person leaves", async () => {
		const g = await createGroup();
		for (const who of ["huy", "anna", "ben"]) expect((await api().post(`/api/groups/${g._id}/leave`).set(as(who))).status).toBe(200);
		expect(await GroupChat.findById(g._id)).toBeNull();
	});
});

describe("an admin who has just left", () => {
	// The group still names them as admin for a moment, until the next one takes over.
	const leavesJustBefore = (method) => {
		const real = GroupChat[method].bind(GroupChat);
		return jest.spyOn(GroupChat, method).mockImplementationOnce(async (...args) => {
			await GroupChat.collection.updateOne({}, { $pull: { members: { user: people.huy._id } } });
			return real(...args);
		});
	};

	it("can't rename the group", async () => {
		const g = await createGroup();
		const spy = leavesJustBefore("updateOne");
		const res = await api().put(`/api/groups/${g._id}/name`).set(as("huy")).send({ name: "Mine" });
		spy.mockRestore();
		expect(res.status).toBe(409);
		expect((await GroupChat.findById(g._id)).name).toBe("Crew");
	});

	it("can't remove people", async () => {
		const g = await createGroup();
		const spy = leavesJustBefore("findOneAndUpdate");
		const res = await api().delete(`/api/groups/${g._id}/members/${id("ben")}`).set(as("huy"));
		spy.mockRestore();
		expect(res.status).toBe(409);
		expect((await GroupChat.findById(g._id)).members.map((m) => String(m.user))).toContain(id("ben"));
	});

	it("can't hand the group over", async () => {
		const g = await createGroup();
		const spy = leavesJustBefore("updateOne");
		const res = await api().put(`/api/groups/${g._id}/admin`).set(as("huy")).send({ userId: id("ben") });
		spy.mockRestore();
		expect(res.status).toBe(409);
		expect(String((await GroupChat.findById(g._id)).admin)).toBe(id("huy"));
	});
});

describe("mute", () => {
	it("tells only me live, so my inbox's mute icon updates", async () => {
		const g = await createGroup();
		emitted = [];
		expect((await api().put(`/api/groups/${g._id}/mute`).set(as("anna")).send({ muted: true })).status).toBe(200);
		expect(sentTo("anna", "groupUpdated")).toEqual([expect.objectContaining({ _id: g._id, muted: true })]);
		expect(sentTo("huy", "groupUpdated")).toEqual([]);
	});
});

describe("make admin", () => {
	it("lets the admin hand over to another member", async () => {
		const g = await createGroup();
		expect((await api().put(`/api/groups/${g._id}/admin`).set(as("anna")).send({ userId: id("anna") })).status).toBe(403);
		expect((await api().put(`/api/groups/${g._id}/admin`).set(as("huy")).send({ userId: id("sam") })).status).toBe(404);
		const res = await api().put(`/api/groups/${g._id}/admin`).set(as("huy")).send({ userId: id("ben") });
		expect(res.status).toBe(200);
		expect(res.body.admin).toBe(id("ben"));
		expect(await notes("anna", g._id)).toEqual(["Ben Cho is now the admin"]);
		expect((await api().put(`/api/groups/${g._id}/name`).set(as("huy")).send({ name: "x" })).status).toBe(403);
	});
});
