// Group chat safety (#373): reports, the admin queue, reasoned admin access, and account deletion.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("../utils/aiModeration", () => ({
	analyzeContent: jest.fn(async (text) => (/nasty/.test(text) ? { isFlagged: true, reason: "toxic", score: 0.9 } : { isFlagged: false, reason: "", score: 0 })),
}));
jest.mock("../utils/pushNotifications", () => ({ sendPushToUser: jest.fn().mockResolvedValue({ success: true }) }));

const User = require("../models/User");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const ChatAccess = require("../models/ChatAccess");
const groupRoutes = require("../routes/groups");
const adminRoutes = require("../routes/admin");
const { deleteAccount } = require("../services/accountDeletion");
const { JWT_SECRET } = require("../config/jwtSecret");

const mockIo = { to: jest.fn().mockReturnThis(), in: jest.fn().mockReturnThis(), emit: jest.fn(), disconnectSockets: jest.fn() };
const app = express();
app.use(express.json());
app.set("io", mockIo);
app.use((req, _res, next) => {
	req.io = mockIo;
	next();
});
app.use("/api/groups", groupRoutes);
app.use("/api/admin", adminRoutes);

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
const as = (who) => ({ Authorization: `Bearer ${jwt.sign({ userId: id(who), role: people[who].role || "user" }, JWT_SECRET)}` });
const api = () => request(app);

beforeEach(async () => {
	jest.clearAllMocks();
	await mongoose.connection.db.dropDatabase();
	people = {};
	for (const [key, name, role] of [["huy", "Huy Truong"], ["anna", "Anna Lee"], ["ben", "Ben Cho"], ["sam", "Sam Park"], ["boss", "Club Admin", "admin"]]) {
		people[key] = await User.create({ name, email: `${key}@gmu.edu`, password: "not-used-in-tests", ...(role && { role }) });
	}
	const friends = { huy: ["anna", "ben"], anna: ["huy", "ben"], ben: ["huy", "anna"] };
	for (const [who, list] of Object.entries(friends)) await User.updateOne({ _id: id(who) }, { friends: list.map(id) });
});

const createGroup = async (who = "huy", members = ["anna", "ben"], name = "Crew") =>
	(await api().post("/api/groups").set(as(who)).send({ name, memberIds: members.map(id) })).body;
const send = async (who, groupId, content) => (await api().post(`/api/groups/${groupId}/messages`).set(as(who)).send({ content })).body;

describe("members reporting", () => {
	it("lets a member report a message, which puts it in the admin queue", async () => {
		const g = await createGroup();
		const m = await send("anna", g._id, "see you at 7");
		const res = await api().post(`/api/groups/${g._id}/messages/${m._id}/report`).set(as("ben")).send({ reason: "Spam" });
		expect(res.status).toBe(200);
		const saved = await GroupMessage.findById(m._id);
		expect(saved.isFlagged).toBe(true);
		expect(saved.flagReason).toBe("Reported by a member");
		expect(saved.reports[0]).toMatchObject({ reason: "Spam" });
	});

	it("doesn't let outsiders or the sender report, or reach messages from before they joined", async () => {
		const g = await createGroup();
		const m = await send("anna", g._id, "hello");
		expect((await api().post(`/api/groups/${g._id}/messages/${m._id}/report`).set(as("sam")).send({})).status).toBe(403);
		expect((await api().post(`/api/groups/${g._id}/messages/${m._id}/report`).set(as("anna")).send({})).status).toBe(400);
		const other = await createGroup("huy", ["anna", "ben"], "Other");
		expect((await api().post(`/api/groups/${other._id}/messages/${m._id}/report`).set(as("ben")).send({})).status).toBe(404);
	});

	it("counts each member once, so a dismissed message can't be pushed back, and keeps the automatic reason", async () => {
		const g = await createGroup();
		const m = await send("anna", g._id, "you are nasty");
		await api().post(`/api/groups/${g._id}/messages/${m._id}/report`).set(as("ben")).send({ reason: "Rude" });
		let saved = await GroupMessage.findById(m._id);
		expect(saved.flagReason).toBe("toxic");
		expect(saved.reports).toHaveLength(1);

		await api().put(`/api/admin/groups/messages/${m._id}/dismiss`).set(as("boss"));
		await api().post(`/api/groups/${g._id}/messages/${m._id}/report`).set(as("ben")).send({ reason: "Again" });
		saved = await GroupMessage.findById(m._id);
		expect(saved.isFlagged).toBe(false);
		expect(saved.reports).toHaveLength(1);

		await api().post(`/api/groups/${g._id}/messages/${m._id}/report`).set(as("huy")).send({});
		expect((await GroupMessage.findById(m._id)).isFlagged).toBe(true);
	});

	it("lets a member report the whole group once", async () => {
		const g = await createGroup();
		expect((await api().post(`/api/groups/${g._id}/report`).set(as("ben")).send({ reason: "Harassing me" })).status).toBe(200);
		expect((await api().post(`/api/groups/${g._id}/report`).set(as("ben")).send({ reason: "Again" })).status).toBe(200);
		const saved = await GroupChat.findById(g._id);
		expect(saved.reports).toHaveLength(1);
		expect(saved.reports[0]).toMatchObject({ reason: "Harassing me" });
		expect((await api().post(`/api/groups/${g._id}/report`).set(as("sam")).send({})).status).toBe(403);
	});
});

describe("admin queue", () => {
	it("lists flagged group messages without their text, and counts them in the summary", async () => {
		const g = await createGroup();
		await send("anna", g._id, "you are nasty");
		const res = await api().get("/api/admin/groups/flagged").set(as("boss"));
		expect(res.status).toBe(200);
		expect(res.body.items).toHaveLength(1);
		expect(res.body.items[0]).toMatchObject({ group: { _id: g._id, name: "Crew" }, sender: { _id: id("anna"), name: "Anna Lee" }, flagReason: "toxic" });
		expect(res.body.items[0].content).toBeUndefined();
		const summary = await api().get("/api/admin/summary").set(as("boss"));
		expect(summary.body).toMatchObject({ reportedMessages: 0, groupReports: 1 });
	});

	it("shows who reported a group message and why, still without the message text", async () => {
		const g = await createGroup();
		const m = await send("anna", g._id, "see you at 7");
		await api().post(`/api/groups/${g._id}/messages/${m._id}/report`).set(as("ben")).send({ reason: "Spam" });
		const res = await api().get("/api/admin/groups/flagged").set(as("boss"));
		expect(res.body.items[0]).toMatchObject({ flagReason: "Reported by a member" });
		expect(res.body.items[0].reports).toEqual([expect.objectContaining({ by: { _id: id("ben"), name: "Ben Cho" }, reason: "Spam" })]);
		expect(JSON.stringify(res.body)).not.toContain("see you at 7");
	});

	it("lists reported groups with who reported and why, and lets an admin dismiss them", async () => {
		const g = await createGroup();
		await api().post(`/api/groups/${g._id}/report`).set(as("ben")).send({ reason: "Harassing me" });
		const res = await api().get("/api/admin/groups/reported").set(as("boss"));
		expect(res.body.items).toEqual([expect.objectContaining({ _id: g._id, name: "Crew", memberCount: 3, reportCount: 1 })]);
		expect(res.body.items[0].reports).toEqual([expect.objectContaining({ by: { _id: id("ben"), name: "Ben Cho" }, reason: "Harassing me" })]);
		const summary = await api().get("/api/admin/summary").set(as("boss"));
		expect(summary.body.groupReports).toBe(1);

		expect((await api().put(`/api/admin/groups/${g._id}/reports/dismiss`).set(as("boss"))).status).toBe(200);
		expect((await api().get("/api/admin/groups/reported").set(as("boss"))).body.items).toEqual([]);
		expect(await GroupChat.findById(g._id)).not.toBeNull();
	});

	it("doesn't let the same member push a dismissed group back into the queue, but a new member can report it", async () => {
		const g = await createGroup();
		await api().post(`/api/groups/${g._id}/report`).set(as("ben")).send({ reason: "Spam" });
		await api().put(`/api/admin/groups/${g._id}/reports/dismiss`).set(as("boss"));
		expect((await api().post(`/api/groups/${g._id}/report`).set(as("ben")).send({ reason: "Spam again" })).status).toBe(200);
		expect((await api().get("/api/admin/groups/reported").set(as("boss"))).body.items).toEqual([]);

		await api().post(`/api/groups/${g._id}/report`).set(as("anna")).send({ reason: "Rude" });
		const queue = (await api().get("/api/admin/groups/reported").set(as("boss"))).body.items;
		expect(queue.map((i) => i.reportCount)).toEqual([1]);
	});

	it("dismisses a flag, or censors the message for everyone", async () => {
		const g = await createGroup();
		const a = await send("anna", g._id, "you are nasty");
		const b = await send("anna", g._id, "so nasty");
		expect((await api().put(`/api/admin/groups/messages/${a._id}/dismiss`).set(as("boss"))).status).toBe(200);
		expect((await GroupMessage.findById(a._id)).isFlagged).toBe(false);
		expect((await api().delete(`/api/admin/groups/messages/${b._id}`).set(as("boss"))).status).toBe(200);
		const view = await api().get(`/api/groups/${g._id}/messages`).set(as("ben"));
		expect(view.body.messages.map((m) => m.content)).toEqual(["you are nasty"]);
	});

	it("is for admins only", async () => {
		expect((await api().get("/api/admin/groups/flagged").set(as("huy"))).status).toBe(403);
	});
});

describe("admin reading a group", () => {
	it("needs a reason, logs who looked, and the pass expires", async () => {
		const g = await createGroup();
		await send("anna", g._id, "Courts at 7?");
		expect((await api().post("/api/admin/groups/open").set(as("boss")).send({ groupId: g._id, reason: "x" })).status).toBe(400);
		const opened = await api().post("/api/admin/groups/open").set(as("boss")).send({ groupId: g._id, reason: "Reported for harassment" });
		expect(opened.status).toBe(201);
		const entry = await ChatAccess.findById(opened.body.id);
		expect(entry).toMatchObject({ adminName: "Club Admin", reason: "Reported for harassment" });
		expect(String(entry.group)).toBe(g._id);

		const read = await api().get(`/api/admin/groups/open/${opened.body.id}`).set(as("boss"));
		expect(read.status).toBe(200);
		expect(read.body.group).toMatchObject({ _id: g._id, name: "Crew" });
		expect(read.body.messages.map((m) => m.content)).toEqual(["Courts at 7?"]);

		await ChatAccess.updateOne({ _id: opened.body.id }, { expiresAt: new Date(Date.now() - 1000) });
		expect((await api().get(`/api/admin/groups/open/${opened.body.id}`).set(as("boss"))).status).toBe(403);
	});

	it("opens around the reported message even when it's older than the newest page", async () => {
		const g = await createGroup();
		const reported = await send("anna", g._id, "The reported one");
		const later = [];
		for (let i = 0; i < 60; i += 1) later.push({ group: g._id, sender: id("ben"), kind: "text", content: `later ${i}`, timestamp: new Date(Date.now() + (i + 1) * 1000) });
		await GroupMessage.insertMany(later);
		const opened = await api().post("/api/admin/groups/open").set(as("boss")).send({ groupId: g._id, reason: "Checking a report" });

		const around = await api().get(`/api/admin/groups/open/${opened.body.id}?around=${reported._id}`).set(as("boss"));
		expect(around.status).toBe(200);
		expect(around.body.messages.map((m) => m.content)).toContain("The reported one");
		expect(around.body.hasNewer).toBe(true);

		const last = around.body.messages.at(-1)._id;
		const newer = await api().get(`/api/admin/groups/open/${opened.body.id}?after=${last}`).set(as("boss"));
		expect(newer.body.messages[0].content).not.toBe(around.body.messages.at(-1).content);
		expect((await api().get(`/api/admin/groups/open/${opened.body.id}?around=${new mongoose.Types.ObjectId()}`).set(as("boss"))).status).toBe(400);
	});

	it("shows a reported photo to the admin, but not once it's censored", async () => {
		const g = await createGroup();
		const photo = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME || "mock_cloud"}/image/upload/v1/x.jpg`;
		const m = (await api().post(`/api/groups/${g._id}/messages`).set(as("anna")).send({ photoUrl: photo })).body;
		const opened = await api().post("/api/admin/groups/open").set(as("boss")).send({ groupId: g._id, reason: "Reported photo" });
		const readIt = async () => (await api().get(`/api/admin/groups/open/${opened.body.id}`).set(as("boss"))).body.messages.find((x) => x._id === m._id);
		expect(await readIt()).toMatchObject({ kind: "photo", photoUrl: photo });
		await api().delete(`/api/admin/groups/messages/${m._id}`).set(as("boss"));
		expect(await readIt()).toMatchObject({ content: "Censored", photoUrl: "" });
	});

	it("a pass for a group can't read a private chat between two of its members", async () => {
		const g = await createGroup();
		const Message = require("../models/Message");
		await Message.create({ sender: id("huy"), receiver: id("anna"), content: "private" });
		const opened = await api().post("/api/admin/groups/open").set(as("boss")).send({ groupId: g._id, reason: "Reported for harassment" });
		expect((await api().get(`/api/admin/chats/open/${opened.body.id}`).set(as("boss"))).status).toBe(403);
	});

	it("a pass for a one-to-one chat can't read a group", async () => {
		const g = await createGroup();
		const pass = await ChatAccess.create({ admin: id("boss"), adminName: "Club Admin", people: [id("huy"), id("anna")], reason: "1:1 check", expiresAt: new Date(Date.now() + 60000) });
		expect((await api().get(`/api/admin/groups/open/${pass._id}`).set(as("boss"))).status).toBe(403);
		expect(g._id).toBeDefined();
	});
});

describe("deleting an account", () => {
	it("leaves every group, keeps their messages as from an unavailable user, and hands admin over", async () => {
		const g = await createGroup("huy");
		await send("huy", g._id, "Welcome!");
		await deleteAccount(id("huy"), { io: mockIo });

		// The others' screens update live: new member list and admin, and the "left" note.
		const sent = mockIo.emit.mock.calls.map(([event, payload]) => [event, payload]);
		expect(sent).toContainEqual(["groupUpdated", expect.objectContaining({ _id: g._id, admin: id("anna") })]);
		expect(sent).toContainEqual(["groupMessage", expect.objectContaining({ group: g._id, kind: "system", content: "Huy Truong left the group" })]);

		const saved = await GroupChat.findById(g._id);
		expect(saved.members.map((m) => String(m.user)).sort()).toEqual([id("anna"), id("ben")].sort());
		expect(String(saved.admin)).toBe(id("anna")); // earliest joined; ties go to the first listed
		const view = await api().get(`/api/groups/${g._id}/messages`).set(as("ben"));
		const contents = view.body.messages.map((m) => m.content);
		expect(contents[0]).toBe("Welcome!");
		expect(view.body.messages[0].sender).toBeNull();
		expect(contents).toContain("Huy Truong left the group");
	});

	it("never hands admin to someone who left at the same moment", async () => {
		const { removeFromGroup } = require("../services/groupMembership");
		const g = await createGroup("huy"); // Anna joined first after Huy, so she'd be next
		const real = GroupChat.findOneAndUpdate.bind(GroupChat);
		const spy = jest.spyOn(GroupChat, "findOneAndUpdate").mockImplementationOnce(async (...args) => {
			const after = await real(...args); // Huy's pull, with Anna still in the snapshot
			await GroupChat.updateOne({ _id: g._id }, { $pull: { members: { user: id("anna") } } }); // Anna leaves meanwhile
			return after;
		});
		await removeFromGroup(g._id, id("huy"), "Huy Truong left the group", mockIo);
		spy.mockRestore();
		const saved = await GroupChat.findById(g._id);
		expect(saved.members.map((m) => String(m.user))).toEqual([id("ben")]);
		expect(String(saved.admin)).toBe(id("ben"));
	});

	it("deletes a group nobody is left in", async () => {
		const g = await createGroup();
		await send("anna", g._id, "hi");
		for (const who of ["huy", "anna", "ben"]) await deleteAccount(id(who));
		expect(await GroupChat.findById(g._id)).toBeNull();
		expect(await GroupMessage.countDocuments({ group: g._id })).toBe(0);
	});

	it("keeps an emptied group while admins still have reports on it, and deletes it once they're cleared", async () => {
		const g = await createGroup();
		const m = await send("anna", g._id, "you are nasty");
		for (const who of ["huy", "anna", "ben"]) await deleteAccount(id(who));
		expect(await GroupChat.findById(g._id)).not.toBeNull();
		expect((await api().get("/api/admin/groups/flagged").set(as("boss"))).body.items).toHaveLength(1);

		const opened = await api().post("/api/admin/groups/open").set(as("boss")).send({ groupId: g._id, reason: "Reported for harassment" });
		expect(opened.status).toBe(201);
		expect((await api().get(`/api/admin/groups/open/${opened.body.id}`).set(as("boss"))).body.messages[0]).toMatchObject({ content: "you are nasty", sender: { name: "Deleted user" } });

		await api().delete(`/api/admin/groups/messages/${m._id}`).set(as("boss"));
		expect(await GroupChat.findById(g._id)).toBeNull();
	});
});
