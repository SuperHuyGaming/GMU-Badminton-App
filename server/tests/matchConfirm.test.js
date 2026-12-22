// Confirming a match: each player's own rating moves, and a match counts once whatever happens at the
// same moment. Runs on a real database (a replica set, as in production), since mocks can't race.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const User = require("../models/User");
const Match = require("../models/Match");
const ActivityFeed = require("../models/ActivityFeed");
const { calculateMatchGlicko2 } = require("../utils/glicko2");
const { JWT_SECRET } = require("../config/jwtSecret");

const io = { emit: jest.fn(), to: jest.fn().mockReturnThis() };
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
	req.io = io;
	next();
});
app.use("/api/matches", require("../routes/matches"));
app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));

let mongo;
jest.setTimeout(60000);
beforeAll(async () => {
	mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
	await mongoose.connect(mongo.getUri(), { runtimeAdapters: { os: require("os") } });
	await Promise.all([User.init(), Match.init(), ActivityFeed.init()]);
});
afterAll(async () => {
	await mongoose.disconnect();
	await mongo.stop();
});
beforeEach(async () => {
	jest.clearAllMocks();
	await Promise.all([User.deleteMany({}), Match.deleteMany({}), ActivityFeed.deleteMany({})]);
});

const player = (name, doubles = 1200, rd = 100, singles = 1200) =>
	User.create({
		name,
		email: `${name}@gmu.edu`,
		password: "not-used-in-tests",
		glicko: { singles: { rating: singles, rd }, doubles: { rating: doubles, rd } },
	});
const pending = (type, team1, team2, winner = "team1") =>
	Match.create({
		type,
		team1: team1.map((p) => p._id),
		team2: team2.map((p) => p._id),
		team1Score: winner === "team1" ? 21 : 15,
		team2Score: winner === "team1" ? 15 : 21,
		winner,
		submittedBy: team1[0]._id,
	});
const act = (what, match, who) =>
	request(app).put(`/api/matches/${match._id}/${what}`).set("Authorization", `Bearer ${jwt.sign({ id: String(who._id), userId: String(who._id) }, JWT_SECRET)}`);
const again = (who) => User.findById(who._id).lean();

describe("ratings", () => {
	it("moves each doubles player from their own rating: winners up, losers down", async () => {
		const [ann, ben, cat, dan] = await Promise.all([player("ann", 1800), player("ben", 1000), player("cat", 1450), player("dan", 1350)]);
		const match = await pending("doubles", [ann, ben], [cat, dan]);
		const res = await act("confirm", match, cat);
		expect(res.status).toBe(200);

		const change = {};
		for (const [who, before] of [[ann, 1800], [ben, 1000], [cat, 1450], [dan, 1350]]) {
			const now = await again(who);
			change[who.name] = now.doublesElo - before;
			expect(now.glicko.doubles.rating).toBe(now.doublesElo);
			expect(now.singlesElo).toBe(1200);
			// What the match says they gained is what they gained.
			expect(res.body.eloChanges.find((c) => c.userId === String(who._id)).change).toBe(change[who.name]);
		}
		for (const name of ["ann", "ben"]) expect(change[name]).toBeGreaterThan(0);
		for (const name of ["cat", "dan"]) expect(change[name]).toBeLessThan(0);
		for (const gained of Object.values(change)) expect(Math.abs(gained)).toBeLessThan(60);
	});

	it("moves a player we know little about further than a settled partner", async () => {
		const [settled, fresh, cat, dan] = await Promise.all([player("settled", 1200, 50), player("fresh", 1200, 350), player("cat"), player("dan")]);
		await act("confirm", await pending("doubles", [settled, fresh], [cat, dan]), cat);
		const [a, b] = [await again(settled), await again(fresh)];
		expect(a.doublesElo).toBeGreaterThan(1200);
		expect(b.doublesElo).toBeGreaterThan(a.doublesElo);
		expect(a.glicko.doubles.rd).toBeLessThan(b.glicko.doubles.rd);
	});

	it("leaves singles as they were", async () => {
		const [ann, ben] = await Promise.all([player("ann", 1200, 80, 1300), player("ben", 1200, 120, 1500)]);
		await act("confirm", await pending("singles", [ann], [ben]), ben);
		const expected = calculateMatchGlicko2({ rating: 1300, rd: 80, volatility: 0.06 }, { rating: 1500, rd: 120, volatility: 0.06 }, 1, 0);
		expect((await again(ann)).glicko.singles).toMatchObject({ rating: expected.team1.newRating, rd: expected.team1.newRd });
		expect((await again(ben)).glicko.singles).toMatchObject({ rating: expected.team2.newRating, rd: expected.team2.newRd });
	});
});

describe("a match counts once", () => {
	it("when both opponents confirm at the same moment", async () => {
		const [ann, ben, cat, dan] = await Promise.all(["ann", "ben", "cat", "dan"].map((n) => player(n)));
		const match = await pending("doubles", [ann, ben], [cat, dan]);
		const replies = await Promise.all([act("confirm", match, cat), act("confirm", match, dan), act("confirm", match, cat)]);
		expect(replies.map((r) => r.status).sort()).toEqual([200, 400, 400]);

		const saved = await Match.findById(match._id).lean();
		expect(saved.eloChanges).toHaveLength(4);
		const now = await again(ann);
		expect(now.stats).toMatchObject({ totalMatches: 1, winStreak: 1 });
		expect(now.doublesElo - 1200).toBe(saved.eloChanges.find((c) => String(c.userId) === String(ann._id)).change);
		expect(await ActivityFeed.countDocuments()).toBe(1);
		const sent = io.emit.mock.calls.map(([event]) => event).sort();
		expect(sent).toEqual(["badgeUnlocked", "badgeUnlocked", "matchConfirmed"]); // two winners' first win
	});

	it("and a confirm and a dispute at the same moment can't both win", async () => {
		const [ann, ben, cat, dan] = await Promise.all(["ann", "ben", "cat", "dan"].map((n) => player(n)));
		for (let i = 0; i < 5; i += 1) {
			const match = await pending("doubles", [ann, ben], [cat, dan]);
			const before = (await again(ann)).stats.totalMatches;
			const [confirm, dispute] = await Promise.all([act("confirm", match, cat), act("dispute", match, dan)]);
			expect([confirm.status, dispute.status].sort()).toEqual([200, 400]);
			const { status } = await Match.findById(match._id).lean();
			expect(status).toBe(confirm.status === 200 ? "confirmed" : "rejected");
			expect((await again(ann)).stats.totalMatches - before).toBe(confirm.status === 200 ? 1 : 0);
		}
	});

	it("two matches of one player confirmed at the same moment both count", async () => {
		const [ann, ben, cat] = await Promise.all(["ann", "ben", "cat"].map((n) => player(n)));
		const [first, second] = await Promise.all([pending("singles", [ann], [ben]), pending("singles", [ann], [cat])]);
		const replies = await Promise.all([act("confirm", first, ben), act("confirm", second, cat)]);
		expect(replies.map((r) => r.status)).toEqual([200, 200]);
		const now = await again(ann);
		expect(now.stats.totalMatches).toBe(2);
		const gained = (await Match.find().lean()).map((m) => m.eloChanges.find((c) => String(c.userId) === String(ann._id)).change);
		expect(now.singlesElo - 1200).toBe(gained[0] + gained[1]);
	});

	it("changes nothing when saving fails part-way, so it can be confirmed again", async () => {
		const [ann, ben] = await Promise.all(["ann", "ben"].map((n) => player(n)));
		const match = await pending("singles", [ann], [ben]);
		const save = jest.spyOn(Match.prototype, "save").mockRejectedValueOnce(new Error("disk full"));
		expect((await act("confirm", match, ben)).status).toBe(500);
		save.mockRestore();
		expect((await Match.findById(match._id).lean()).status).toBe("pending");
		expect((await again(ann)).singlesElo).toBe(1200);
		expect((await again(ann)).stats.totalMatches).toBe(0);
		expect(io.emit).not.toHaveBeenCalled();

		expect((await act("confirm", match, ben)).status).toBe(200);
		expect((await again(ann)).stats.totalMatches).toBe(1);
	});
});

it("tells winners about a new badge once", async () => {
	const [ann, ben] = await Promise.all(["ann", "ben"].map((n) => player(n)));
	await act("confirm", await pending("singles", [ann], [ben]), ben);
	expect(io.to.mock.calls).toEqual([[String(ann._id)]]);
	expect(io.emit).toHaveBeenCalledWith("badgeUnlocked", expect.objectContaining({ id: "first_win" }));
	expect((await again(ann)).badges).toEqual(["first_win"]);
});

it("only an opponent may confirm or dispute", async () => {
	const [ann, ben] = await Promise.all(["ann", "ben"].map((n) => player(n)));
	const match = await pending("singles", [ann], [ben]);
	expect((await act("confirm", match, ann)).status).toBe(403);
	expect((await act("dispute", match, ann)).status).toBe(403);
	expect((await Match.findById(match._id).lean()).status).toBe("pending");
});
