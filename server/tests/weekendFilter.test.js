// "This weekend" on the tournaments page: Saturday and Sunday in Fairfax, until Sunday is over.
const request = require("supertest");
const express = require("express");

jest.mock("../utils/redis", () => ({ keys: jest.fn(async () => []), del: jest.fn(), get: jest.fn(async () => null), setex: jest.fn() }));

const Tournament = require("../models/Tournament");
const { NON_DATE_FAKEABLES } = require("./helpers/fakeDateOnly");

const app = express();
app.use("/api/tournaments", require("../routes/tournaments"));

const askedAt = async (now) => {
	let query;
	const chain = new Proxy({}, { get: (_, key) => (key === "then" ? (done) => done([]) : () => chain) });
	const find = jest.spyOn(Tournament, "find").mockImplementation((q) => {
		query ||= q;
		return chain;
	});
	const count = jest.spyOn(Tournament, "countDocuments").mockResolvedValue(0);
	jest.useFakeTimers({ now: new Date(now), doNotFake: NON_DATE_FAKEABLES });
	try {
		await request(app).get("/api/tournaments?weekend=true");
	} finally {
		jest.useRealTimers();
		find.mockRestore();
		count.mockRestore();
	}
	return query.startDate;
};
const shows = (range, day) => {
	const at = new Date(`${day}T00:00:00Z`); // how tournament days are saved
	return at >= range.$gte && (range.$lte ? at <= range.$lte : at < range.$lt);
};

// 2026-12-12 is a Saturday.
it.each([
	["Wednesday noon", "2026-12-09T17:00:00Z"],
	["Friday 9 PM", "2026-12-12T02:00:00Z"],
	["Saturday 4 PM", "2026-12-12T21:00:00Z"],
	["Saturday 11 PM", "2026-12-13T04:00:00Z"],
	["Sunday noon", "2026-12-13T17:00:00Z"],
	["Sunday 11 PM", "2026-12-14T04:00:00Z"],
])("shows the same weekend on %s", async (_, now) => {
	const range = await askedAt(now);
	const days = ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-19", "2026-12-20"];
	expect(days.filter((d) => shows(range, d))).toEqual(["2026-12-12", "2026-12-13"]);
});

it("moves on to the next weekend on Monday", async () => {
	const range = await askedAt("2026-12-14T06:00:00Z"); // Monday 1 AM
	expect(["2026-12-12", "2026-12-13", "2026-12-19", "2026-12-20"].filter((d) => shows(range, d))).toEqual(["2026-12-19", "2026-12-20"]);
});
