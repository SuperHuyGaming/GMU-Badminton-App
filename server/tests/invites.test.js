// Invite links: a member shares a link; whoever signs up through it becomes their friend.
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("express-rate-limit", () => () => (_req, _res, next) => next());
jest.mock("../services/authTokens", () => ({ issueToken: jest.fn(), countRecentTokens: jest.fn(), consumeToken: jest.fn() }));

const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const Notification = require("../models/Notification");
const inviteRoutes = require("../routes/invites");
const authRoutes = require("../routes/auth");
const { JWT_SECRET } = require("../config/jwtSecret");
const { consumeToken } = require("../services/authTokens");

const INVITER = "660000000000000000000001";
const token = (id) => `Bearer ${jwt.sign({ userId: id }, JWT_SECRET)}`;

const app = express();
app.use(express.json());
app.use("/api/invites", inviteRoutes);
app.use("/api/auth", authRoutes);

// A tiny in-memory users collection behind the model's database calls.
let docs;
const find = (filter) =>
	docs.find((d) =>
		Object.entries(filter).every(([k, v]) => {
			if (v && typeof v === "object" && "$exists" in v) return (d[k] !== undefined) === v.$exists;
			return String(d[k]) === String(v);
		})
	);
// A copy, like a fetched document; save() writes changes back.
const projected = (doc) => (doc ? { ...doc, save: async function save() { const { save: _s, ...rest } = this; Object.assign(doc, rest); return this; } } : null);

beforeEach(() => {
	jest.restoreAllMocks();
	docs = [{ _id: INVITER, name: "Huy Ngoc Truong", firstName: "Huy", email: "huy@gmu.edu", profilePic: "huy.jpg", friends: [] }];
	jest.spyOn(User, "findById").mockImplementation(async (id) => projected(find({ _id: id })));
	jest.spyOn(User, "find").mockResolvedValue([]);
	jest.spyOn(User, "findOne").mockImplementation(async (filter) => projected(find(filter)));
	jest.spyOn(User, "updateOne").mockImplementation(async (filter, update) => {
		const d = find(filter);
		if (!d) return { matchedCount: 0, modifiedCount: 0 };
		Object.assign(d, update.$set || {});
		for (const [k, v] of Object.entries(update.$addToSet || {})) {
			d[k] = d[k] || [];
			if (!d[k].map(String).includes(String(v))) d[k].push(v);
		}
		for (const [k, v] of Object.entries(update.$pull || {})) d[k] = (d[k] || []).filter((x) => String(x) !== String(v));
		return { matchedCount: 1, modifiedCount: 1 };
	});
	jest.spyOn(User, "findOneAndUpdate").mockImplementation(async (filter, update) => {
		const d = find(filter);
		if (!d) return null;
		const before = { ...d };
		for (const k of Object.keys(update.$unset || {})) delete d[k];
		return before;
	});
	jest.spyOn(User.prototype, "save").mockImplementation(function save() {
		docs.push({ _id: this._id, name: this.name, email: this.email, friends: [], ...(this.invitedBy ? { invitedBy: this.invitedBy } : {}) });
		return Promise.resolve(this);
	});
	jest.spyOn(RefreshToken, "createToken").mockResolvedValue("refresh-token");
	jest.spyOn(Notification, "create").mockResolvedValue({});
});

const myInvite = () => request(app).get("/api/invites/mine").set("Authorization", token(INVITER));

describe("invite links", () => {
	it("gives a member one lasting invite code", async () => {
		const first = await myInvite().expect(200);
		expect(first.body.code).toMatch(/^[A-Za-z0-9]{8}$/);
		const again = await myInvite().expect(200);
		expect(again.body.code).toBe(first.body.code);
	});

	it("needs a signed-in member to get a code", async () => {
		await request(app).get("/api/invites/mine").expect(401);
	});

	it("shows only the inviter's first name and photo to anyone with the link", async () => {
		const { code } = (await myInvite()).body;
		const res = await request(app).get(`/api/invites/${code}`).expect(200);
		expect(res.body).toEqual({ firstName: "Huy", profilePic: "huy.jpg" });
	});

	it("says not found for an unknown or malformed code", async () => {
		await request(app).get("/api/invites/ZZZZZZZZ").expect(404);
		await request(app).get("/api/invites/bad%20code!").expect(404);
	});

	it("makes an email sign-up and the inviter friends once the email is confirmed, only once", async () => {
		const { code } = (await myInvite()).body;
		await request(app)
			.post("/api/auth/register")
			.send({ firstName: "Anna", lastName: "Lee", email: "anna@gmu.edu", password: "Str0ng!Pass", inviteCode: code })
			.expect(201);

		const anna = docs.find((d) => d.email === "anna@gmu.edu");
		const huy = docs.find((d) => d._id === INVITER);
		expect(anna.friends).toEqual([]); // not yet: the email isn't confirmed
		expect(String(anna.invitedBy)).toBe(INVITER);

		consumeToken.mockResolvedValue(anna._id);
		await request(app).post("/api/auth/verify-email").send({ token: "t" }).expect(200);
		expect(anna.friends.map(String)).toEqual([INVITER]);
		expect(huy.friends.map(String)).toEqual([String(anna._id)]);
		expect(Notification.create).toHaveBeenCalledTimes(1);

		await request(app).post("/api/auth/verify-email").send({ token: "t" }).expect(200);
		expect(Notification.create).toHaveBeenCalledTimes(1);
	});

	it("gives a new link on request, and the old one stops working", async () => {
		const { code: oldCode } = (await myInvite()).body;
		const res = await request(app).post("/api/invites/mine/reset").set("Authorization", token(INVITER)).expect(200);
		expect(res.body.code).toMatch(/^[A-Za-z0-9]{8}$/);
		expect(res.body.code).not.toBe(oldCode);
		await request(app).get(`/api/invites/${oldCode}`).expect(404);
		await request(app).get(`/api/invites/${res.body.code}`).expect(200);
	});

	it("still signs up normally with a bad invite code", async () => {
		await request(app)
			.post("/api/auth/register")
			.send({ firstName: "Sam", lastName: "Park", email: "sam@gmu.edu", password: "Str0ng!Pass", inviteCode: "ZZZZZZZZ" })
			.expect(201);
		expect(docs.find((d) => d._id === INVITER).friends).toEqual([]);
	});
});

describe("invite code privacy", () => {
	it("is hidden from ordinary user queries, so other members can't read it", () => {
		expect(User.schema.path("inviteCode").options.select).toBe(false);
	});
});
