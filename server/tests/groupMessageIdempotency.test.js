const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

jest.mock("../models/GroupChat");
jest.mock("../models/GroupMessage");
jest.mock("../models/User");
jest.mock("../utils/aiModeration", () => ({
	analyzeContent: jest.fn(),
}));
jest.mock("../utils/pushNotifications", () => ({
	sendPushToUser: jest.fn().mockResolvedValue({ success: true }),
}));

const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const { analyzeContent } = require("../utils/aiModeration");
const { sendPushToUser } = require("../utils/pushNotifications");
const groupRoutes = require("../routes/groups");
const errorHandler = require("../middleware/errorHandler");
const { JWT_SECRET } = require("../config/jwtSecret");

const GROUP_ID = "660000000000000000000010";
const USER_A = "660000000000000000000001";
const USER_B = "660000000000000000000002";

const tokenFor = (userId) => `Bearer ${jwt.sign({ id: userId, userId }, JWT_SECRET)}`;
const flushMicrotasks = () => new Promise((r) => setImmediate(r));

function buildApp() {
	const app = express();
	app.use(express.json());
	const emitSpy = jest.fn();
	const toSpy = jest.fn(() => ({ emit: emitSpy }));
	app.set("io", {
		to: toSpy,
		emit: emitSpy,
		in: jest.fn(() => ({ fetchSockets: async () => [] })),
	});
	app.use("/api/groups", groupRoutes);
	app.use(errorHandler);
	return { app, emitSpy, toSpy };
}

const makeGroupDoc = (memberIds = [USER_A, USER_B]) => ({
	_id: new mongoose.Types.ObjectId(GROUP_ID),
	name: "Crew",
	members: memberIds.map((u) => ({ user: new mongoose.Types.ObjectId(u), joinedAt: new Date("2026-12-01T00:00:00Z"), lastReadAt: new Date("2026-12-01T00:00:00Z") })),
});

describe("GroupMessage clientMessageId idempotency (unit)", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		analyzeContent.mockResolvedValue({ isFlagged: false, reason: "", score: 0 });
		GroupChat.findById = jest.fn().mockResolvedValue(makeGroupDoc());
		GroupChat.findOneAndUpdate = jest.fn().mockResolvedValue(makeGroupDoc());
		GroupChat.exists = jest.fn().mockResolvedValue({ _id: GROUP_ID });
	});

	it("defines a partial unique index per sender on GroupMessage schema", () => {
		const ActualGroupMessage = jest.requireActual("../models/GroupMessage");
		expect(ActualGroupMessage.schema.indexes()).toContainEqual([
			{ sender: 1, clientMessageId: 1 },
			expect.objectContaining({
				unique: true,
				partialFilterExpression: { clientMessageId: { $type: "string" } },
			}),
		]);
	});

	it("validates optional clientMessageId (non-empty string, max 64 chars)", async () => {
		const { app } = buildApp();
		for (const bad of ["", "   ", 123, null, {}, "x".repeat(65)]) {
			const res = await request(app)
				.post(`/api/groups/${GROUP_ID}/messages`)
				.set("Authorization", tokenFor(USER_A))
				.send({ content: "Hello", clientMessageId: bad });
			expect(res.statusCode).toBe(400);
		}
	});

	it("returns the already-saved message on sequential repeat with 201 and same shape, without emitting or pushing", async () => {
		const { app, emitSpy } = buildApp();
		const saved = {
			_id: "gm-1",
			group: GROUP_ID,
			sender: { _id: USER_A, name: "Anna", profilePic: "" },
			kind: "text",
			content: "Courts at 7?",
			photoUrl: "",
			clientMessageId: "grp-cm-1",
			timestamp: "2026-12-10T10:00:00.000Z",
		};
		GroupMessage.findOne = jest.fn(() => ({ populate: jest.fn().mockResolvedValue(saved) }));

		const res = await request(app)
			.post(`/api/groups/${GROUP_ID}/messages`)
			.set("Authorization", tokenFor(USER_A))
			.send({ content: "Courts at 7?", clientMessageId: "grp-cm-1" });

		await flushMicrotasks();

		expect(res.statusCode).toBe(201);
		expect(res.body).toEqual(saved);
		expect(analyzeContent).not.toHaveBeenCalled();
		expect(GroupMessage.create).not.toHaveBeenCalled();
		expect(emitSpy).not.toHaveBeenCalled();
		expect(sendPushToUser).not.toHaveBeenCalled();
	});

	it("returns the already-saved message on concurrent E11000 race with 201 and no duplicate emit or push", async () => {
		const { app, emitSpy } = buildApp();
		const saved = {
			_id: "gm-race-1",
			group: GROUP_ID,
			sender: { _id: USER_A, name: "Anna", profilePic: "" },
			kind: "text",
			content: "Courts at 7?",
			photoUrl: "",
			clientMessageId: "grp-race-1",
			timestamp: "2026-12-10T10:00:00.000Z",
		};
		let calls = 0;
		GroupMessage.findOne = jest.fn(() => ({
			populate: jest.fn().mockImplementation(async () => {
				calls += 1;
				return calls === 1 ? null : saved;
			}),
		}));
		GroupMessage.create = jest.fn().mockRejectedValue(Object.assign(new Error("E11000 duplicate key"), { code: 11000 }));

		const res = await request(app)
			.post(`/api/groups/${GROUP_ID}/messages`)
			.set("Authorization", tokenFor(USER_A))
			.send({ content: "Courts at 7?", clientMessageId: "grp-race-1" });

		await flushMicrotasks();

		expect(res.statusCode).toBe(201);
		expect(res.body).toEqual(saved);
		expect(emitSpy).not.toHaveBeenCalled();
		expect(sendPushToUser).not.toHaveBeenCalled();
	});

	it("still refuses a repeat from someone who is no longer a member", async () => {
		const { app, emitSpy } = buildApp();
		GroupChat.findById = jest.fn().mockResolvedValue(makeGroupDoc([USER_B])); // USER_A removed
		GroupMessage.findOne = jest.fn();

		const res = await request(app)
			.post(`/api/groups/${GROUP_ID}/messages`)
			.set("Authorization", tokenFor(USER_A))
			.send({ content: "Courts at 7?", clientMessageId: "grp-cm-1" });

		expect(res.statusCode).toBe(403);
		expect(GroupMessage.findOne).not.toHaveBeenCalled();
		expect(emitSpy).not.toHaveBeenCalled();
	});

	it("old clients that send no clientMessageId still work as before", async () => {
		const { app, emitSpy } = buildApp();
		const created = {
			_id: "gm-old-1",
			group: GROUP_ID,
			sender: { _id: USER_A, name: "Anna", profilePic: "" },
			kind: "text",
			content: "Legacy msg",
			photoUrl: "",
			timestamp: "2026-12-10T10:00:00.000Z",
			isFlagged: false,
			populate: jest.fn().mockResolvedValue(true),
		};
		GroupMessage.findOne = jest.fn();
		GroupMessage.create = jest.fn().mockResolvedValue(created);

		const res = await request(app)
			.post(`/api/groups/${GROUP_ID}/messages`)
			.set("Authorization", tokenFor(USER_A))
			.send({ content: "Legacy msg" });

		expect(res.statusCode).toBe(201);
		expect(res.body).toMatchObject({ _id: "gm-old-1", content: "Legacy msg" });
		expect(res.body.clientMessageId).toBeUndefined();
		expect(GroupMessage.findOne).not.toHaveBeenCalled();
		expect(emitSpy).toHaveBeenCalled();
	});
});
