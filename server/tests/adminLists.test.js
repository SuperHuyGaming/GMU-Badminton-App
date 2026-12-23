// The admin lists: paging, search, dates and the queue summary.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/User");
jest.mock("../models/Post");
jest.mock("../models/Reply");
jest.mock("../models/Message");
jest.mock("../models/GroupMessage");
jest.mock("../models/GroupChat");
jest.mock("../models/Feedback");
jest.mock("../models/ProposedTournament");
jest.mock("../utils/feedCache", () => ({ invalidateFeed: jest.fn() }));

const User = require("../models/User");
const Post = require("../models/Post");
const Message = require("../models/Message");
const GroupMessage = require("../models/GroupMessage");
const GroupChat = require("../models/GroupChat");
const Feedback = require("../models/Feedback");
const ProposedTournament = require("../models/ProposedTournament");
const notifyAdmins = require("../utils/notifyAdmins");
const { JWT_SECRET } = require("../config/jwtSecret");

const adminId = "660000000000000000000001";
const adminToken = jwt.sign({ userId: adminId, role: "admin" }, JWT_SECRET);
const userToken = jwt.sign({ userId: "660000000000000000000002", role: "user" }, JWT_SECRET);

const app = express();
app.use(express.json());
app.use("/api/admin", require("../routes/admin"));

const chain = (result) => {
	const q = { then: (ok, bad) => Promise.resolve(result).then(ok, bad) };
	for (const m of ["select", "sort", "skip", "limit", "populate", "lean"]) q[m] = jest.fn(() => q);
	return q;
};
const get = (path, token = adminToken) => request(app).get(`/api/admin${path}`).set("Authorization", `Bearer ${token}`);

beforeEach(() => {
	jest.resetAllMocks();
	// accountGuard looks the signed-in account up.
	User.findById.mockImplementation((id) => chain({ _id: id, role: id === adminId ? "admin" : "user" }));
	for (const M of [User, Post, Message, Feedback, ProposedTournament]) M.countDocuments.mockResolvedValue(0);
});

describe("admin lists", () => {
	it.each(["/summary", "/users", "/posts", "/flagged", "/flagged-messages"])("%s is for admins only", async (path) => {
		expect((await get(path, userToken)).status).toBe(403);
		expect((await request(app).get(`/api/admin${path}`)).status).toBe(401);
	});

	it("returns one page of users with the total", async () => {
		const q = chain([{ _id: "u1", name: "Sam" }]);
		User.find.mockReturnValue(q);
		User.countDocuments.mockResolvedValue(60);
		const res = await get("/users?page=3");
		expect(res.body).toEqual({ items: [{ _id: "u1", name: "Sam" }], total: 60, page: 3, limit: 25 });
		expect(q.skip).toHaveBeenCalledWith(50);
		expect(q.select).toHaveBeenCalledWith("name email role createdAt lastActive");
	});

	it("caps the page size and ignores bad page numbers", async () => {
		const q = chain([]);
		User.find.mockReturnValue(q);
		expect((await get("/users?page=-4&limit=99999")).body).toMatchObject({ page: 1, limit: 100 });
	});

	it("matches search text literally and ignores query operators", async () => {
		User.find.mockReturnValue(chain([]));
		await get(`/users?q=${encodeURIComponent("a.b*(")}`);
		expect(User.find.mock.calls[0][0].$or[0].name.$regex).toBe("a\\.b\\*\\(");
		await get("/users?q[$ne]=x&role[$ne]=user");
		expect(User.find.mock.calls[1][0]).toEqual({});
	});

	it("leaves hidden posts out unless asked, and shortens the text", async () => {
		Post.find.mockReturnValue(chain([{ _id: "p1", title: "Hi", content: "x".repeat(500) }]));
		const res = await get("/posts");
		expect(Post.find.mock.calls[0][0]).toEqual({ status: { $ne: "deleted" } });
		expect(res.body.items[0].content).toBeUndefined();
		expect(res.body.items[0].excerpt).toHaveLength(140);
		await get("/posts?status=hidden");
		expect(Post.find.mock.calls[1][0]).toEqual({ status: "deleted" });
	});

	it("counts what waits in each queue, without hidden posts", async () => {
		ProposedTournament.countDocuments.mockResolvedValue(1);
		Post.countDocuments.mockResolvedValue(2);
		Message.countDocuments.mockResolvedValue(3);
		GroupMessage.countDocuments.mockResolvedValue(2);
		GroupChat.countDocuments.mockResolvedValue(1); // group chats have their own queue
		Feedback.countDocuments.mockResolvedValueOnce(4).mockResolvedValueOnce(5);
		expect((await get("/summary")).body).toEqual({ tournaments: 1, moderation: 2, reportedMessages: 3, groupReports: 3, feedback: 4, errors: 5 });
		expect(Post.countDocuments.mock.calls[0][0].status).toEqual({ $ne: "deleted" });
	});

	it("approving clears flagged comments and replies, and leaves the others alone", async () => {
		const reported = { reportCount: 1, isFlagged: false, reports: [{ reason: "x" }], replies: [{ isFlagged: true, reports: [{}], reportCount: 3 }] };
		const flagged = { isFlagged: true, reports: [{}], reportCount: 3, replies: [] };
		Post.findById.mockResolvedValue({ _id: "660000000000000000000010", comments: [flagged, reported], save: jest.fn() });
		const res = await request(app).put("/api/admin/flagged/660000000000000000000010/approve").set("Authorization", `Bearer ${adminToken}`);
		expect(res.status).toBe(200);
		expect(flagged).toMatchObject({ isFlagged: false, reports: [], reportCount: 0 });
		expect(reported.replies[0]).toMatchObject({ isFlagged: false, reports: [], reportCount: 0 });
		expect(reported.reportCount).toBe(1);
	});

	it("approving a post another admin hid leaves it hidden", async () => {
		const post = { _id: "660000000000000000000010", status: "deleted", hiddenReason: "Harassment", comments: [], save: jest.fn() };
		Post.findById.mockResolvedValue(post);
		const res = await request(app).put("/api/admin/flagged/660000000000000000000010/approve").set("Authorization", `Bearer ${adminToken}`);
		expect(res.status).toBe(409);
		expect(post).toMatchObject({ status: "deleted", hiddenReason: "Harassment" });
		expect(post.save).not.toHaveBeenCalled();
	});
});

describe("notifyAdmins", () => {
	const emit = jest.fn();
	const io = { emit: jest.fn(), to: jest.fn(() => ({ emit })) };
	beforeEach(() => io.to.mockImplementation(() => ({ emit })));

	it("sends to admins only", async () => {
		User.find.mockReturnValue(chain([{ _id: adminId }]));
		await notifyAdmins(io, "feedbackCreated", { a: 1 });
		expect(io.to).toHaveBeenCalledWith([adminId]);
		expect(emit).toHaveBeenCalledWith("feedbackCreated", { a: 1 });
		expect(io.emit).not.toHaveBeenCalled();
	});

	it("sends to nobody when there are no admins, and never throws", async () => {
		User.find.mockReturnValue(chain([]));
		await notifyAdmins(io, "x", {});
		User.find.mockImplementation(() => { throw new Error("db down"); });
		await notifyAdmins(io, "x", {});
		expect(io.to).not.toHaveBeenCalled();
	});
});
