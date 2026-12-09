// An admin looking at one member, and at everyone's comments.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/User");
jest.mock("../models/Post");
jest.mock("../models/Reply");
jest.mock("../models/Message");
jest.mock("../models/Feedback");
jest.mock("../models/ProposedTournament");
jest.mock("../models/ActivityFeed");
jest.mock("../utils/feedCache", () => ({ invalidateFeed: jest.fn(), get: jest.fn(), set: jest.fn(() => "etag") }));

const User = require("../models/User");
const Post = require("../models/Post");
const ActivityFeed = require("../models/ActivityFeed");
const feedCache = require("../utils/feedCache");
const { JWT_SECRET } = require("../config/jwtSecret");

const adminId = "660000000000000000000001";
const ann = "660000000000000000000003";
const friend = "660000000000000000000004";
const token = (userId, role) => jwt.sign({ userId, role }, JWT_SECRET);

const app = express();
app.use("/api/admin", require("../routes/admin"));
const get = (path, t = token(adminId, "admin")) => request(app).get(`/api/admin${path}`).set("Authorization", `Bearer ${t}`);

const chain = (result) => {
	const q = { then: (ok, bad) => Promise.resolve(result).then(ok, bad) };
	for (const m of ["select", "sort", "skip", "limit", "populate", "lean"]) q[m] = jest.fn(() => q);
	return q;
};

beforeEach(() => {
	jest.resetAllMocks();
	feedCache.set.mockReturnValue("etag");
	User.exists.mockResolvedValue({ _id: ann });
	Post.countDocuments.mockResolvedValue(2);
	Post.aggregate.mockImplementation(async (stages) => (stages.at(-1).$count ? [{ n: 1 }] : [
		{ _id: "p1", title: "Friday games", hidden: false, entry: { kind: "comment", id: "c1", authorId: ann, authorName: "Ann", text: "x".repeat(900), at: "2026-12-01", flagged: true } },
	]));
});

it.each(["/comments", `/posts/${ann}`, `/members/${ann}`, `/members/${ann}/activity`, `/members/${ann}/feed`])("%s is for admins only", async (path) => {
	expect((await get(path, token(ann, "user"))).status).toBe(403);
});

it.each(["", "/activity", "/feed"])("refuses a bad member id (%s)", async (path) => {
	expect((await get(`/members/junk${path}`)).status).toBe(400);
});

it("shows a member's account without their password, friends or saved posts", async () => {
	const q = chain({ _id: ann, name: "Ann", friends: ["a", "b"] });
	User.findById.mockReturnValue(q);
	expect((await get(`/members/${ann}`)).body).toEqual({ _id: ann, name: "Ann", friendCount: 2, postCount: 2, tournamentCount: 0 });
	for (const secret of ["password", "googleId", "pushSubscriptions", "savedPosts"]) expect(q.select.mock.calls[0][0]).not.toContain(secret);
	User.findById.mockReturnValue(chain(null));
	expect((await get(`/members/${ann}`)).status).toBe(404);
});

it("lists comments with the post they are on", async () => {
	const { body } = await get("/comments?page=2");
	expect(body).toMatchObject({ total: 1, page: 2, limit: 25, items: [{ kind: "comment", postId: "p1", postTitle: "Friday games", authorName: "Ann", flagged: true }] });
	expect(body.items[0].text).toHaveLength(500);
});

it("searches literally and never passes query operators on", async () => {
	await get("/comments?q[$ne]=x&show[$ne]=1");
	expect(Post.aggregate.mock.calls[0][0][3]).toEqual({ $match: {} });
	Post.aggregate.mockClear();
	await get("/comments?q=a.b&show=reported");
	expect(Post.aggregate.mock.calls[0][0][3].$match).toMatchObject({ "entry.flagged": true, $or: [{ "entry.text": { $regex: "a\\.b" } }, {}, { "entry.kind": "post" }] });
});

it("shows one post with every comment and reply, and not who reported it", async () => {
	const reports = [{ reportedBy: friend, reason: "Spam" }];
	Post.findById.mockReturnValue(chain({ _id: "p1", title: "Friday", content: "who is in?", status: "deleted", comments: [{ _id: "c1", content: "me", isFlagged: true, reports, replies: [{ _id: "r1", content: "see you" }] }] }));
	const res = await get(`/posts/${ann}`);
	expect(res.body).toMatchObject({ title: "Friday", text: "who is in?", status: "deleted", images: [], comments: [{ text: "me", flagged: true, replies: [{ text: "see you", flagged: false }] }] });
	expect(JSON.stringify(res.body)).not.toContain(friend);
	expect((await get("/posts/junk")).status).toBe(400);
	Post.findById.mockReturnValue(chain(null));
	expect((await get(`/posts/${ann}`)).status).toBe(404);
});

it("narrows a member's activity by type and dates, ignoring a type it doesn't know", async () => {
	const wanted = () => Post.aggregate.mock.calls.at(-1)[0].findLast((s) => s.$match).$match;
	await get(`/members/${ann}/activity?kind=match&from=2026-12-01T00:00:00Z&to=2026-12-08T00:00:00Z`);
	expect(wanted()).toEqual({ "entry.authorId": ann, "entry.kind": "match", "entry.at": { $gte: new Date("2026-12-01"), $lt: new Date("2026-12-08") } });
	await get(`/members/${ann}/activity?kind[$ne]=post`);
	expect(wanted()).toEqual({ "entry.authorId": ann });
});

it("shows the feed with the member's own permissions, not the admin's", async () => {
	User.findById.mockReturnValue(chain({ _id: ann, skillLevel: "D Level", friends: [friend] }));
	ActivityFeed.find.mockReturnValue(chain([]));
	const res = await get(`/members/${ann}/feed?tab=latest`);
	expect(res.status).toBe(200);
	expect(User.findById).toHaveBeenLastCalledWith(ann);
	const { $or } = ActivityFeed.find.mock.calls[0][0];
	expect($or).toContainEqual({ authorId: ann });
	expect($or).not.toContainEqual({ authorId: adminId });
	expect($or.find((c) => c.visibility === "FRIENDS_ONLY").authorId.$in).toContain(friend);
});

it("says so when the member is gone", async () => {
	User.exists.mockResolvedValue(null);
	expect((await get(`/members/${ann}/feed`)).status).toBe(404);
});
