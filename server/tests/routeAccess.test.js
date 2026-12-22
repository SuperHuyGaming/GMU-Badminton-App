// Routes that change things for everyone must not be open to strangers or to any signed-in member.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/jwtSecret");
const TournamentMatch = require("../models/TournamentMatch");

const app = express();
app.use(express.json());
app.use("/api/tournaments", require("../routes/tournaments"));

const ID = "690000000000000000000001";
const token = (role) => `Bearer ${jwt.sign({ id: ID, userId: ID, role }, JWT_SECRET)}`;

describe.each(["advance", "lock", "unlock"])("tournament match %s", (action) => {
	const url = `/api/tournaments/${ID}/matches/${ID}/${action}`;
	let findMatch;
	beforeEach(() => {
		findMatch = jest.spyOn(TournamentMatch, "findById").mockResolvedValue(null);
	});
	afterEach(() => jest.restoreAllMocks());

	it("refuses someone who isn't signed in", async () => {
		expect((await request(app).post(url).send({ winner: "team1" })).status).toBe(401);
		expect(findMatch).not.toHaveBeenCalled();
	});

	it("refuses an ordinary member", async () => {
		const res = await request(app).post(url).set("Authorization", token("user")).send({ winner: "team1" });
		expect(res.status).toBe(403);
		expect(findMatch).not.toHaveBeenCalled();
	});
});
