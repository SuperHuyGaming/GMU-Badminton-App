// RSVPs and court check-ins when several people (or one person's double tap) act at the same moment.
const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("../utils/redis", () => ({ keys: jest.fn(async () => []), del: jest.fn(), get: jest.fn(async () => null), setex: jest.fn(), invalidateCacheTag: jest.fn(), tagCacheKey: jest.fn() }));

const User = require("../models/User");
const Court = require("../models/Court");
const Tournament = require("../models/Tournament");
const { JWT_SECRET } = require("../config/jwtSecret");

const app = express();
app.use(express.json());
app.use("/api/courts", require("../routes/courts"));
app.use("/api/tournaments", require("../routes/tournaments"));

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
const post = (url, person) => request(app).post(url).set("Authorization", `Bearer ${jwt.sign({ userId: person._id, id: person._id }, JWT_SECRET)}`);
const checkIn = (n, person) => post(`/api/courts/${n}/check-in`, person).send({ isTestCheckIn: true });
const occupancy = async (n) => (await Court.findOne({ courtNumber: n }).lean()).recreationalOccupancy;
const here = (person, minutes = 30) => ({ userId: person._id, userName: person.name, checkInTime: new Date(), expiresAt: new Date(Date.now() + minutes * 60000) });

beforeEach(async () => {
	await mongoose.connection.db.dropDatabase();
	people = await User.create(["Huy", "Anna", "Ben", "Kim", "Leo", "Mai"].map((name) => ({ name, email: `${name.toLowerCase()}@gmu.edu`, password: "Password1!" })));
	for (let n = 1; n <= 6; n += 1) await Court.create({ courtNumber: n });
});

describe("tournament RSVPs", () => {
	const create = (extra) => Tournament.create({ tournamentName: "Fall Open", location: "RAC", date: new Date(Date.now() + 7 * 864e5), ...extra });
	const ids = (list) => list.map((x) => String(x._id ?? x)).sort();

	it("takes everyone out when they all cancel at once, and the count follows", async () => {
		const t = await create({ attendees: people.map((p) => p._id), rsvpCount: people.length });
		const replies = await Promise.all(people.slice(1).map((p) => post(`/api/tournaments/${t._id}/rsvp`, p)));
		expect(replies.map((r) => [r.status, r.body.isRsvped])).toEqual(people.slice(1).map(() => [200, false]));
		const now = await Tournament.findById(t._id).lean();
		expect(ids(now.attendees)).toEqual(ids([people[0]]));
		expect(now.rsvpCount).toBe(1);
	});

	it("counts a double tap on cancel once", async () => {
		const t = await create({ attendees: people.slice(0, 3).map((p) => p._id), rsvpCount: 3 });
		const read = Tournament.findById.bind(Tournament);
		// Both taps have read the event before either one writes.
		let waiting = [];
		const spy = jest.spyOn(Tournament, "findById").mockImplementation(async (...args) => {
			const doc = await read(...args);
			if (waiting) {
				await new Promise((go) => {
					waiting.push(go);
					if (waiting.length === 2) {
						waiting.forEach((f) => f());
						waiting = null;
					}
				});
			}
			return doc;
		});
		const replies = await Promise.all([1, 2].map(() => post(`/api/tournaments/${t._id}/rsvp`, people[0])));
		spy.mockRestore();
		expect(replies.map((r) => [r.status, r.body.isRsvped, r.body.rsvpCount])).toEqual([[200, false, 2], [200, false, 2]]);
		expect((await Tournament.findById(t._id).lean()).rsvpCount).toBe(2);
	});

	it("never adds someone twice when a waitlisted person already has a spot", async () => {
		const [huy, anna, ben] = people;
		const t = await create({ maxCapacity: 3, attendees: [huy._id, anna._id], rsvpCount: 2, waitlist: [{ userId: anna._id, registeredAt: new Date(1) }, { userId: ben._id, registeredAt: new Date(2) }] });
		expect((await post(`/api/tournaments/${t._id}/cancel-rsvp`, huy)).status).toBe(200);
		const now = await Tournament.findById(t._id).lean();
		expect(ids(now.attendees)).toEqual(ids([anna, ben]));
		expect(now.rsvpCount).toBe(2);
		expect(now.waitlist).toEqual([]);
	});
});

describe("court check-ins", () => {
	it("lists a person once after a double tap", async () => {
		const replies = await Promise.all([1, 2, 3, 4].map(() => checkIn(1, people[0])));
		expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200]);
		const { checkedInUsers, isCheckedIn } = await occupancy(1);
		expect(checkedInUsers.map((u) => String(u.userId))).toEqual([String(people[0]._id)]);
		expect(isCheckedIn).toBe(true);
	});

	it("checks everyone out when they all leave at once", async () => {
		await Court.updateOne({ courtNumber: 1 }, { $set: { "recreationalOccupancy.checkedInUsers": people.map((p) => here(p)), "recreationalOccupancy.isCheckedIn": true } });
		const replies = await Promise.all(people.map((p) => post("/api/courts/1/check-out", p)));
		expect(replies.map((r) => r.status)).toEqual(people.map(() => 200));
		expect(await occupancy(1)).toMatchObject({ checkedInUsers: [], isCheckedIn: false });
	});

	it("doesn't lose a new check-in while old ones are being cleared", async () => {
		const [old, fresh] = people;
		await Court.updateOne({ courtNumber: 1 }, { $set: { "recreationalOccupancy.checkedInUsers": [here(old, -5)], "recreationalOccupancy.isCheckedIn": true } });
		// Someone checks in right after the list was read.
		const find = Court.find.bind(Court);
		const spy = jest.spyOn(Court, "find").mockImplementationOnce((...args) => ({
			sort: async (...by) => {
				const courts = await find(...args).sort(...by);
				await Court.updateOne({ courtNumber: 1 }, { $push: { "recreationalOccupancy.checkedInUsers": here(fresh) } });
				return courts;
			},
		}));
		const res = await request(app).get("/api/courts/recreational-occupancy");
		spy.mockRestore();
		expect(res.status).toBe(200);
		const { checkedInUsers, isCheckedIn } = await occupancy(1);
		expect(checkedInUsers.map((u) => u.userName)).toEqual([fresh.name]);
		expect(isCheckedIn).toBe(true);
	});

	it("marks a court empty once its last check-in has run out", async () => {
		await Court.updateOne({ courtNumber: 1 }, { $set: { "recreationalOccupancy.checkedInUsers": [here(people[0], -5)], "recreationalOccupancy.isCheckedIn": true } });
		const res = await request(app).get("/api/courts/recreational-occupancy");
		expect(res.body.courts[0].recreationalOccupancy).toMatchObject({ isCheckedIn: false, checkedInUsers: [] });
		expect(await occupancy(1)).toMatchObject({ isCheckedIn: false, checkedInUsers: [] });
	});
});
