// Who is in a group and who runs it, when several things happen at the same moment.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn(async () => ({ isFlagged: false, reason: "", score: 0 })) }));
jest.mock("../utils/pushNotifications", () => ({ sendPushToUser: jest.fn().mockResolvedValue({ success: true }) }));

const User = require("../models/User");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const { removeFromGroup } = require("../services/groupMembership");
const { deleteAccount } = require("../services/accountDeletion");
const { JWT_SECRET } = require("../config/jwtSecret");

let emitted;
const io = { to: (room) => ({ emit: (event, payload) => emitted.push([String(room), event, payload]) }), in: () => ({ disconnectSockets: () => {} }) };
const app = express();
app.use(express.json());
app.set("io", io);
app.use("/api/groups", require("../routes/groups"));
app.use("/api/admin", require("../routes/admin"));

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
let group;
const id = (who) => String(people[who]._id);
const as = (who) => ({ Authorization: `Bearer ${jwt.sign({ userId: id(who), role: people[who].role }, JWT_SECRET)}` });
const api = () => request(app);
const saved = () => GroupChat.findById(group._id).lean();
const membersOf = (g) => g.members.map((m) => String(m.user));

beforeEach(async () => {
	emitted = [];
	await mongoose.connection.db.dropDatabase();
	people = {};
	for (const name of ["Huy", "Anna", "Ben", "Kim", "Boss"]) {
		const key = name.toLowerCase();
		people[key] = await User.create({ name, email: `${key}@gmu.edu`, password: "not-used-in-tests", role: key === "boss" ? "admin" : "user" });
	}
	await User.updateOne({ _id: id("huy") }, { friends: ["anna", "ben", "kim"].map(id) });
	const day = (n) => new Date(Date.UTC(2026, 0, n));
	group = await GroupChat.create({ name: "Crew", admin: id("huy"), members: ["huy", "anna", "ben"].map((who, i) => ({ user: id(who), joinedAt: day(i + 2) })) });
});
afterEach(() => jest.restoreAllMocks());

// Runs `meanwhile` just before the next call of a model method, as if someone else got there first.
const justBefore = (model, method, meanwhile) => {
	const real = model[method].bind(model);
	jest.spyOn(model, method).mockImplementationOnce(async (...args) => {
		await meanwhile();
		return real(...args);
	});
};

// Someone whose account is gone but who is still on the member list, as older versions could leave behind.
const addDeletedMember = async ({ admin = false } = {}) => {
	const user = new mongoose.Types.ObjectId();
	await GroupChat.collection.updateOne({}, { $push: { members: { user, joinedAt: new Date(0), lastReadAt: new Date(0), muted: false } }, ...(admin && { $set: { admin: user } }) });
	return user;
};

describe("when the admin leaves", () => {
	it("hands the group over in the same step, whatever happens after it", async () => {
		const real = GroupChat.findOneAndUpdate.bind(GroupChat);
		jest.spyOn(GroupChat, "findOneAndUpdate").mockImplementationOnce(real).mockImplementation(() => {
			throw new Error("connection lost");
		});
		await removeFromGroup(group._id, id("huy"), "Huy left the group", io).catch(() => {});
		expect(String((await saved()).admin)).toBe(id("anna"));
	});

	it("never picks someone leaving at the same moment", async () => {
		await Promise.all(["huy", "anna"].map((who) => removeFromGroup(group._id, id(who), `${who} left`, io)));
		const g = await saved();
		expect(membersOf(g)).toEqual([id("ben")]);
		expect(String(g.admin)).toBe(id("ben"));
	});

	it("never picks a deleted account, and takes it off the list", async () => {
		await addDeletedMember();
		await removeFromGroup(group._id, id("huy"), "Huy left the group", io);
		const g = await saved();
		expect(String(g.admin)).toBe(id("anna"));
		expect(membersOf(g)).toEqual([id("anna"), id("ben")]);
	});
});

it("deletes a group once only deleted accounts are left in it", async () => {
	await addDeletedMember();
	for (const who of ["huy", "anna", "ben"]) await removeFromGroup(group._id, id(who), `${who} left`, io);
	expect(await saved()).toBeNull();
});

it("gives a group whose admin's account is gone a new admin when a member opens it", async () => {
	const old = await addDeletedMember({ admin: true });
	const res = await api().get(`/api/groups/${group._id}`).set(as("ben"));
	expect(res.body.admin).toBe(id("huy"));
	expect(membersOf(await saved())).not.toContain(String(old));
	expect(emitted).toContainEqual([id("anna"), "groupUpdated", expect.objectContaining({ admin: id("huy") })]);
});

describe("adding someone while their account is being deleted", () => {
	it("leaves them out when the account is already gone", async () => {
		justBefore(GroupChat, "updateOne", () => User.deleteOne({ _id: id("kim") }));
		await api().post(`/api/groups/${group._id}/members`).set(as("huy")).send({ memberIds: [id("kim")] });
		expect(membersOf(await saved())).toEqual(["huy", "anna", "ben"].map(id));
		expect(await GroupMessage.countDocuments({ group: group._id })).toBe(0);
	});

	it("takes them out again when they were added just before the account went", async () => {
		justBefore(User, "deleteOne", () => GroupChat.collection.updateOne({}, { $push: { members: { user: people.kim._id, joinedAt: new Date(), lastReadAt: new Date() } } }));
		await deleteAccount(id("kim"), { io });
		expect(membersOf(await saved())).toEqual(["huy", "anna", "ben"].map(id));
	});
});

describe("reports", () => {
	const dismiss = () => api().put(`/api/admin/groups/${group._id}/reports/dismiss`).set(as("boss"));

	it("keeps a report that arrives while an admin dismisses the earlier ones", async () => {
		await api().post(`/api/groups/${group._id}/report`).set(as("ben")).send({ reason: "Spam" });
		justBefore(GroupChat, "updateOne", () => GroupChat.collection.updateOne({}, { $push: { reports: { by: people.anna._id, reason: "Rude", at: new Date() } } }));
		expect((await dismiss()).status).toBe(200);
		expect((await saved()).reports.map((r) => r.reason)).toEqual(["Rude"]);
	});

	it("can dismiss a group made before groups had reports", async () => {
		await GroupChat.collection.updateOne({}, { $unset: { reports: 1, dismissedReporters: 1 } });
		expect((await dismiss()).status).toBe(200);
	});

	it("doesn't put a message back in the queue after an admin removed it", async () => {
		const msg = await GroupMessage.create({ group: group._id, sender: id("anna"), content: "hi" });
		justBefore(GroupMessage, "updateOne", () => GroupMessage.collection.updateOne({}, { $set: { isDeletedByAdmin: true } }));
		await api().post(`/api/groups/${group._id}/messages/${msg._id}/report`).set(as("ben")).send({});
		expect((await GroupMessage.findById(msg._id)).isFlagged).toBe(false);
	});
});

it("tells someone nothing about the group if they were removed while muting it", async () => {
	const remove = () => GroupChat.collection.updateOne({}, { $pull: { members: { user: people.ben._id } } });
	justBefore(GroupChat, "updateOne", remove);
	justBefore(GroupChat, "findOneAndUpdate", remove);
	const res = await api().put(`/api/groups/${group._id}/mute`).set(as("ben")).send({ muted: true });
	expect(res.status).toBe(403);
	expect(emitted).toEqual([]);
});
