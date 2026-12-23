const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

jest.mock("../models/Message");
jest.mock("../models/User");
jest.mock("../utils/aiModeration", () => ({
	analyzeContent: jest.fn(),
}));
jest.mock("web-push", () => ({
	sendNotification: jest.fn(),
}));

const Message = require("../models/Message");
const User = require("../models/User");
const { analyzeContent } = require("../utils/aiModeration");
const webpush = require("web-push");
const { encrypt } = require("../utils/encryption");
const { JWT_SECRET } = require("../config/jwtSecret");
const messageRoutes = require("../routes/messages");
const errorHandler = require("../middleware/errorHandler");

const USER_A = "660000000000000000000001";
const USER_B = "660000000000000000000002";
const USER_C = "660000000000000000000003";
const ADMIN_ID = "660000000000000000000099";

const tokenFor = (userId, role = "user") =>
	`Bearer ${jwt.sign({ id: userId, userId, role }, JWT_SECRET)}`;

const makeDeferred = () => {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const flushMicrotasks = () => new Promise((r) => setImmediate(r));

function buildApp() {
	const app = express();
	app.use(express.json());
	const emitSpy = jest.fn();
	const toSpy = jest.fn(() => ({ emit: emitSpy }));
	app.set("io", { to: toSpy, emit: emitSpy });
	app.use("/api/messages", messageRoutes);
	app.use(errorHandler);
	return { app, emitSpy, toSpy };
}

describe("Message routes optimization & semantics", () => {
	let consoleErrorSpy;

	beforeEach(() => {
		jest.clearAllMocks();
		consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
		analyzeContent.mockResolvedValue({ isFlagged: false, reason: "", score: 0 });
	});

	afterEach(() => {
		consoleErrorSpy.mockRestore();
	});

	describe("GET /api/messages/recent/:userId", () => {
		it("aggregates per partner with ObjectId cast, decrypts content, preserves shape and unavailable fallback", async () => {
			const { app } = buildApp();
			const encryptedHi = encrypt("Secret rally at 6");
			const t1 = new Date("2026-12-06T10:00:00Z");
			const t2 = new Date("2026-12-07T12:00:00Z");

			Message.aggregate = jest.fn().mockResolvedValue([
				{
					_id: new mongoose.Types.ObjectId(USER_C),
					lastMessage: {
						_id: "m-deleted-user",
						sender: new mongoose.Types.ObjectId(USER_C),
						receiver: new mongoose.Types.ObjectId(USER_A),
						content: "See you around",
						read: false,
						timestamp: t1,
						isDeletedByAdmin: false,
					},
					unreadCount: 2,
				},
				{
					_id: new mongoose.Types.ObjectId(USER_B),
					lastMessage: {
						_id: "m-latest",
						sender: new mongoose.Types.ObjectId(USER_A),
						receiver: new mongoose.Types.ObjectId(USER_B),
						content: encryptedHi,
						read: true,
						timestamp: t2,
						isDeletedByAdmin: true,
					},
					unreadCount: 0,
				},
			]);

			const selectSpy = jest.fn(() => ({
				lean: () => Promise.resolve([
					{ _id: new mongoose.Types.ObjectId(USER_B), name: "Bob Chen", profilePic: "bob.jpg", lastActive: t2 },
				]),
			}));
			User.find = jest.fn(() => ({ select: selectSpy }));

			const res = await request(app)
				.get(`/api/messages/recent/${USER_A}`)
				.set("Authorization", tokenFor(USER_A));

			expect(res.statusCode).toBe(200);

			// Verify aggregation pipeline uses ObjectId cast and required stages
			expect(Message.aggregate).toHaveBeenCalledTimes(1);
			const pipeline = Message.aggregate.mock.calls[0][0];
			expect(pipeline[0].$match.$or[0].sender).toBeInstanceOf(mongoose.Types.ObjectId);
			expect(String(pipeline[0].$match.$or[0].sender)).toBe(USER_A);
			expect(pipeline[0].$match.$or[1].receiver).toBeInstanceOf(mongoose.Types.ObjectId);
			expect(pipeline[1]).toEqual({ $sort: { timestamp: -1 } });
			expect(pipeline[2].$group.lastMessage).toEqual({ $first: "$$ROOT" });
			expect(pipeline[2].$group.unreadCount.$sum).toBeDefined();
			expect(pipeline[3]).toEqual({ $sort: { "lastMessage.timestamp": -1 } });

			// Verify User.find lookup only selects needed fields
			expect(selectSpy).toHaveBeenCalledWith("_id name profilePic lastActive");

			// Ordered newest-first even if aggregate mock returned unsorted rows
			expect(res.body).toHaveLength(2);
			expect(res.body[0]).toMatchObject({
				friend: { _id: USER_B, name: "Bob Chen", profilePic: "bob.jpg" },
				unreadCount: 0,
				lastMessage: {
					_id: "m-latest",
					content: "Message removed by an admin",
					isDeletedByAdmin: true,
					sender: { _id: USER_A },
					receiver: { _id: USER_B, name: "Bob Chen", profilePic: "bob.jpg" },
				},
			});
			expect(res.body[1]).toMatchObject({
				friend: { _id: USER_C, name: "Unavailable user", profilePic: "", unavailable: true },
				unreadCount: 2,
				lastMessage: {
					_id: "m-deleted-user",
					content: "See you around",
					sender: { _id: USER_C, name: "Unavailable user", profilePic: "", unavailable: true },
					receiver: { _id: USER_A },
				},
			});
		});

		it("returns empty array without querying User.find when there are no messages", async () => {
			const { app } = buildApp();
			Message.aggregate = jest.fn().mockResolvedValue([]);
			User.find = jest.fn();

			const res = await request(app)
				.get(`/api/messages/recent/${USER_A}`)
				.set("Authorization", tokenFor(USER_A));

			expect(res.statusCode).toBe(200);
			expect(res.body).toEqual([]);
			expect(User.find).not.toHaveBeenCalled();
		});

		it("enforces validation and permission checks (blocks other users and admins)", async () => {
			const { app } = buildApp();
			Message.aggregate = jest.fn().mockResolvedValue([]);

			const badId = await request(app)
				.get("/api/messages/recent/not-an-id")
				.set("Authorization", tokenFor(USER_A));
			expect(badId.statusCode).toBe(400);

			const forbidden = await request(app)
				.get(`/api/messages/recent/${USER_B}`)
				.set("Authorization", tokenFor(USER_A));
			expect(forbidden.statusCode).toBe(403);

			const adminRes = await request(app)
				.get(`/api/messages/recent/${USER_B}`)
				.set("Authorization", tokenFor(ADMIN_ID, "admin"));
			expect(adminRes.statusCode).toBe(403);
		});
	});

	describe("GET /api/messages/:userId/:friendId", () => {
		const stubThreadQuery = (docs) => {
			const lean = jest.fn().mockResolvedValue(docs);
			const limit = jest.fn(() => ({ lean }));
			const skip = jest.fn(() => ({ limit }));
			const sort = jest.fn(() => ({ skip }));
			const select = jest.fn(() => ({ sort }));
			Message.find = jest.fn(() => ({ select }));
			return { select, sort, skip, limit, lean };
		};

		it("uses select + lean, reverses chronologically, saves mark-as-read and emits messagesRead before responding", async () => {
			const { app, toSpy, emitSpy } = buildApp();
			const docs = [
				{ _id: "m2", sender: USER_B, receiver: USER_A, content: "Second", read: false, timestamp: "2026-12-07T10:01:00.000Z" },
				{ _id: "m1", sender: USER_A, receiver: USER_B, content: "First", read: true, timestamp: "2026-12-07T10:00:00.000Z" },
			];
			const chain = stubThreadQuery(docs);
			Message.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 1 });

			const res = await request(app)
				.get(`/api/messages/${USER_A}/${USER_B}?page=1&limit=50`)
				.set("Authorization", tokenFor(USER_A));

			expect(res.statusCode).toBe(200);
			expect(chain.select).toHaveBeenCalledWith(expect.stringContaining("_id"));
			expect(chain.select).toHaveBeenCalledWith(expect.stringContaining("isDeletedByAdmin"));
			expect(chain.lean).toHaveBeenCalledTimes(1);
			expect(res.body.messages.map((m) => m._id)).toEqual(["m1", "m2"]);
			expect(res.body.hasMore).toBe(false);
			expect(res.body.page).toBe(1);

			expect(Message.updateMany).toHaveBeenCalledWith(
				{ sender: USER_B, receiver: USER_A, read: false },
				{ $set: { read: true } }
			);
			expect(toSpy).toHaveBeenCalledWith(USER_B);
			expect(emitSpy).toHaveBeenCalledWith("messagesRead", { readerId: USER_A });
		});

		it("catches mark-as-read errors without breaking the response", async () => {
			const { app, emitSpy } = buildApp();
			stubThreadQuery([]);
			Message.updateMany = jest.fn().mockRejectedValue(new Error("db hiccup"));

			const res = await request(app)
				.get(`/api/messages/${USER_A}/${USER_B}`)
				.set("Authorization", tokenFor(USER_A));

			await flushMicrotasks();

			expect(res.statusCode).toBe(200);
			expect(emitSpy).not.toHaveBeenCalled();
			expect(consoleErrorSpy).toHaveBeenCalled();
		});

		it("does NOT mark messages as read when ?peek=1 is passed", async () => {
			const { app, emitSpy } = buildApp();
			stubThreadQuery([{ _id: "m1", sender: USER_B, receiver: USER_A, content: "Hey", read: false }]);
			Message.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 1 });

			const res = await request(app)
				.get(`/api/messages/${USER_A}/${USER_B}?page=1&limit=40&peek=1`)
				.set("Authorization", tokenFor(USER_A));

			await flushMicrotasks();

			expect(res.statusCode).toBe(200);
			expect(res.body.messages).toHaveLength(1);
			expect(Message.updateMany).not.toHaveBeenCalled();
			expect(emitSpy).not.toHaveBeenCalled();
		});

		it("never shows an admin a thread they are not in", async () => {
			const { app, emitSpy } = buildApp();
			stubThreadQuery([{ _id: "m1", sender: USER_B, receiver: USER_A, content: "Private", read: false }]);
			Message.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 1 });

			const res = await request(app)
				.get(`/api/messages/${USER_A}/${USER_B}`)
				.set("Authorization", tokenFor(ADMIN_ID, "admin"));

			await flushMicrotasks();

			expect(res.statusCode).toBe(403);
			expect(Message.updateMany).not.toHaveBeenCalled();
			expect(emitSpy).not.toHaveBeenCalled();
		});

		it("still marks messages read when an admin is reading their own thread (without peek)", async () => {
			const { app } = buildApp();
			stubThreadQuery([]);
			Message.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 0 });

			const res = await request(app)
				.get(`/api/messages/${ADMIN_ID}/${USER_B}`)
				.set("Authorization", tokenFor(ADMIN_ID, "admin"));

			await flushMicrotasks();

			expect(res.statusCode).toBe(200);
			expect(Message.updateMany).toHaveBeenCalledWith(
				{ sender: USER_B, receiver: ADMIN_ID, read: false },
				{ $set: { read: true } }
			);
		});
	});

	describe("POST /api/messages", () => {
		const stubSendMessage = (savedMsg) => {
			User.exists = jest.fn().mockResolvedValue({ _id: USER_B });
			Message.mockImplementation(function (data) {
				Object.assign(this, { _id: "m-new", ...data });
				this.save = jest.fn().mockResolvedValue(this);
			});
			const populated = {
				_id: "m-new",
				sender: { _id: USER_A, name: "Alice", profilePic: "" },
				receiver: { _id: USER_B, name: "Bob", profilePic: "" },
				content: savedMsg.content,
				read: false,
				isFlagged: Boolean(savedMsg.isFlagged),
				timestamp: new Date().toISOString(),
			};
			Message.findById = jest.fn(() => ({
				populate: () => ({
					populate: () => Promise.resolve(populated),
				}),
			}));
			return populated;
		};

		it("runs moderation before saving, emits socket events, and responds without waiting for web push", async () => {
			const { app, toSpy, emitSpy } = buildApp();
			const callOrder = [];
			analyzeContent.mockImplementation(async () => {
				callOrder.push("moderate");
				return { isFlagged: false, reason: "", score: 0 };
			});

			User.exists = jest.fn().mockResolvedValue({ _id: USER_B });
			Message.mockImplementation(function (data) {
				Object.assign(this, { _id: "m-new", ...data });
				this.save = jest.fn(async () => {
					callOrder.push("save");
					return this;
				});
			});
			const populated = {
				_id: "m-new",
				sender: { _id: USER_A, name: "Alice", profilePic: "" },
				receiver: { _id: USER_B, name: "Bob", profilePic: "" },
				content: "Court 2 open?",
				read: false,
				isFlagged: false,
			};
			Message.findById = jest.fn(() => ({
				populate: () => ({
					populate: () => Promise.resolve(populated),
				}),
			}));

			const pushDeferred = makeDeferred();
			const receiverDoc = {
				_id: USER_B,
				pushSubscriptions: [{ endpoint: "https://fcm.googleapis.com/fcm/send/sub1" }],
				save: jest.fn().mockResolvedValue(true),
			};
			User.findById = jest.fn().mockResolvedValue(receiverDoc);
			webpush.sendNotification.mockImplementation(() => pushDeferred.promise);

			// HTTP response must arrive even while pushDeferred is still pending
			const res = await request(app)
				.post("/api/messages")
				.set("Authorization", tokenFor(USER_A))
				.send({ receiverId: USER_B, content: "Court 2 open?" });

			expect(res.statusCode).toBe(200);
			expect(res.body._id).toBe("m-new");
			expect(callOrder).toEqual(["moderate", "save"]);
			expect(toSpy).toHaveBeenCalledWith(USER_B);
			expect(toSpy).toHaveBeenCalledWith(USER_A);
			expect(emitSpy).toHaveBeenCalledWith("privateMessage", populated);

			// Let background push finish and confirm it ran
			await flushMicrotasks();
			expect(webpush.sendNotification).toHaveBeenCalledTimes(1);
			pushDeferred.resolve();
			await flushMicrotasks();
		});

		it("catches background push errors without failing the response", async () => {
			const { app } = buildApp();
			stubSendMessage({ content: "Hello" });
			User.findById = jest.fn().mockRejectedValue(new Error("push lookup failed"));

			const res = await request(app)
				.post("/api/messages")
				.set("Authorization", tokenFor(USER_A))
				.send({ receiverId: USER_B, content: "Hello" });

			await flushMicrotasks();

			expect(res.statusCode).toBe(200);
			expect(consoleErrorSpy).toHaveBeenCalled();
		});

		it("skips web push when moderation flags the message", async () => {
			const { app } = buildApp();
			analyzeContent.mockResolvedValue({ isFlagged: true, reason: "toxic", score: 0.9 });
			stubSendMessage({ content: "bad", isFlagged: true });
			User.findById = jest.fn();

			const res = await request(app)
				.post("/api/messages")
				.set("Authorization", tokenFor(USER_A))
				.send({ receiverId: USER_B, content: "bad" });

			await flushMicrotasks();

			expect(res.statusCode).toBe(200);
			expect(User.findById).not.toHaveBeenCalled();
			expect(webpush.sendNotification).not.toHaveBeenCalled();
		});

		it("formats push notification body as 'Sent a photo', 'Sent a link', or 'Sent an attachment' instead of raw URLs", async () => {
			const { app } = buildApp();
			const cloudBefore = process.env.CLOUDINARY_CLOUD_NAME;
			process.env.CLOUDINARY_CLOUD_NAME = "demo";
			const cases = [
				{
					content: "https://res.cloudinary.com/demo/image/upload/v1/court.jpg",
					expectedBody: "Sent a photo",
				},
				{
					content: "https://example.com/court.jpg",
					expectedBody: "Sent a link",
				},
				{
					content: "https://res.cloudinary.com/demo/video/upload/v1/rally.mp4",
					expectedBody: "Sent an attachment",
				},
				{
					content: "https://example.com/rules.pdf",
					expectedBody: "Sent an attachment",
				},
				{
					content: "https://recreation.gmu.edu/facilities-hours/",
					expectedBody: "Sent a link",
				},
				{
					content: "Check https://example.com/hours",
					expectedBody: "Check https://example.com/hours",
				},
			];

			for (const { content, expectedBody } of cases) {
				webpush.sendNotification.mockClear();
				stubSendMessage({ content });
				User.findById = jest.fn().mockResolvedValue({
					_id: USER_B,
					pushSubscriptions: [{ endpoint: "https://fcm.googleapis.com/fcm/send/sub1" }],
					save: jest.fn().mockResolvedValue(true),
				});
				webpush.sendNotification.mockResolvedValue({});

				const res = await request(app)
					.post("/api/messages")
					.set("Authorization", tokenFor(USER_A))
					.send({ receiverId: USER_B, content });

				expect(res.statusCode).toBe(200);
				await flushMicrotasks();

				expect(webpush.sendNotification).toHaveBeenCalledTimes(1);
				const payload = JSON.parse(webpush.sendNotification.mock.calls[0][1]);
				expect(payload.body).toBe(expectedBody);
			}
			if (cloudBefore === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
			else process.env.CLOUDINARY_CLOUD_NAME = cloudBefore;
		});

		it("validates optional clientMessageId (string, non-empty, max 64 chars)", async () => {
			const { app } = buildApp();
			User.exists = jest.fn().mockResolvedValue({ _id: USER_B });

			for (const bad of ["", "   ", 123, null, {}, "x".repeat(65)]) {
				const res = await request(app)
					.post("/api/messages")
					.set("Authorization", tokenFor(USER_A))
					.send({ receiverId: USER_B, content: "Hello", clientMessageId: bad });
				expect(res.statusCode).toBe(400);
			}
		});

		it("returns the already-saved message on repeat clientMessageId without re-emitting or pushing", async () => {
			const { app, emitSpy } = buildApp();
			User.exists = jest.fn().mockResolvedValue({ _id: USER_B });
			const existing = {
				_id: "m-existing",
				sender: { _id: USER_A, name: "Alice", profilePic: "" },
				receiver: { _id: USER_B, name: "Bob", profilePic: "" },
				content: "Court 2?",
				clientMessageId: "cm-abc-123",
				read: false,
				timestamp: "2026-12-07T10:00:00.000Z",
			};
			Message.findOne = jest.fn(() => ({
				populate: () => ({
					populate: () => Promise.resolve(existing),
				}),
			}));

			const res = await request(app)
				.post("/api/messages")
				.set("Authorization", tokenFor(USER_A))
				.send({ receiverId: USER_B, content: "Court 2?", clientMessageId: "cm-abc-123" });

			await flushMicrotasks();

			expect(res.statusCode).toBe(200);
			expect(res.body).toEqual(existing);
			expect(analyzeContent).not.toHaveBeenCalled();
			expect(emitSpy).not.toHaveBeenCalled();
			expect(webpush.sendNotification).not.toHaveBeenCalled();
		});

		it("returns the already-saved message on concurrent E11000 race without emitting or pushing twice", async () => {
			const { app, emitSpy } = buildApp();
			User.exists = jest.fn().mockResolvedValue({ _id: USER_B });
			const existing = {
				_id: "m-raced",
				sender: { _id: USER_A, name: "Alice", profilePic: "" },
				receiver: { _id: USER_B, name: "Bob", profilePic: "" },
				content: "Court 2?",
				clientMessageId: "cm-race-1",
				read: false,
				timestamp: "2026-12-07T10:00:00.000Z",
			};
			let findOneCalls = 0;
			Message.findOne = jest.fn(() => ({
				populate: () => ({
					populate: () => {
						findOneCalls += 1;
						return Promise.resolve(findOneCalls === 1 ? null : existing);
					},
				}),
			}));
			Message.mockImplementation(function (data) {
				Object.assign(this, { _id: "m-dup-attempt", ...data });
				this.save = jest.fn().mockRejectedValue(Object.assign(new Error("E11000 duplicate key"), { code: 11000 }));
			});

			const res = await request(app)
				.post("/api/messages")
				.set("Authorization", tokenFor(USER_A))
				.send({ receiverId: USER_B, content: "Court 2?", clientMessageId: "cm-race-1" });

			await flushMicrotasks();

			expect(res.statusCode).toBe(200);
			expect(res.body).toEqual(existing);
			expect(emitSpy).not.toHaveBeenCalled();
			expect(webpush.sendNotification).not.toHaveBeenCalled();
		});

		it("sends a DM push linking to /messages?userId=<senderId> with a distinct per-sender tag", async () => {
			const { app } = buildApp();
			const receiverDoc = {
				_id: USER_B,
				pushSubscriptions: [{ endpoint: "https://fcm.googleapis.com/fcm/send/sub1" }],
				save: jest.fn().mockResolvedValue(true),
			};
			User.findById = jest.fn().mockResolvedValue(receiverDoc);
			webpush.sendNotification.mockResolvedValue({});

			stubSendMessage({ content: "From Alice" });
			await request(app)
				.post("/api/messages")
				.set("Authorization", tokenFor(USER_A))
				.send({ receiverId: USER_B, content: "From Alice" });
			await flushMicrotasks();

			stubSendMessage({ content: "From Carol" });
			await request(app)
				.post("/api/messages")
				.set("Authorization", tokenFor(USER_C))
				.send({ receiverId: USER_B, content: "From Carol" });
			await flushMicrotasks();

			expect(webpush.sendNotification).toHaveBeenCalledTimes(2);
			const p1 = JSON.parse(webpush.sendNotification.mock.calls[0][1]);
			const p2 = JSON.parse(webpush.sendNotification.mock.calls[1][1]);
			expect(p1.url).toBe(`/messages?userId=${USER_A}`);
			expect(p2.url).toBe(`/messages?userId=${USER_C}`);
			expect(p1.tag).toBeTruthy();
			expect(p2.tag).toBeTruthy();
			expect(p1.tag).not.toBe(p2.tag);
		});
	});

	describe("Message model indexes", () => {
		it("defines indexes serving both conversation history and recent-inbox aggregations", () => {
			const ActualMessage = jest.requireActual("../models/Message");
			const indexes = ActualMessage.schema.indexes();
			const indexSpecs = indexes.map(([spec]) => spec);

			expect(indexSpecs).toContainEqual({ sender: 1, receiver: 1, timestamp: -1 });
			expect(indexSpecs).toContainEqual({ receiver: 1, sender: 1, timestamp: -1 });
			expect(indexSpecs).toContainEqual({ sender: 1, timestamp: -1 });
			expect(indexSpecs).toContainEqual({ receiver: 1, timestamp: -1 });
			expect(indexes).toContainEqual([
				{ sender: 1, clientMessageId: 1 },
				expect.objectContaining({
					unique: true,
					partialFilterExpression: { clientMessageId: { $type: "string" } },
				}),
			]);
		});
	});
});
