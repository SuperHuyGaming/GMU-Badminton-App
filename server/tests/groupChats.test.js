// Group chats (#368): friends start a group, talk together, and only members can see it.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { startMongo } = require("./helpers/mongo");

jest.mock("../utils/aiModeration", () => ({
	analyzeContent: jest.fn(async (text) => (/nasty/.test(text) ? { isFlagged: true, reason: "toxic", score: 0.9 } : { isFlagged: false, reason: "", score: 0 })),
}));

jest.mock("../utils/pushNotifications", () => ({ sendPushToUser: jest.fn().mockResolvedValue({ success: true }) }));

const { analyzeContent } = require("../utils/aiModeration");
const { sendPushToUser } = require("../utils/pushNotifications");
const User = require("../models/User");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const groupRoutes = require("../routes/groups");
const { encrypt } = require("../utils/encryption");
const { JWT_SECRET } = require("../config/jwtSecret");

// `openOn`: the connections with the group on screen, each with its user's own room.
let openOn = [];
const mockIo = { to: jest.fn().mockReturnThis(), emit: jest.fn(), in: jest.fn(() => ({ fetchSockets: async () => openOn })) };
const app = express();
app.use(express.json());
app.set("io", mockIo);
app.use("/api/groups", groupRoutes);
app.use((err, req, res, _next) => res.status(500).json({ message: err.message }));

let mongo;
jest.setTimeout(60000);
beforeAll(async () => {
	mongo = await startMongo();
	// Jest cannot run the driver's dynamic import of "os", so hand it over directly.
	await mongoose.connect(mongo.getUri(), { runtimeAdapters: { os: require("os") } });
});
afterAll(async () => {
	await mongoose.disconnect();
	await mongo.stop();
});

let people;
const as = (who) => ({ Authorization: `Bearer ${jwt.sign({ userId: String(people[who]._id) }, JWT_SECRET)}` });
const id = (who) => String(people[who]._id);
const api = () => request(app);

// Huy is friends with Anna, Ben and Cara. Anna and Ben are friends. Sam is nobody's friend.
async function makeFriends(a, b) {
	await User.updateOne({ _id: people[a]._id }, { $addToSet: { friends: people[b]._id } });
	await User.updateOne({ _id: people[b]._id }, { $addToSet: { friends: people[a]._id } });
}
beforeEach(async () => {
	jest.clearAllMocks();
	await mongoose.connection.db.dropDatabase();
	people = {};
	for (const [key, name] of [["huy", "Huy Truong"], ["anna", "Anna Lee"], ["ben", "Ben Cho"], ["cara", "Cara Diaz"], ["sam", "Sam Park"]]) {
		people[key] = await User.create({ name, email: `${key}@gmu.edu`, password: "not-used-in-tests", pushSubscriptions: [{ endpoint: `https://fcm.googleapis.com/fcm/send/${key}` }] });
	}
	await makeFriends("huy", "anna");
	await makeFriends("huy", "ben");
	await makeFriends("huy", "cara");
	await makeFriends("anna", "ben");
});

const createGroup = (who, members, name) => api().post("/api/groups").set(as(who)).send({ name, memberIds: members.map(id) });

describe("starting a group", () => {
	it("creates a group with your friends and lists it for every member", async () => {
		const res = await createGroup("huy", ["anna", "ben"], "Tuesday doubles");
		expect(res.status).toBe(201);
		expect(res.body.name).toBe("Tuesday doubles");
		expect(res.body.admin).toBe(id("huy"));
		expect(res.body.members.map((m) => m.user._id).sort()).toEqual([id("huy"), id("anna"), id("ben")].sort());

		for (const who of ["huy", "anna", "ben"]) {
			const list = await api().get("/api/groups").set(as(who));
			expect(list.status).toBe(200);
			expect(list.body.map((g) => g.name)).toEqual(["Tuesday doubles"]);
		}
		const outsider = await api().get("/api/groups").set(as("sam"));
		expect(outsider.body).toEqual([]);
	});

	it("only lets you add your own friends", async () => {
		const res = await createGroup("huy", ["anna", "sam"]);
		expect(res.status).toBe(403);
		expect(await GroupChat.countDocuments()).toBe(0);
	});

	it("needs at least two other people", async () => {
		expect((await createGroup("huy", ["anna"])).status).toBe(400);
		expect((await createGroup("huy", ["anna", "huy"])).status).toBe(400);
	});

	it("allows at most 30 people", async () => {
		const many = [];
		for (let i = 0; i < 30; i++) {
			const u = await User.create({ name: `Player ${i}`, email: `p${i}@gmu.edu`, password: "not-used-in-tests" });
			many.push(String(u._id));
		}
		await User.updateOne({ _id: people.huy._id }, { $addToSet: { friends: { $each: many } } });
		const tooMany = await api().post("/api/groups").set(as("huy")).send({ memberIds: many });
		expect(tooMany.status).toBe(400);
		const full = await api().post("/api/groups").set(as("huy")).send({ memberIds: many.slice(0, 29) });
		expect(full.status).toBe(201);
		expect(full.body.members).toHaveLength(30);
	});

	it("rejects bad ids and cuts long names to 50 characters", async () => {
		expect((await api().post("/api/groups").set(as("huy")).send({ memberIds: ["nope", id("anna")] })).status).toBe(400);
		const res = await createGroup("huy", ["anna", "ben"], "x".repeat(80));
		expect(res.body.name).toHaveLength(50);
	});

	it("tells every member live", async () => {
		await createGroup("huy", ["anna", "ben"]);
		for (const who of ["huy", "anna", "ben"]) expect(mockIo.to).toHaveBeenCalledWith(id(who));
		expect(mockIo.emit).toHaveBeenCalledWith("groupUpdated", expect.objectContaining({ admin: id("huy") }));
	});
});

const send = (who, groupId, content) => api().post(`/api/groups/${groupId}/messages`).set(as(who)).send({ content });
const read = (who, groupId) => api().get(`/api/groups/${groupId}/messages`).set(as(who));

describe("talking in a group", () => {
	let group;
	beforeEach(async () => {
		group = (await createGroup("huy", ["anna", "ben"], "Crew")).body;
		mockIo.to.mockClear();
		mockIo.emit.mockClear();
	});

	it("delivers a message to every member live and stores it encrypted", async () => {
		const res = await send("anna", group._id, "Courts at 7?");
		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ content: "Courts at 7?", kind: "text", sender: { _id: id("anna"), name: "Anna Lee" } });
		for (const who of ["huy", "anna", "ben"]) expect(mockIo.to).toHaveBeenCalledWith(id(who));
		expect(mockIo.emit).toHaveBeenCalledWith("groupMessage", expect.objectContaining({ group: group._id, content: "Courts at 7?" }));

		const raw = await mongoose.connection.db.collection("groupmessages").findOne({});
		expect(raw.content.startsWith("ENC:")).toBe(true);
	});

	it("shows members the conversation, newest last", async () => {
		await send("anna", group._id, "Courts at 7?");
		await send("ben", group._id, "I'm in");
		const res = await read("huy", group._id);
		expect(res.status).toBe(200);
		expect(res.body.messages.map((m) => m.content)).toEqual(["Courts at 7?", "I'm in"]);
		expect(res.body.messages[1].sender.name).toBe("Ben Cho");
	});

	it("keeps people outside the group out", async () => {
		expect((await send("sam", group._id, "hi")).status).toBe(403);
		expect((await read("sam", group._id)).status).toBe(403);
		expect((await read("sam", "nope")).status).toBe(400);
		expect((await read("sam", new mongoose.Types.ObjectId().toString())).status).toBe(404);
	});

	it("refuses empty or over-long messages", async () => {
		expect((await send("anna", group._id, "   ")).status).toBe(400);
		expect((await send("anna", group._id, "x".repeat(2001))).status).toBe(400);
	});

	it("flags harmful messages for admins but still delivers them, like one-to-one chats", async () => {
		const res = await send("anna", group._id, "you are nasty");
		expect(res.status).toBe(201);
		const saved = await GroupMessage.findById(res.body._id);
		expect(saved.isFlagged).toBe(true);
		expect((await read("ben", group._id)).body.messages.map((m) => m.content)).toEqual(["you are nasty"]);
	});

	it("still sends when the moderation check is down", async () => {
		analyzeContent.mockRejectedValueOnce(new Error("moderation offline"));
		const res = await send("anna", group._id, "Courts at 7?");
		expect(res.status).toBe(201);
	});

	describe("when someone leaves while the message is being checked", () => {
		// The moderation check calls an outside service, so membership can change during it.
		const duringCheck = (change) =>
			analyzeContent.mockImplementationOnce(async () => {
				await change();
				return { isFlagged: false, reason: "", score: 0 };
			});
		const removeNow = (who) => GroupChat.updateOne({ _id: group._id }, { $pull: { members: { user: people[who]._id } } });

		it("doesn't send it to someone just removed", async () => {
			duringCheck(() => removeNow("ben"));
			mockIo.to.mockClear();
			expect((await send("anna", group._id, "Ben is gone")).status).toBe(201);
			await new Promise((r) => setTimeout(r, 300));
			const told = mockIo.to.mock.calls.map(([room]) => String(room));
			expect(told).toContain(id("huy"));
			expect(told).not.toContain(id("ben"));
			expect(sendPushToUser.mock.calls.map(([user]) => String(user))).not.toContain(id("ben"));
		});

		it("doesn't let someone just removed post", async () => {
			duringCheck(() => removeNow("anna"));
			expect((await send("anna", group._id, "One last thing")).status).toBe(403);
			expect(await GroupMessage.countDocuments({ group: group._id })).toBe(0);
		});

		it("doesn't post into a group that was just deleted", async () => {
			duringCheck(() => GroupChat.deleteOne({ _id: group._id }));
			expect((await send("anna", group._id, "Hello?")).status).toBe(404);
			expect(await GroupMessage.countDocuments({ group: group._id })).toBe(0);
		});
	});

	it("encrypts text that starts with ENC: like any other, and still reads older messages", async () => {
		for (const text of ["ENC: hello", "ENC:a:b:c"]) {
			expect((await send("anna", group._id, text)).body.content).toBe(text);
			const raw = await GroupMessage.collection.findOne({}, { sort: { _id: -1 } });
			expect(raw.content).not.toContain(text);
		}
		// A row written before this change: already encrypted, stored as it is.
		await GroupMessage.collection.insertOne({ group: new mongoose.Types.ObjectId(group._id), sender: people.anna._id, kind: "text", content: encrypt("from before"), timestamp: new Date() });
		const shown = (await api().get(`/api/groups/${group._id}/messages`).set(as("ben"))).body.messages.map((m) => m.content);
		expect(shown).toEqual(["ENC: hello", "ENC:a:b:c", "from before"]);
	});

	it("keeps working for everyone after a member's account is deleted", async () => {
		await send("anna", group._id, "bye all");
		await User.deleteOne({ _id: people.anna._id });
		const list = await api().get("/api/groups").set(as("huy"));
		expect(list.status).toBe(200);
		expect(list.body[0].members.map((m) => m.user._id).sort()).toEqual([id("huy"), id("ben")].sort());
		expect(list.body[0].lastMessage).toMatchObject({ content: "bye all", sender: null });
		const one = await api().get(`/api/groups/${group._id}`).set(as("ben"));
		expect(one.status).toBe(200);
		expect((await read("ben", group._id)).body.messages[0].sender).toBeNull();
	});

	it("moves the group to the top of everyone's list", async () => {
		const other = (await createGroup("huy", ["anna", "cara"], "Other")).body;
		await send("anna", group._id, "bump");
		const list = await api().get("/api/groups").set(as("huy"));
		expect(list.body.map((g) => g._id)).toEqual([group._id, other._id]);
	});

	it("pages older messages", async () => {
		for (let i = 0; i < 5; i++) await send("anna", group._id, `m${i}`);
		const first = await api().get(`/api/groups/${group._id}/messages?limit=2`).set(as("huy"));
		expect(first.body.messages.map((m) => m.content)).toEqual(["m3", "m4"]);
		expect(first.body.hasMore).toBe(true);
		const older = await api().get(`/api/groups/${group._id}/messages?limit=2&before=${first.body.messages[0]._id}`).set(as("huy"));
		expect(older.body.messages.map((m) => m.content)).toEqual(["m1", "m2"]);
	});
});

describe("photos (#371)", () => {
	let group;
	const photo = "https://res.cloudinary.com/test_cloud/image/upload/v1/gmu_badminton_dev/attachments/court.jpg";
	const sendPhoto = (who, photoUrl) => api().post(`/api/groups/${group._id}/messages`).set(as(who)).send({ photoUrl });
	const before = process.env.CLOUDINARY_CLOUD_NAME;
	beforeAll(() => {
		process.env.CLOUDINARY_CLOUD_NAME = "test_cloud";
	});
	afterAll(() => {
		if (before === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
		else process.env.CLOUDINARY_CLOUD_NAME = before;
	});
	beforeEach(async () => {
		group = (await createGroup("huy", ["anna", "ben"], "Crew")).body;
		mockIo.emit.mockClear();
		sendPushToUser.mockClear();
	});

	it("sends a photo to every member live, and the phone note says Photo", async () => {
		const res = await sendPhoto("anna", photo);
		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ kind: "photo", photoUrl: photo, content: "", sender: { _id: id("anna") } });
		expect(mockIo.emit).toHaveBeenCalledWith("groupMessage", expect.objectContaining({ kind: "photo", photoUrl: photo }));
		expect((await read("ben", group._id)).body.messages.at(-1)).toMatchObject({ kind: "photo", photoUrl: photo });
		await new Promise((r) => setTimeout(r, 300));
		expect(sendPushToUser).toHaveBeenCalledWith(id("ben"), expect.objectContaining({ body: "Anna: Photo" }));
	});

	it("only takes photos uploaded to our own image store", async () => {
		for (const bad of [
			"https://evil.example.com/a.jpg",
			"http://res.cloudinary.com/test_cloud/image/upload/a.jpg",
			"https://res.cloudinary.com/other_cloud/image/upload/a.jpg",
			"https://res.cloudinary.com/test_cloud/video/upload/a.mp4",
			"https://res.cloudinary.com.evil.com/test_cloud/image/upload/a.jpg",
			"javascript:alert(1)",
			123,
		]) {
			expect((await sendPhoto("anna", bad)).status).toBe(400);
		}
		expect((await read("ben", group._id)).body.messages.filter((m) => m.kind === "photo")).toEqual([]);
	});
});

describe("opening one group", () => {
	it("gives members the group's details and keeps others out", async () => {
		const group = (await createGroup("huy", ["anna", "ben"], "Crew")).body;
		const res = await api().get(`/api/groups/${group._id}`).set(as("ben"));
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ _id: group._id, name: "Crew", admin: id("huy") });
		expect(res.body.members.find((m) => m.user._id === id("anna")).user.name).toBe("Anna Lee");
		expect((await api().get(`/api/groups/${group._id}`).set(as("sam"))).status).toBe(403);
	});
});

describe("reading and unread counts", () => {
	let group;
	beforeEach(async () => {
		group = (await createGroup("huy", ["anna", "ben"], "Crew")).body;
	});

	it("counts unread messages per member and shows the latest message in the list", async () => {
		await send("anna", group._id, "one");
		await send("anna", group._id, "two");
		const huy = (await api().get("/api/groups").set(as("huy"))).body[0];
		expect(huy.unread).toBe(2);
		expect(huy.lastMessage).toMatchObject({ content: "two", sender: { name: "Anna Lee" } });
		const anna = (await api().get("/api/groups").set(as("anna"))).body[0];
		expect(anna.unread).toBe(0);
	});

	it("marks read and tells the group who has seen it", async () => {
		await send("anna", group._id, "one");
		mockIo.emit.mockClear();
		const res = await api().put(`/api/groups/${group._id}/read`).set(as("ben"));
		expect(res.status).toBe(200);
		expect((await api().get("/api/groups").set(as("ben"))).body[0].unread).toBe(0);
		expect(mockIo.emit).toHaveBeenCalledWith("groupRead", expect.objectContaining({ group: group._id, user: id("ben") }));

		// "Seen by" on the latest message: everyone whose last read is at or after it, except the sender.
		const view = await read("anna", group._id);
		const latest = new Date(view.body.messages.at(-1).timestamp);
		const seen = view.body.readBy.filter((r) => r.user !== id("anna") && new Date(r.lastReadAt) >= latest);
		expect(seen.map((r) => r.user)).toEqual([id("ben")]);
	});
});

describe("phone notifications (#372)", () => {
	let group;
	const pushedTo = () => sendPushToUser.mock.calls.map(([user]) => String(user)).sort();
	const settle = () => new Promise((r) => setTimeout(r, 300)); // pushes go out after the reply
	beforeEach(async () => {
		group = (await createGroup("huy", ["anna", "ben"], "Crew")).body;
		sendPushToUser.mockClear();
	});

	it("notifies everyone but the sender, and opens the group", async () => {
		await send("anna", group._id, "Courts at 7?");
		await settle();
		expect(pushedTo()).toEqual([id("ben"), id("huy")].sort());
		expect(sendPushToUser).toHaveBeenCalledWith(id("ben"), expect.objectContaining({ title: "Crew", body: "Anna: Courts at 7?", url: `/messages?group=${group._id}` }));
	});

	it("shows <3 as typed on the lock screen", async () => {
		await send("anna", group._id, "I <3 this, 5 > 4 &amp;lt;");
		await settle();
		expect(sendPushToUser).toHaveBeenCalledWith(id("ben"), expect.objectContaining({ body: "Anna: I <3 this, 5 > 4 &amp;lt;" }));
	});

	it("doesn't notify someone who has the group open", async () => {
		openOn = [{ rooms: new Set(["socket-1", `open-group:${group._id}`, id("ben")]) }];
		await send("anna", group._id, "Courts at 7?");
		await settle();
		openOn = [];
		expect(mockIo.in).toHaveBeenCalledWith(`open-group:${group._id}`);
		expect(pushedTo()).toEqual([id("huy")]);

		// Their 5 minutes weren't used up: once they close it, the next message does notify them.
		sendPushToUser.mockClear();
		await send("anna", group._id, "Anyone?");
		await settle();
		expect(pushedTo()).toEqual([id("ben")]);
	});

	it("sends at most one notification per group every 5 minutes", async () => {
		await send("anna", group._id, "one");
		await send("anna", group._id, "two");
		await settle();
		expect(sendPushToUser).toHaveBeenCalledTimes(2); // Huy and Ben, once each

		sendPushToUser.mockClear();
		await GroupChat.updateOne({ _id: group._id }, { $set: { "members.$[].lastPushAt": new Date(Date.now() - 6 * 60 * 1000) } });
		await send("anna", group._id, "three");
		await settle();
		expect(pushedTo()).toEqual([id("ben"), id("huy")].sort());
	});

	it("writes nothing for members who were notified in the last 5 minutes", async () => {
		await send("anna", group._id, "one");
		await settle();
		expect(sendPushToUser).toHaveBeenCalledTimes(2);
		const writes = jest.spyOn(GroupChat, "findOneAndUpdate");
		try {
			await send("anna", group._id, "two");
			await settle();
			expect(writes).toHaveBeenCalledTimes(1); // the message itself
		} finally {
			writes.mockRestore();
		}
	});

	it("skips muted members, and unmuting brings notifications back", async () => {
		const muted = await api().put(`/api/groups/${group._id}/mute`).set(as("ben")).send({ muted: true });
		expect(muted.status).toBe(200);
		expect((await api().get(`/api/groups/${group._id}`).set(as("ben"))).body.muted).toBe(true);
		await send("anna", group._id, "one");
		await settle();
		expect(pushedTo()).toEqual([id("huy")]);

		await api().put(`/api/groups/${group._id}/mute`).set(as("ben")).send({ muted: false });
		await GroupChat.updateOne({ _id: group._id }, { $set: { "members.$[].lastPushAt": null } });
		sendPushToUser.mockClear();
		await send("anna", group._id, "two");
		await settle();
		expect(pushedTo()).toContain(id("ben"));
	});

	it("never notifies for a flagged message", async () => {
		await send("anna", group._id, "you are nasty");
		await settle();
		expect(sendPushToUser).not.toHaveBeenCalled();
	});

	it("only members can mute, and mute needs a yes or no", async () => {
		expect((await api().put(`/api/groups/${group._id}/mute`).set(as("sam")).send({ muted: true })).status).toBe(403);
		expect((await api().put(`/api/groups/${group._id}/mute`).set(as("ben")).send({ muted: "yes" })).status).toBe(400);
	});

	it("still sends the message when a notification fails", async () => {
		sendPushToUser.mockRejectedValue(new Error("push service down"));
		const res = await send("anna", group._id, "hello");
		await settle();
		expect(res.status).toBe(201);
		sendPushToUser.mockResolvedValue({ success: true });
	});
});

describe("idempotent clientMessageId in group chats", () => {
	let group;
	const settle = () => new Promise((r) => setTimeout(r, 300));
	beforeEach(async () => {
		await GroupMessage.createIndexes();
		group = (await createGroup("huy", ["anna", "ben"], "Crew")).body;
		mockIo.to.mockClear();
		mockIo.emit.mockClear();
		sendPushToUser.mockClear();
	});

	it("defines a partial unique index per sender on GroupMessage", () => {
		expect(GroupMessage.schema.indexes()).toContainEqual([
			{ sender: 1, clientMessageId: 1 },
			expect.objectContaining({
				unique: true,
				partialFilterExpression: { clientMessageId: { $type: "string" } },
			}),
		]);
	});

	it("validates optional clientMessageId", async () => {
		for (const bad of ["", "   ", 42, null, {}, "x".repeat(65)]) {
			const res = await api()
				.post(`/api/groups/${group._id}/messages`)
				.set(as("anna"))
				.send({ content: "hi", clientMessageId: bad });
			expect(res.status).toBe(400);
		}
		expect(await GroupMessage.countDocuments({ group: group._id })).toBe(0);
	});

	it("deduplicates concurrent and sequential repeats without emitting or pushing twice, and still works without an id", async () => {
		const post = (who, clientMessageId, content = "Courts at 7?") =>
			api()
				.post(`/api/groups/${group._id}/messages`)
				.set(as(who))
				.send(clientMessageId === undefined ? { content } : { content, clientMessageId });

		const [r1, r2] = await Promise.all([post("anna", "grp-id-1"), post("anna", "grp-id-1")]);
		await settle();
		expect(r1.status).toBe(201);
		expect(r2.status).toBe(201);
		expect(r1.body._id).toBe(r2.body._id);
		expect(r1.body.clientMessageId).toBe("grp-id-1");
		expect(r2.body).toEqual(r1.body);
		expect(await GroupMessage.countDocuments({ group: group._id })).toBe(1);
		// Emitted once to the 3 members, pushed once to Huy and Ben
		expect(mockIo.emit.mock.calls.filter(([ev]) => ev === "groupMessage")).toHaveLength(3);
		expect(sendPushToUser).toHaveBeenCalledTimes(2);

		// Sequential retry does not create a second message, emit, or push
		mockIo.emit.mockClear();
		sendPushToUser.mockClear();
		const r3 = await post("anna", "grp-id-1");
		await settle();
		expect(r3.status).toBe(201);
		expect(r3.body).toEqual(r1.body);
		expect(await GroupMessage.countDocuments({ group: group._id })).toBe(1);
		expect(mockIo.emit).not.toHaveBeenCalled();
		expect(sendPushToUser).not.toHaveBeenCalled();

		// History returns clientMessageId
		expect((await read("ben", group._id)).body.messages[0].clientMessageId).toBe("grp-id-1");

		// Another member can use the same clientMessageId
		const fromBen = await post("ben", "grp-id-1", "Me too");
		expect(fromBen.status).toBe(201);
		expect(fromBen.body._id).not.toBe(r1.body._id);

		// Old clients sending no clientMessageId still work
		const old1 = await post("anna", undefined, "no id 1");
		const old2 = await post("anna", undefined, "no id 2");
		expect(old1.status).toBe(201);
		expect(old2.status).toBe(201);
		expect(old1.body._id).not.toBe(old2.body._id);
	});

	it("still refuses a repeat from someone who is no longer a member", async () => {
		const first = await api()
			.post(`/api/groups/${group._id}/messages`)
			.set(as("anna"))
			.send({ content: "Still here", clientMessageId: "grp-left-1" });
		expect(first.status).toBe(201);

		await GroupChat.updateOne({ _id: group._id }, { $pull: { members: { user: people.anna._id } } });

		const retry = await api()
			.post(`/api/groups/${group._id}/messages`)
			.set(as("anna"))
			.send({ content: "Still here", clientMessageId: "grp-left-1" });
		expect(retry.status).toBe(403);
	});
});
