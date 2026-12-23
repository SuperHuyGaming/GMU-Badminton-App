// "Who's playing today": members say they're going or here; Home lists them, friends first.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/PlayDay");
jest.mock("../models/User");
jest.mock("../models/Notification");
jest.mock("../utils/pushNotifications", () => ({ sendPushToUser: jest.fn().mockResolvedValue({ success: true }) }));

const PlayDay = require("../models/PlayDay");
const User = require("../models/User");
const Notification = require("../models/Notification");
const todayRoutes = require("../routes/today");
const { JWT_SECRET } = require("../config/jwtSecret");

const ME = "660000000000000000000001";
const FRIEND = "660000000000000000000002";
const STRANGER = "660000000000000000000003";
const token = (id) => `Bearer ${jwt.sign({ userId: id }, JWT_SECRET)}`;

const users = {
	[ME]: { _id: ME, name: "Huy Truong", profilePic: "", skillLevel: "C Level", friends: [FRIEND] },
	[FRIEND]: { _id: FRIEND, name: "Anna Lee", profilePic: "a.jpg", skillLevel: "B Level", friends: [ME] },
	[STRANGER]: { _id: STRANGER, name: "Sam Park", profilePic: "", skillLevel: "D Level", friends: [] },
};

let rows;
let notifications;
const mockIo = { to: jest.fn().mockReturnThis(), emit: jest.fn() };

const app = express();
app.use(express.json());
app.set("io", mockIo);
app.use("/api/today", todayRoutes);

// A small in-memory stand-in for the PlayDay collection.
const matches = (row, filter) => Object.entries(filter).every(([k, v]) => String(row[k]) === String(v));
beforeEach(() => {
	jest.clearAllMocks();
	rows = [];
	notifications = [];
	let nextId = 1;
	PlayDay.find.mockImplementation(async (filter) => rows.filter((r) => matches(r, filter)).map((r) => ({ ...r })));
	PlayDay.findOne.mockImplementation(async (filter) => {
		const row = rows.find((r) => matches(r, filter));
		return row ? { ...row } : null;
	});
	PlayDay.create.mockImplementation(async (doc) => {
		if (rows.some((r) => r.user === doc.user && r.day === doc.day)) {
			throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
		}
		const row = { _id: `pd${nextId++}`, ...doc };
		rows.push(row);
		return { ...row };
	});
	PlayDay.updateOne.mockImplementation(async (filter, update, options = {}) => {
		let row = rows.find((r) => matches(r, filter));
		let created = false;
		if (!row && options.upsert) {
			row = { _id: `pd${nextId++}`, ...filter };
			rows.push(row);
			created = true;
		}
		if (row) {
			Object.assign(row, update.$set || {});
			for (const k of Object.keys(update.$unset || {})) delete row[k];
		}
		return { matchedCount: row && !created ? 1 : 0, upsertedCount: created ? 1 : 0 };
	});
	PlayDay.deleteOne.mockImplementation(async (filter) => {
		const before = rows.length;
		rows = rows.filter((r) => !matches(r, filter));
		return { deletedCount: before - rows.length };
	});
	User.findById.mockImplementation(async (id) => (users[id] ? { ...users[id] } : null));
	User.find.mockImplementation(async (filter) => filter._id.$in.map((id) => users[id]).filter(Boolean).map((u) => ({ ...u })));
	Notification.insertMany.mockImplementation(async (docs) => {
		notifications.push(...docs);
		return docs;
	});
});

const today = (id = ME) => request(app).get("/api/today").set("Authorization", token(id));
const setMe = (id, body) => request(app).put("/api/today/me").set("Authorization", token(id)).send(body);

describe("who's playing today", () => {
	it("shows a member who says they're going, with their rough time", async () => {
		await setMe(ME, { status: "going", eta: "~7 PM" }).expect(200);

		const res = await today().expect(200);
		expect(res.body.counts).toEqual({ going: 1, here: 0 });
		expect(res.body.going).toEqual([
			expect.objectContaining({ user: expect.objectContaining({ _id: ME, name: "Huy Truong" }), eta: "~7 PM", me: true }),
		]);
		expect(res.body.me).toEqual({ status: "going", eta: "~7 PM" });
	});

	it("needs a signed-in member", async () => {
		await request(app).get("/api/today").expect(401);
		await request(app).put("/api/today/me").send({ status: "going" }).expect(401);
	});

	it("rejects anything but going or here", async () => {
		await setMe(ME, { status: "maybe" }).expect(400);
		expect(rows).toHaveLength(0);
	});

	it("lists you first, then friends, then everyone else", async () => {
		await setMe(STRANGER, { status: "going" });
		await setMe(FRIEND, { status: "going" });
		await setMe(ME, { status: "going" });

		const res = await today().expect(200);
		expect(res.body.going.map((p) => p.user.name)).toEqual(["Huy Truong", "Anna Lee", "Sam Park"]);
		expect(res.body.going.map((p) => p.friend)).toEqual([false, true, false]);
	});

	it("shows Here now in its own list, and drops people 3 hours later (they've likely gone home)", async () => {
		await setMe(ME, { status: "here" });
		let res = await today().expect(200);
		expect(res.body.counts).toEqual({ going: 0, here: 1 });

		rows[0].hereAt = new Date(Date.now() - 3 * 60 * 60 * 1000 - 1000);
		res = await today().expect(200);
		expect(res.body.counts).toEqual({ going: 0, here: 0 });
		expect(res.body.me).toBeNull();
	});

	it("keeps one plan per member per day and lets them change it", async () => {
		await setMe(ME, { status: "going", eta: "~7 PM" });
		await setMe(ME, { status: "here" });
		expect(rows).toHaveLength(1);
		const res = await today().expect(200);
		expect(res.body.me).toEqual({ status: "here", eta: "" });
	});

	it("does not show yesterday's plans", async () => {
		rows.push({ _id: "old", user: FRIEND, day: "2000-01-01", status: "going", eta: "" });
		const res = await today().expect(200);
		expect(res.body.counts).toEqual({ going: 0, here: 0 });
	});

	it("lets a member cancel", async () => {
		await setMe(ME, { status: "going" });
		await request(app).delete("/api/today/me").set("Authorization", token(ME)).expect(200);
		const res = await today().expect(200);
		expect(res.body.me).toBeNull();
		expect(res.body.counts.going).toBe(0);
	});

	it("leaves out members who chose to hide from search, except to themselves", async () => {
		users[STRANGER].hideFromSearch = true;
		try {
			await setMe(STRANGER, { status: "going" });
			expect((await today(ME).expect(200)).body.counts.going).toBe(0);
			expect((await today(STRANGER).expect(200)).body.going.map((p) => p.user.name)).toEqual(["Sam Park"]);
		} finally {
			delete users[STRANGER].hideFromSearch;
		}
	});

	it("skips people whose account was deleted", async () => {
		rows.push({ _id: "gone", user: "660000000000000000000009", day: require("../routes/today").fairfaxDay(), status: "going" });
		const res = await today().expect(200);
		expect(res.body.going).toEqual([]);
	});

	it("keeps a cancelled plan off the lists", async () => {
		await setMe(ME, { status: "going" });
		await request(app).delete("/api/today/me").set("Authorization", token(ME)).expect(200);
		const res = await today(FRIEND).expect(200);
		expect(res.body.counts).toEqual({ going: 0, here: 0 });
	});
});

describe("friend alert", () => {
	it("tells each friend once when a member first says they're going today", async () => {
		await setMe(ME, { status: "going", eta: "~7 PM" }).expect(200);
		expect(notifications).toEqual([
			expect.objectContaining({ targetUserId: FRIEND, actorId: ME, type: "FRIEND_PLAYING_TODAY", link: "/" }),
		]);
		expect(notifications[0].message).toMatch(/Huy Truong is going to the gym today/);
		expect(mockIo.to).toHaveBeenCalledWith(FRIEND);
		expect(require("../utils/pushNotifications").sendPushToUser).toHaveBeenCalledWith(FRIEND, expect.objectContaining({ url: "/" }));
	});

	it("sends nothing more when they change or cancel and come back the same day", async () => {
		await setMe(ME, { status: "going" });
		await setMe(ME, { status: "here" });
		await request(app).delete("/api/today/me").set("Authorization", token(ME));
		await setMe(ME, { status: "going" });
		expect(notifications).toHaveLength(1);
	});

	it("tells nobody when the member hides from search, since friends couldn't find them on the list", async () => {
		users[ME].hideFromSearch = true;
		try {
			await setMe(ME, { status: "going" }).expect(200);
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(notifications).toHaveLength(0);
		} finally {
			delete users[ME].hideFromSearch;
		}
	});

	it("says 'is at the gym' for Here now, and sends nothing to non-friends", async () => {
		await setMe(STRANGER, { status: "here" });
		expect(notifications).toHaveLength(0);
		await setMe(FRIEND, { status: "here" });
		expect(notifications).toEqual([expect.objectContaining({ targetUserId: ME, actorId: FRIEND })]);
		expect(notifications[0].message).toMatch(/Anna Lee is at the gym now/);
	});
});

describe("crowd level", () => {
	const setCrowd = (id, level) => request(app).put("/api/today/crowd").set("Authorization", token(id)).send({ level });

	it("lets someone who is here say how busy it is, and shows it with its age", async () => {
		await setMe(FRIEND, { status: "here" });
		await setCrowd(FRIEND, "packed").expect(200);
		const res = await today().expect(200);
		expect(res.body.crowd).toEqual({ level: "packed", minutesAgo: 0 });
	});

	it("drops a report once its reporter is no longer at the gym", async () => {
		await setMe(FRIEND, { status: "here" });
		await setCrowd(FRIEND, "packed");
		await setMe(FRIEND, { status: "going" });
		expect((await today().expect(200)).body.crowd).toBeNull();

		await setMe(ME, { status: "here" });
		await setCrowd(ME, "quiet");
		rows.find((r) => r.user === ME).hereAt = new Date(Date.now() - 3 * 60 * 60 * 1000 - 1000); // Here now ran out
		expect((await today().expect(200)).body.crowd).toBeNull();
	});

	it("refuses members who aren't here, and unknown levels", async () => {
		await setCrowd(ME, "quiet").expect(403);
		await setMe(ME, { status: "going" });
		await setCrowd(ME, "quiet").expect(403);
		await setMe(ME, { status: "here" });
		await setCrowd(ME, "chaos").expect(400);
	});

	it("shows the newest report and drops reports older than 45 minutes", async () => {
		await setMe(ME, { status: "here" });
		await setMe(FRIEND, { status: "here" });
		await setCrowd(ME, "quiet");
		await setCrowd(FRIEND, "normal");
		rows.find((r) => r.user === ME).crowdAt = new Date(Date.now() - 10 * 60 * 1000);
		let res = await today().expect(200);
		expect(res.body.crowd.level).toBe("normal");

		for (const r of rows) r.crowdAt = new Date(Date.now() - 46 * 60 * 1000);
		res = await today().expect(200);
		expect(res.body.crowd).toBeNull();
	});
});

