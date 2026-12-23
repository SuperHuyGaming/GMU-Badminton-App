// Search when the search service can't be reached, against a real (in-memory) MongoDB.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("axios");

const axios = require("axios");
const User = require("../models/User");
const Post = require("../models/Post");
const { JWT_SECRET } = require("../config/jwtSecret");

const app = express();
app.use("/api/search", require("../routes/search"));

let mongo;
let people;
const tokenOf = (user) => jwt.sign({ id: String(user._id) }, JWT_SECRET);
const search = (as, query) => {
	const req = request(app).get("/api/search").query(query);
	return as ? req.set("Authorization", `Bearer ${tokenOf(as)}`) : req;
};
const names = async (as, q) => (await search(as, { q, type: "user" }).expect(200)).body.results.map((r) => r.name);
const titles = async (as, q) => (await search(as, { q, type: "post" }).expect(200)).body.results.map((r) => r.title);

beforeAll(async () => {
	mongo = await MongoMemoryServer.create();
	await mongoose.connect(mongo.getUri(), { runtimeAdapters: { os: require("os") } });
	const add = (name, more) => User.create({ name, email: `${Math.random().toString(36).slice(2)}@gmu.edu`, password: "Password1!", ...more });
	people = {
		me: await add("Mia Lopez"),
		truong: await add("Trương Văn Đạt", { homeUniversity: "Virginia Tech", skillLevel: "B Level" }),
		tran: await add("Dat Tran"),
		hidden: await add("Dat Hidden", { hideFromSearch: true }),
		odd: await add("A.J. (Test)"),
	};
	await User.updateOne({ _id: people.me._id }, { friends: [people.tran._id] });
	const post = (title, author, more) => Post.create({ title, content: "Court talk", authorName: author.name, authorId: String(author._id), targetDate: "2026-12-22", ...more });
	await post("Doubles tonight", people.tran);
	await post("Doubles for friends", people.tran, { visibility: "FRIENDS_ONLY" });
	await post("Doubles diary", people.tran, { visibility: "ONLY_ME" });
	await post("Doubles removed", people.tran, { status: "deleted" });
	await post("Doubles flagged", people.tran, { isFlagged: true });
});
afterAll(async () => {
	await mongoose.disconnect();
	await mongo.stop();
});
beforeEach(() => {
	axios.get.mockRejectedValue(new Error("connect ECONNREFUSED"));
	jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("players", () => {
	it("finds a name typed with or without its accents, in any word order", async () => {
		expect(await names(people.me, "truong")).toEqual(["Trương Văn Đạt"]);
		expect(await names(people.me, "TRƯƠNG")).toEqual(["Trương Văn Đạt"]);
		expect(await names(people.me, "dat truong")).toEqual(["Trương Văn Đạt"]);
	});

	it("puts names that start with the words typed first", async () => {
		expect(await names(people.me, "dat")).toEqual(["Dat Tran", "Trương Văn Đạt"]);
	});

	it("reads symbols as plain text", async () => {
		expect(await names(people.me, "a.j. (")).toEqual(["A.J. (Test)"]);
		expect(await names(people.me, ".*")).toEqual([]);
	});

	it("reads the first six different words of a long search", async () => {
		expect(await names(people.me, "dat tran dat tran a d t n unknown")).toEqual(["Dat Tran"]);
		// The sixth distinct word is read, so this fails if MAX_WORDS drops to 5.
		expect(await names(people.me, "dat tran dat tran a d t unknown")).toEqual([]);
	});

	it("finds the best match for one letter even when hundreds of members match", async () => {
		await User.insertMany(Array.from({ length: 320 }, (_, i) => ({ name: `Sam Zed ${i}`, email: `zed${i}@gmu.edu`, password: "x" })));
		await User.create({ name: "Zoe Last", email: "zoe@gmu.edu", password: "Password1!" });
		expect((await names(people.me, "z"))[0]).toBe("Zoe Last");
		await User.deleteMany({ name: /^(Sam Zed|Zoe)/ });
	});

	it("sends only what a result shows", async () => {
		const { body } = await search(people.me, { q: "truong", type: "user" }).expect(200);
		expect(body.results).toEqual([{
			_id: String(people.truong._id), name: "Trương Văn Đạt", profilePic: "", skillLevel: "B Level", bio: "I'm ready to play!", university: "VT",
		}]);
	});

	it("doesn't list players for someone who isn't signed in", async () => {
		expect(await names(null, "dat")).toEqual([]);
	});

	it("asks for a new sign-in when the session has run out, instead of finding nobody", async () => {
		await request(app).get("/api/search").query({ q: "dat" }).set("Authorization", "Bearer old").expect(401);
	});
});

describe("posts", () => {
	it("finds public posts, and friends' posts for their friends", async () => {
		expect((await titles(people.me, "doubles")).sort()).toEqual(["Doubles for friends", "Doubles tonight"]);
		expect(await titles(people.truong, "doubles")).toEqual(["Doubles tonight"]);
		expect(await titles(null, "doubles")).toEqual(["Doubles tonight"]);
	});
});

it("still uses the search service when it answers", async () => {
	axios.get.mockResolvedValue({ data: { results: [{ _id: "u1", name: "From the service" }] } });
	expect(await names(people.me, "dat")).toEqual(["From the service"]);
});
