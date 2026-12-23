// Friend requests and lists, who shows up in searches, and what the community feed row keeps.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

jest.mock("../models/User");
jest.mock("../models/Post");
jest.mock("../models/ActivityFeed");
jest.mock("../models/Notification");
jest.mock("../utils/kafkaProducer", () => ({ publishEvent: jest.fn().mockResolvedValue() }));
jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false, score: 0 }) }));

const User = require("../models/User");
const Post = require("../models/Post");
const ActivityFeed = require("../models/ActivityFeed");
const Notification = require("../models/Notification");
const feedCache = require("../utils/feedCache");
const { JWT_SECRET } = require("../config/jwtSecret");

const ME = "660000000000000000000001";
const ANNA = "660000000000000000000002";
const BEN = "660000000000000000000003";
const CARA = "660000000000000000000004";
const as = (id) => `Bearer ${jwt.sign({ id, userId: id, role: "user", name: "Someone" }, JWT_SECRET)}`;

const app = express();
app.use(express.json());
app.use((req, res, next) => {
	req.io = { emit: jest.fn(), to: jest.fn().mockReturnThis() };
	next();
});
app.use("/api/friends", require("../routes/friends"));
app.use("/api/matchmaking", require("../routes/matchmaking"));
app.use("/api/feed", require("../routes/feed"));
app.use("/api/forum", require("../routes/forum"));

// A small in-memory users collection: enough of MongoDB for these routes' filters and updates.
let users;
const same = (a, b) => String(a) === String(b);
const has = (value, wanted) => (Array.isArray(value) ? value.some((v) => same(v, wanted)) : same(value, wanted));
const matches = (user, filter) =>
	Object.entries(filter).every(([key, cond]) => {
		if (key === "$or") return cond.some((f) => matches(user, f));
		if (key === "$and") return cond.every((f) => matches(user, f));
		if (cond && typeof cond === "object" && !(cond instanceof mongoose.Types.ObjectId)) {
			if ("$ne" in cond) return !has(user[key], cond.$ne);
			if ("$in" in cond) return cond.$in.some((v) => has(user[key], v));
			if ("$regex" in cond) return new RegExp(cond.$regex, cond.$options).test(user[key]);
		}
		return has(user[key], cond);
	});
const query = (result) => {
	const q = { select: () => q, lean: () => q, limit: (n) => query(result.slice(0, n)), sort: () => q, then: (ok, no) => Promise.resolve(result).then(ok, no) };
	return q;
};
const member = (_id, name, extra = {}) => ({ _id, name, friends: [], friendRequests: [], sentFriendRequests: [], ...extra });

beforeEach(() => {
	jest.clearAllMocks();
	feedCache.clear();
	users = [member(ME, "Me"), member(ANNA, "Anna Lee"), member(BEN, "Ben Park"), member(CARA, "Cara Anders")];
	const find = (id) => users.find((u) => same(u._id, id)) || null;
	User.findById.mockImplementation((id) => query(find(id) && structuredClone(find(id))));
	User.find.mockImplementation((filter) => query(users.filter((u) => matches(u, filter)).map((u) => structuredClone(u))));
	User.exists.mockImplementation(async (filter) => users.some((u) => matches(u, filter)));
	User.updateOne.mockImplementation(async (filter, update) => {
		const user = users.find((u) => matches(u, filter));
		if (!user) return { matchedCount: 0, modifiedCount: 0 };
		for (const [key, id] of Object.entries(update.$pull || {})) user[key] = user[key].filter((v) => !same(v, id));
		for (const [key, id] of Object.entries(update.$addToSet || {})) if (!has(user[key], id)) user[key].push(String(id));
		return { matchedCount: 1, modifiedCount: 1 };
	});
	Notification.mockImplementation((data) => ({ ...data, save: jest.fn().mockResolvedValue(data) }));
});
const user = (id) => users.find((u) => u._id === id);
const names = (list) => list.map((p) => p.name);

describe("friend requests", () => {
	it("two people asking each other at the same moment never leaves both waiting", async () => {
		const ask = (from, to) =>
			request(app).post("/api/friends/request").set("Authorization", as(from)).send({ requesterId: from, recipientId: to });
		await Promise.all([ask(ME, ANNA), ask(ANNA, ME)]);

		const waitingBothWays = user(ME).sentFriendRequests.length > 0 && user(ANNA).sentFriendRequests.length > 0;
		expect(waitingBothWays).toBe(false);
		// Whatever is left is the same on both sides, so asking again works.
		expect(user(ME).sentFriendRequests.length).toBe(user(ANNA).friendRequests.length);
		expect(user(ANNA).sentFriendRequests.length).toBe(user(ME).friendRequests.length);
	});

	it("Players shows Accept for someone who asked you, not Request Sent", async () => {
		user(ME).friendRequests = [ANNA];
		user(ME).sentFriendRequests = [BEN];
		User.aggregate.mockResolvedValueOnce([{ _id: ANNA, name: "Anna Lee" }, { _id: BEN, name: "Ben Park" }]).mockResolvedValue([]);
		const res = await request(app).get("/api/matchmaking/discover?search=a").set("Authorization", as(ME)).expect(200);
		const shown = Object.values(res.body).flat().filter((p) => p?.friendshipStatus);
		expect(shown.find((p) => p._id === ANNA).friendshipStatus).toBe("request_received");
		expect(shown.find((p) => p._id === BEN).friendshipStatus).toBe("pending");
	});

	it("Players with a time filter also finds people who can play any time", async () => {
		User.aggregate.mockResolvedValue([]);
		await request(app).get("/api/matchmaking/discover?time=Evening").set("Authorization", as(ME)).expect(200);
		const { $match } = User.aggregate.mock.calls[0][0][0];
		expect($match).not.toHaveProperty("preferredTimeOfDay");
		expect($match.$or).toEqual([{ preferredTimeOfDay: "Evening" }, { preferredTimeOfDay: "Any" }]);
	});
});

describe("search for someone to write to", () => {
	it("leaves out members who hide from search, except your friends", async () => {
		user(ANNA).hideFromSearch = true;
		user(CARA).hideFromSearch = true;
		user(CARA).friends = [ME];
		const res = await request(app).get("/api/friends/search/an").set("Authorization", as(ME)).expect(200);
		expect(names(res.body)).toEqual(["Cara Anders"]);
	});
});

describe("friends list", () => {
	const list = (path = "") => request(app).get(`/api/friends/${BEN}/list${path}`).set("Authorization", as(ME)).expect(200);
	beforeEach(() => {
		user(BEN).friends = [CARA, ME, ANNA];
		user(ME).friends = [CARA, BEN];
		user(CARA).friends = [ME, BEN];
		user(ANNA).friends = [BEN];
	});

	it("all, mutual and recently added are three different lists", async () => {
		expect(names((await list("?tab=all")).body.friends)).toEqual(["Me", "Anna Lee", "Cara Anders"]);
		expect(names((await list("?tab=mutual")).body.friends)).toEqual(["Cara Anders"]);
		expect(names((await list("?tab=recent")).body.friends)).toEqual(["Anna Lee", "Me", "Cara Anders"]);
	});

	it("search looks at names, as plain text", async () => {
		expect(names((await list("?tab=all&search=anna")).body.friends)).toEqual(["Anna Lee"]);
		expect(names((await list("?tab=all&search=.*")).body.friends)).toEqual([]);
	});

	it("says how you know each person", async () => {
		user(ANNA).sentFriendRequests = [ME];
		const { friends } = (await list()).body;
		const of = (id) => friends.find((p) => p._id === id);
		expect(of(ANNA)).toMatchObject({ friendshipStatus: "request_received", mutualFriendsCount: 1 });
		expect(of(CARA)).toMatchObject({ friendshipStatus: "friends", mutualFriendsCount: 1 });
		user(ANNA).sentFriendRequests = [];
		user(ANNA).friendRequests = [ME];
		expect((await list()).body.friends.find((p) => p._id === ANNA).friendshipStatus).toBe("pending");
		// Nobody needs to see who else is on a friend's list.
		expect(of(ANNA)).not.toHaveProperty("friends");
	});

	it.each(["all", "recent"])("pages through every friend once (%s)", async (tab) => {
		const many = Array.from({ length: 45 }, (_, i) => member(`6600000000000000000001${String(10 + ((i * 7) % 45))}`, `Player ${i}`));
		users.push(...many);
		user(BEN).friends = many.map((u) => u._id);
		const seen = [];
		let cursor = "";
		do {
			const { friends, nextCursor } = (await list(`?tab=${tab}${cursor && `&cursor=${cursor}`}`)).body;
			seen.push(...friends.map((p) => p._id));
			cursor = nextCursor;
		} while (cursor && seen.length < 100);
		expect(seen).toHaveLength(45);
		expect(new Set(seen).size).toBe(45);
		if (tab === "recent") expect(seen).toEqual(many.map((u) => u._id).reverse());
	});
});

describe("community feed", () => {
	const cursorMatch = async (lastDoc) => {
		ActivityFeed.findById.mockImplementation(() => query(lastDoc));
		ActivityFeed.aggregate.mockResolvedValue([]);
		await request(app).get(`/api/feed?tab=foryou&cursor=${lastDoc._id}`).set("Authorization", as(ME)).expect(200);
		const stages = ActivityFeed.aggregate.mock.calls[0][0];
		return JSON.stringify(stages.slice(1).filter((s) => s.$match).map((s) => s.$match));
	};
	const doc = { _id: "670000000000000000000001", createdAt: new Date(), score: 3 };

	it("For You: after an ordinary post, pinned posts don't come back", async () => {
		expect(await cursorMatch({ ...doc, isPinned: false })).toContain('"isPinned":{"$ne":true}');
	});

	it("For You: after the last pinned post, every ordinary post still follows", async () => {
		const match = await cursorMatch({ ...doc, isPinned: true });
		expect(match).toContain('{"isPinned":{"$ne":true}}');
		expect(match).toContain('"isPinned":true');
	});

	it("a new post keeps the author's picture and level that saving it stored", async () => {
		Post.mockImplementation((data) => ({ ...data, _id: doc._id, save: jest.fn().mockResolvedValue(), toObject: () => ({ ...data, _id: doc._id }) }));
		Post.findOne = jest.fn(() => query(null));
		Post.find = jest.fn(() => query([]));
		Post.countDocuments = jest.fn().mockResolvedValue(0);
		ActivityFeed.findOneAndUpdate.mockResolvedValue({ _id: "f1", referenceId: doc._id });
		await request(app).post("/api/forum").set("Authorization", as(ME)).send({ title: "Friday games", content: "Who is in for doubles?" }).expect(201);
		const written = ActivityFeed.findOneAndUpdate.mock.calls.map(([, update]) => update);
		expect(written.length).toBeGreaterThan(0);
		for (const update of written) {
			for (const field of ["authorProfilePic", "authorSkillLevel", "authorBadges", "authorStreak"]) expect(update).not.toHaveProperty(field);
		}
	});

	it("an edit held for review keeps the new text, so admins see what was held", async () => {
		const post = {
			_id: doc._id, authorId: ME, title: "Old title", content: "Old text", status: "active", tags: [], comments: [],
			save: jest.fn(async function () { this.saved = { title: this.title, content: this.content, status: this.status }; }),
		};
		Post.findById.mockResolvedValue(post);
		const res = await request(app).put(`/api/forum/${doc._id}`).set("Authorization", as(ME))
			.send({ title: "BUY CRYPTO NOW", content: "free crypto https://a.co https://b.co https://c.co https://d.co" }).expect(200);
		expect(res.body.quarantined).toBe(true);
		expect(post.saved).toMatchObject({ title: "BUY CRYPTO NOW", status: "quarantined" });
		expect(post.saved.content).toContain("free crypto");
	});
});
