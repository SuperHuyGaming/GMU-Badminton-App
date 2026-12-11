// Admins reading private chats: only with a reason, always logged, and without leaving a trace in the chat.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/User");
jest.mock("../models/Post");
jest.mock("../models/Reply");
jest.mock("../models/Message");
jest.mock("../models/Feedback");
jest.mock("../models/ProposedTournament");
jest.mock("../models/ChatAccess");
jest.mock("../models/GroupChat");
jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn() }));
jest.mock("../utils/feedCache", () => ({ invalidateFeed: jest.fn() }));

const User = require("../models/User");
const Message = require("../models/Message");
const ChatAccess = require("../models/ChatAccess");
const GroupChat = require("../models/GroupChat");
const { JWT_SECRET } = require("../config/jwtSecret");

const adminId = "660000000000000000000001";
const userId = "660000000000000000000002";
const ann = "660000000000000000000003";
const bob = "660000000000000000000004";
const passId = "660000000000000000000050";
const messageId = "660000000000000000000020";
const adminToken = jwt.sign({ userId: adminId, role: "admin" }, JWT_SECRET);
const userToken = jwt.sign({ userId, role: "user" }, JWT_SECRET);

const app = express();
app.use(express.json());
app.use("/api/admin", require("../routes/admin"));
app.use("/api/messages", require("../routes/messages"));
app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));

const chain = (result) => {
	const q = { then: (ok, bad) => Promise.resolve(result).then(ok, bad) };
	for (const m of ["select", "sort", "skip", "limit", "populate", "lean"]) q[m] = jest.fn(() => q);
	return q;
};
const as = (token) => ({
	get: (path) => request(app).get(path).set("Authorization", `Bearer ${token}`),
	post: (path, body) => request(app).post(path).set("Authorization", `Bearer ${token}`).send(body),
	put: (path) => request(app).put(path).set("Authorization", `Bearer ${token}`),
});
const admin = as(adminToken);
const member = as(userToken);
const reading = (extra = {}) => `/api/admin/chats/open/${passId}?${new URLSearchParams(extra)}`;
const pass = { _id: passId, admin: adminId, people: [ann, bob], expiresAt: new Date(Date.now() + 60000) };

beforeEach(() => {
	jest.resetAllMocks();
	User.findById.mockImplementation((id) => chain({ _id: id, name: "Ada Admin", role: id === adminId ? "admin" : "user" }));
	User.find.mockReturnValue(chain([{ _id: ann, name: "Ann" }]));
	Message.exists.mockResolvedValue({ _id: messageId });
	ChatAccess.create.mockImplementation(async (doc) => ({ ...doc, _id: passId }));
});
afterEach(() => {
	// Looking must never mark anything as read.
	expect(Message.updateMany).not.toHaveBeenCalled();
});

describe("who may look", () => {
	it.each(["/chats", "/chats/access-log", `/chats/open/${passId}`])("%s is for admins only", async (path) => {
		expect((await member.get(`/api/admin${path}`)).status).toBe(403);
		expect((await request(app).get(`/api/admin${path}`)).status).toBe(401);
	});
	it("opening a chat is for admins only", async () => {
		expect((await member.post("/api/admin/chats/open", { people: [ann, bob], reason: "checking a report" })).status).toBe(403);
	});
});

describe("opening a chat", () => {
	const open = (body) => admin.post("/api/admin/chats/open", body);

	it.each([[undefined], [""], ["   hi   "], [{ $ne: "" }], [["a reason in a list"]], ["x".repeat(301)]])("refuses the reason %p", async (reason) => {
		expect((await open({ people: [ann, bob], reason })).status).toBe(400);
		expect(ChatAccess.create).not.toHaveBeenCalled();
	});

	it.each([[undefined], [[[ann]]], [[[ann, ann]]], [[[ann, "junk"]]], [[[ann, { $ne: null }]]], [[[ann, bob, userId]]]])("refuses the people %p", async (people) => {
		expect((await open({ people, reason: "checking a report" })).status).toBe(400);
		expect(ChatAccess.create).not.toHaveBeenCalled();
	});

	it("logs who, whose chat, and why, and answers with a pass that expires", async () => {
		const res = await open({ people: [bob, ann], reason: "  Ann reported threats  " });
		expect(res.status).toBe(201);
		expect(ChatAccess.create).toHaveBeenCalledWith(
			expect.objectContaining({ admin: adminId, adminName: "Ada Admin", people: [ann, bob], reason: "Ann reported threats" })
		);
		expect(res.body.id).toBe(passId);
		const minutes = (new Date(res.body.expiresAt) - Date.now()) / 60000;
		expect(minutes).toBeGreaterThan(29);
		expect(minutes).toBeLessThanOrEqual(30);
	});

	it("gives no pass when the log can't be written", async () => {
		ChatAccess.create.mockRejectedValue(new Error("db down"));
		const res = await open({ people: [ann, bob], reason: "checking a report" });
		expect(res.status).toBe(500);
		expect(res.body.id).toBeUndefined();
	});

	it("does not log a chat that does not exist", async () => {
		Message.exists.mockResolvedValue(null);
		expect((await open({ people: [ann, bob], reason: "checking a report" })).status).toBe(404);
		expect(ChatAccess.create).not.toHaveBeenCalled();
	});
});

describe("reading an opened chat", () => {
	it("shows the messages oldest first, with names, hiding censored text", async () => {
		ChatAccess.findOne.mockReturnValue(chain(pass));
		Message.find.mockReturnValue(chain([
			{ _id: "m2", sender: bob, receiver: ann, content: "rude", isDeletedByAdmin: true, timestamp: "2026-12-02" },
			{ _id: "m1", sender: ann, receiver: bob, content: "hello", timestamp: "2026-12-01" },
		]));
		const res = await admin.get(reading());
		expect(res.status).toBe(200);
		expect(res.body.messages.map((m) => [m._id, m.content])).toEqual([["m1", "hello"], ["m2", "Censored"]]);
		expect(res.body.people).toEqual([{ _id: ann, name: "Ann" }, { _id: bob, name: "Deleted user" }]);
		expect(res.body.hasMore).toBe(false);
		expect(res.headers["cache-control"]).toBe("no-store");
	});

	it("needs a pass this admin opened that has not run out", async () => {
		ChatAccess.findOne.mockReturnValue(chain(null));
		const res = await admin.get(reading());
		expect(res.status).toBe(403);
		expect(ChatAccess.findOne).toHaveBeenCalledWith({ _id: passId, admin: adminId, group: null, expiresAt: { $gt: expect.any(Date) } });
		expect(Message.find).not.toHaveBeenCalled();
		expect((await admin.get("/api/admin/chats/open/junk")).status).toBe(400);
	});

	it("never reads outside the opened chat, even with a cursor from another one", async () => {
		ChatAccess.findOne.mockReturnValue(chain(pass));
		Message.findOne.mockReturnValue(chain(null));
		expect((await admin.get(reading({ before: messageId }))).status).toBe(400);
		expect(Message.findOne.mock.calls[0][0]).toMatchObject({
			_id: messageId,
			$or: [{ sender: ann, receiver: bob }, { sender: bob, receiver: ann }],
		});
		expect((await admin.get(`/api/admin/chats/open/${passId}?before[$ne]=x`)).status).toBe(400);
	});

	it("starts at a reported message, with what came before and after it", async () => {
		ChatAccess.findOne.mockReturnValue(chain(pass));
		Message.findOne.mockReturnValue(chain({ _id: messageId, timestamp: "2026-12-02" }));
		Message.find
			.mockReturnValueOnce(chain([{ _id: messageId, content: "rude" }, { _id: "m1", content: "hi" }]))
			.mockReturnValueOnce(chain([{ _id: "m3", content: "why" }]));
		const { body } = await admin.get(reading({ around: messageId }));
		expect(body.messages.map((m) => m._id)).toEqual(["m1", messageId, "m3"]);
		expect(body).toMatchObject({ hasMore: false, hasNewer: false });
		for (const [filter] of Message.find.mock.calls) expect(filter.$and[0]).toEqual({ $or: [{ sender: ann, receiver: bob }, { sender: bob, receiver: ann }] });
	});

	it("says when there are older messages", async () => {
		ChatAccess.findOne.mockReturnValue(chain(pass));
		Message.find.mockReturnValue(chain(Array.from({ length: 51 }, (_, i) => ({ _id: `m${i}`, sender: ann, receiver: bob, content: "x" }))));
		const { body } = await admin.get(reading());
		expect(body.hasMore).toBe(true);
		expect(body.messages).toHaveLength(50);
		expect(body.messages.at(-1)._id).toBe("m0");
	});
});

describe("lists", () => {
	it("lists chats without any text", async () => {
		Message.aggregate.mockResolvedValue([{ items: [{ _id: { a: ann, b: bob }, count: 7, reported: 1, lastAt: "2026-12-02T00:00:00.000Z" }], total: [{ n: 1 }] }]);
		const res = await admin.get("/api/admin/chats");
		expect(res.body).toMatchObject({
			total: 1,
			page: 1,
			items: [{ _id: `${ann}-${bob}`, people: [{ _id: ann, name: "Ann" }, { _id: bob, name: "Deleted user" }], count: 7, reported: 1 }],
		});
		expect(JSON.stringify(Message.aggregate.mock.calls[0][0])).not.toContain("content");
	});

	it("one member's chats are matched by that member; a bad id is refused", async () => {
		Message.aggregate.mockResolvedValue([{ items: [], total: [] }]);
		await admin.get(`/api/admin/chats?user=${ann}`);
		const match = Message.aggregate.mock.calls[0][0][0].$match;
		expect(String(match.$or[0].sender)).toBe(ann);
		expect(match.timestamp).toBeUndefined();
		expect((await admin.get("/api/admin/chats?user=junk")).status).toBe(400);
		expect((await admin.get(`/api/admin/chats?user=${ann}&with=junk`)).status).toBe(400);
		expect((await admin.get(`/api/admin/chats?with=${ann}`)).status).toBe(400);
		expect((await admin.get("/api/admin/chats?user[$ne]=x")).status).toBe(400);
	});

	it("with no person and no dates, looks at the last 90 days only", async () => {
		Message.aggregate.mockResolvedValue([{ items: [], total: [] }]);
		await admin.get("/api/admin/chats");
		const since = Message.aggregate.mock.calls[0][0][0].$match.timestamp.$gte;
		expect(Math.round((Date.now() - since) / 86400000)).toBe(90);
	});

	it("shows the access log, newest first", async () => {
		const q = chain([{ _id: passId, adminName: "Ada Admin", people: [ann, bob], reason: "why", openedAt: "2026-12-08" }]);
		ChatAccess.find.mockReturnValue(q);
		ChatAccess.countDocuments.mockResolvedValue(1);
		const res = await admin.get("/api/admin/chats/access-log");
		expect(res.body.items[0]).toMatchObject({ adminName: "Ada Admin", reason: "why", group: null, people: [{ name: "Ann" }, { name: "Deleted user" }] });
		expect(q.sort).toHaveBeenCalledWith({ openedAt: -1, _id: -1 });
		expect(GroupChat.find).not.toHaveBeenCalled();
	});

	it("names group chats in the access log in one query, including unnamed and deleted groups", async () => {
		const g1 = "660000000000000000000091";
		const g2 = "660000000000000000000092";
		const g3 = "660000000000000000000093";
		ChatAccess.find.mockReturnValue(chain([
			{ _id: "a1", adminName: "Ada Admin", people: [ann, bob], group: null, reason: "1:1 check", openedAt: "2026-12-08" },
			{ _id: "a2", adminName: "Ada Admin", people: [ann], group: g1, reason: "group report", openedAt: "2026-12-07" },
			{ _id: "a3", adminName: "Ada Admin", people: [], group: g2, reason: "empty group", openedAt: "2026-12-06" },
			{ _id: "a4", adminName: "Ada Admin", people: [], group: g3, reason: "gone group", openedAt: "2026-12-05" },
			{ _id: "a5", adminName: "Ada Admin", people: [ann], group: g1, reason: "follow up", openedAt: "2026-12-04" },
		]));
		ChatAccess.countDocuments.mockResolvedValue(5);
		GroupChat.find.mockReturnValue(chain([
			{ _id: g1, name: "Smash crew" },
			{ _id: g2, name: "   " },
		]));
		const res = await admin.get("/api/admin/chats/access-log");
		expect(res.status).toBe(200);
		expect(res.body.items.map((item) => item.group)).toEqual([
			null,
			{ _id: g1, name: "Smash crew" },
			{ _id: g2, name: "Unnamed group" },
			{ _id: g3, name: "Deleted group" },
			{ _id: g1, name: "Smash crew" },
		]);
		expect(GroupChat.find).toHaveBeenCalledTimes(1);
		expect(GroupChat.find).toHaveBeenCalledWith({ _id: { $in: [g1, g2, g3] } });
	});
});

describe("no way round the reason", () => {
	it("the member message routes no longer let an admin into other people's chats", async () => {
		expect((await admin.get(`/api/messages/${ann}/${bob}`)).status).toBe(403);
		expect((await admin.get(`/api/messages/recent/${ann}`)).status).toBe(403);
		expect((await admin.put(`/api/messages/read/${ann}/${bob}`)).status).toBe(403);
		expect(Message.find).not.toHaveBeenCalled();
	});

	it("one message can't be read by id", async () => {
		Message.findById.mockReturnValue(chain({ _id: messageId, content: "secret" }));
		expect((await admin.get(`/api/admin/messages/${messageId}`)).status).toBe(404);
	});

	it("reported messages come without their text", async () => {
		const q = chain([]);
		Message.find.mockReturnValue(q);
		Message.countDocuments.mockResolvedValue(0);
		expect((await admin.get("/api/admin/flagged-messages")).body).toEqual({ items: [], total: 0, page: 1, limit: 25 });
		expect(q.select).toHaveBeenCalledWith("sender receiver timestamp flagReason");
	});

	it("dismissing a report does not send the text back", async () => {
		Message.findByIdAndUpdate.mockReturnValue(chain({ _id: messageId, content: "secret" }));
		const res = await admin.put(`/api/admin/messages/${messageId}/dismiss`);
		expect(res.status).toBe(200);
		expect(JSON.stringify(res.body)).not.toContain("secret");
	});

	it("only the two people in a chat can report a message", async () => {
		const msg = { _id: messageId, sender: ann, receiver: bob, save: jest.fn() };
		Message.findById.mockResolvedValue(msg);
		expect((await member.post(`/api/messages/report/${messageId}`)).status).toBe(403);
		expect(msg.save).not.toHaveBeenCalled();
		msg.receiver = userId;
		expect((await member.post(`/api/messages/report/${messageId}`)).status).toBe(200);
	});
});
