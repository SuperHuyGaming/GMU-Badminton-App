// Account deletion: the shared clean-up (services/accountDeletion), "Delete my account"
// (DELETE /api/auth/account) and the admin delete (DELETE /api/admin/users/:id).
const request = require("supertest");
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

jest.mock("../models/User");
jest.mock("../models/RefreshToken");
jest.mock("../models/AuthToken");
jest.mock("../models/Post");
jest.mock("../models/Reply");
jest.mock("../models/Message");
jest.mock("../models/Notification");
jest.mock("../models/ActivityFeed");
jest.mock("../models/EquipmentListing");
jest.mock("../models/CoachChat");
jest.mock("../models/Court");
jest.mock("../services/deletedAccounts", () => ({ rememberDeletedAccount: jest.fn().mockResolvedValue() }));
// Leaving group chats is covered against a real database in groupSafety.test.js.
jest.mock("../services/groupMembership", () => ({ leaveAllGroups: jest.fn().mockResolvedValue(0) }));
jest.mock("../services/mailer", () => ({ sendEmail: jest.fn() }));
jest.mock("../utils/aiModeration", () => ({ analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false }) }));

const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const AuthToken = require("../models/AuthToken");
const Post = require("../models/Post");
const Reply = require("../models/Reply");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const ActivityFeed = require("../models/ActivityFeed");
const EquipmentListing = require("../models/EquipmentListing");
const CoachChat = require("../models/CoachChat");
const Court = require("../models/Court");
const feedCache = require("../utils/feedCache");
const { JWT_SECRET } = require("../config/jwtSecret");

const USER_ID = "660000000000000000000001";
const ADMIN_ID = "660000000000000000000009";
const OTHER_ADMIN_ID = "660000000000000000000008";
const POST_IDS = ["670000000000000000000001", "670000000000000000000002"];

const bearer = (userId, role = "user", iat) =>
	`Bearer ${jwt.sign(iat ? { userId, role, iat } : { userId, role }, JWT_SECRET)}`;

// Every model call the clean-up makes resolves; the tests then check what was asked for.
const stubModels = () => {
	const ok = () => jest.fn().mockResolvedValue({});
	for (const Model of [RefreshToken, AuthToken, Reply, Message, Notification, ActivityFeed, EquipmentListing, CoachChat]) {
		Model.deleteMany = ok();
	}
	Post.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve(POST_IDS.map((_id) => ({ _id }))) }) }));
	Post.deleteMany = ok();
	Post.updateMany = ok();
	Court.updateMany = ok();
	User.updateMany = ok();
	User.updateOne = ok();
	User.findOne = jest.fn().mockResolvedValue({ email: "maya@example.com", googleId: "g1" });
	User.deleteOne = jest.fn().mockResolvedValue({ deletedCount: 1 });
};

beforeEach(() => {
	jest.clearAllMocks();
	stubModels();
	jest.spyOn(feedCache, "invalidateFeed").mockImplementation(() => {});
	jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe("deleteAccount (shared clean-up)", () => {
	const { deleteAccount } = require("../services/accountDeletion");

	it("ends every session and one-time link first", async () => {
		await deleteAccount(USER_ID);
		expect(RefreshToken.deleteMany).toHaveBeenCalledWith({ user: USER_ID });
		expect(AuthToken.deleteMany).toHaveBeenCalledWith({ userId: USER_ID });
		const sessionsGone = RefreshToken.deleteMany.mock.invocationCallOrder[0];
		const userGone = User.deleteOne.mock.invocationCallOrder[0];
		expect(sessionsGone).toBeLessThan(userGone);
	});

	it("deletes what the member made: posts (and replies, feed items and bookmarks of those posts), replies, listings, coach chats, notifications, but keeps direct messages", async () => {
		await deleteAccount(USER_ID);

		expect(Post.find).toHaveBeenCalledWith({ authorId: USER_ID });
		expect(Post.deleteMany).toHaveBeenCalledWith({ authorId: USER_ID });
		expect(Reply.deleteMany).toHaveBeenCalledWith({ $or: [{ authorId: USER_ID }, { postId: { $in: POST_IDS } }] });
		expect(ActivityFeed.deleteMany).toHaveBeenCalledWith({ $or: [{ authorId: USER_ID }, { referenceId: { $in: POST_IDS } }] });
		expect(Message.deleteMany).not.toHaveBeenCalled();
		expect(EquipmentListing.deleteMany).toHaveBeenCalledWith({ sellerId: USER_ID });
		expect(CoachChat.deleteMany).toHaveBeenCalledWith({ userId: USER_ID });
		expect(Notification.deleteMany).toHaveBeenCalledWith({ $or: [{ targetUserId: USER_ID }, { actorId: USER_ID }] });
		expect(User.updateMany).toHaveBeenCalledWith(
			{ $or: [{ bookmarkedPosts: { $in: POST_IDS } }, { savedPosts: { $in: POST_IDS } }] },
			{ $pull: { bookmarkedPosts: { $in: POST_IDS }, savedPosts: { $in: POST_IDS } } },
			{ timestamps: false }
		);
	});

	it("removes the member's comments, replies, reactions, likes and sign-ups from other people's posts", async () => {
		await deleteAccount(USER_ID);

		const merged = Object.assign({}, ...Post.updateMany.mock.calls.map((c) => c[1].$pull));
		expect(merged).toMatchObject({
			comments: { authorId: USER_ID },
			reactions: { userId: USER_ID },
			likedBy: USER_ID,
			"rsvp.attendees": USER_ID,
			"rsvp.waitlist": USER_ID,
			"playerMatchmaking.rsvpList": { userId: USER_ID },
			"comments.$[c].replies": { authorId: USER_ID },
			"comments.$[c].reactions": { userId: USER_ID },
			"comments.$[c].likedBy": USER_ID,
			"comments.$[c].replies.$[r].likedBy": USER_ID,
			"comments.$[c].replies.$[r].reactions": { userId: USER_ID },
		});
	});

	it("only edits other people's posts that contain the member in that exact place, quietly", async () => {
		await deleteAccount(USER_ID);

		for (const [filter, update, options] of Post.updateMany.mock.calls) {
			const [path] = Object.keys(update.$pull);
			expect(Object.keys(update.$pull)).toHaveLength(1);
			expect(filter.authorId).toEqual({ $ne: USER_ID });
			expect(Object.keys(filter).filter((k) => k !== "authorId")).toHaveLength(1);
			expect(options.timestamps).toBe(false);
			expect(path).not.toContain("$[]");
			if (path.includes("$[")) expect(options.arrayFilters.length).toBeGreaterThan(0);
		}
	});

	it("removes what hangs off the member's posts before the posts, so a retry still finds them", async () => {
		await deleteAccount(USER_ID);
		const postsGone = Post.deleteMany.mock.invocationCallOrder[0];
		for (const fn of [Reply.deleteMany, ActivityFeed.deleteMany]) {
			expect(fn.mock.invocationCallOrder[0]).toBeLessThan(postsGone);
		}
		const bookmarkCall = User.updateMany.mock.calls.findIndex(([f]) => f.$or?.[0]?.bookmarkedPosts);
		expect(User.updateMany.mock.invocationCallOrder[bookmarkCall]).toBeLessThan(postsGone);
	});

	it("skips the bookmark clean-up when the member has no posts", async () => {
		Post.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([]) }) }));
		await deleteAccount(USER_ID);
		expect(User.updateMany.mock.calls.some(([f]) => f.$or?.[0]?.bookmarkedPosts)).toBe(false);
	});

	it("still refreshes the community feed when a step fails part-way", async () => {
		EquipmentListing.deleteMany = jest.fn().mockRejectedValue(new Error("db down"));
		await expect(deleteAccount(USER_ID)).rejects.toThrow("db down");
		expect(feedCache.invalidateFeed).toHaveBeenCalled();
		expect(User.deleteOne).not.toHaveBeenCalled();
	});

	it("removes the member from other members' friends and requests, and from court check-ins", async () => {
		await deleteAccount(USER_ID);
		expect(User.updateMany).toHaveBeenCalledWith(
			{ $or: [{ friends: USER_ID }, { friendRequests: USER_ID }, { sentFriendRequests: USER_ID }] },
			{ $pull: { friends: USER_ID, friendRequests: USER_ID, sentFriendRequests: USER_ID } },
			{ timestamps: false }
		);
		expect(Court.updateMany).toHaveBeenCalledWith(
			{ "recreationalOccupancy.checkedInUsers.userId": USER_ID },
			{ $pull: { "recreationalOccupancy.checkedInUsers": { userId: USER_ID } } },
			{ timestamps: false }
		);
	});

	it("deletes the account itself last and refreshes the community feed", async () => {
		const result = await deleteAccount(USER_ID);
		expect(User.deleteOne).toHaveBeenCalledWith({ _id: USER_ID });
		expect(feedCache.invalidateFeed).toHaveBeenCalled();
		expect(result).toEqual({ deleted: true, postsDeleted: 2 });
		const lastContentCall = Math.max(
			...[Post.deleteMany, EquipmentListing.deleteMany, User.updateMany].flatMap((fn) => fn.mock.invocationCallOrder)
		);
		expect(User.deleteOne.mock.invocationCallOrder[0]).toBeGreaterThan(lastContentCall);
	});
});

describe("DELETE /api/auth/account (Delete my account)", () => {
	const authRoutes = require("../routes/auth");
	const app = express();
	app.set("trust proxy", true);
	app.use(express.json());
	app.use("/api/auth", authRoutes);
	let ip = 0;
	const del = (token) =>
		request(app).delete("/api/auth/account").set("X-Forwarded-For", `10.1.0.${++ip}`).set("Authorization", token);

	const member = (overrides = {}) => ({
		_id: USER_ID,
		email: "Maya@Example.com",
		role: "user",
		password: undefined,
		...overrides,
	});

	it("deletes a password account when the email and password are right", async () => {
		User.findById = jest.fn().mockResolvedValue(member({ password: await bcrypt.hash("secret123", 4) }));
		const res = await del(bearer(USER_ID)).send({ confirmEmail: " maya@example.com ", password: "secret123" });
		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe("Your account has been deleted.");
		expect(User.deleteOne).toHaveBeenCalledWith({ _id: USER_ID });
	});

	it("refuses a wrong password and deletes nothing", async () => {
		User.findById = jest.fn().mockResolvedValue(member({ password: await bcrypt.hash("secret123", 4) }));
		const res = await del(bearer(USER_ID)).send({ confirmEmail: "maya@example.com", password: "nope" });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe("Password is incorrect.");
		expect(User.deleteOne).not.toHaveBeenCalled();
		expect(RefreshToken.deleteMany).not.toHaveBeenCalled();
	});

	it("refuses when the typed email doesn't match the account", async () => {
		User.findById = jest.fn().mockResolvedValue(member());
		const res = await del(bearer(USER_ID)).send({ confirmEmail: "someone@else.com" });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe("Type your account email exactly to confirm.");
		expect(User.deleteOne).not.toHaveBeenCalled();
	});

	it("lets a Google-only account (no password) delete with the email alone", async () => {
		User.findById = jest.fn().mockResolvedValue(member());
		const res = await del(bearer(USER_ID)).send({ confirmEmail: "maya@example.com" });
		expect(res.statusCode).toBe(200);
		expect(User.deleteOne).toHaveBeenCalled();
	});

	it("refuses a session from before the last password or sign-in change", async () => {
		const iat = Math.floor(Date.now() / 1000) - 3600;
		User.findById = jest.fn().mockResolvedValue(member({ credentialsChangedAt: new Date() }));
		const res = await del(bearer(USER_ID, "user", iat)).send({ confirmEmail: "maya@example.com" });
		expect(res.statusCode).toBe(401);
		expect(User.deleteOne).not.toHaveBeenCalled();
	});

	it("refuses to delete the last admin", async () => {
		User.findById = jest.fn().mockResolvedValue(member({ _id: ADMIN_ID, role: "admin" }));
		User.countDocuments = jest.fn().mockResolvedValue(0);
		const res = await del(bearer(ADMIN_ID, "admin")).send({ confirmEmail: "maya@example.com" });
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe("You are the only admin. Make someone else an admin first.");
		expect(User.deleteOne).not.toHaveBeenCalled();
	});

	it("lets an admin delete their own account when another admin remains", async () => {
		User.findById = jest.fn().mockResolvedValue(member({ _id: ADMIN_ID, role: "admin" }));
		User.countDocuments = jest.fn().mockResolvedValue(1);
		const res = await del(bearer(ADMIN_ID, "admin")).send({ confirmEmail: "maya@example.com" });
		expect(res.statusCode).toBe(200);
		expect(User.deleteOne).toHaveBeenCalledWith({ _id: ADMIN_ID });
	});

	it("marks the admin before counting the others, and takes the mark off if the delete fails", async () => {
		User.findById = jest.fn().mockResolvedValue(member({ _id: ADMIN_ID, role: "admin" }));
		User.countDocuments = jest.fn().mockResolvedValue(1);
		Post.deleteMany = jest.fn().mockRejectedValue(new Error("db down"));
		const res = await del(bearer(ADMIN_ID, "admin")).send({ confirmEmail: "maya@example.com" });
		expect(res.statusCode).toBe(500);
		expect(User.updateOne.mock.invocationCallOrder[0]).toBeLessThan(User.countDocuments.mock.invocationCallOrder[0]);
		expect(User.countDocuments.mock.calls[0][0]).toMatchObject({ _id: { $ne: ADMIN_ID }, role: "admin" });
		expect(User.updateOne).toHaveBeenLastCalledWith({ _id: ADMIN_ID }, { $unset: { deletionStartedAt: 1 } });
	});

	it("remembers the deleted account before removing it", async () => {
		const { rememberDeletedAccount } = require("../services/deletedAccounts");
		User.findById = jest.fn().mockResolvedValue(member());
		await del(bearer(USER_ID)).send({ confirmEmail: "maya@example.com" });
		expect(rememberDeletedAccount).toHaveBeenCalledWith(expect.objectContaining({ googleId: "g1" }));
		expect(rememberDeletedAccount.mock.invocationCallOrder[0]).toBeLessThan(User.deleteOne.mock.invocationCallOrder[0]);
	});

	it("requires the password on an account that has one", async () => {
		User.findById = jest.fn().mockResolvedValue(member({ password: await bcrypt.hash("secret123", 4) }));
		const res = await del(bearer(USER_ID)).send({ confirmEmail: "maya@example.com" });
		expect(res.statusCode).toBe(400);
		expect(User.deleteOne).not.toHaveBeenCalled();
	});

	it("needs a signed-in member", async () => {
		const res = await request(app).delete("/api/auth/account").send({ confirmEmail: "x@y.com" });
		expect(res.statusCode).toBe(401);
	});
});

describe("DELETE /api/admin/users/:id (admin delete)", () => {
	const adminRoutes = require("../routes/admin");
	const app = express();
	app.use(express.json());
	app.use("/api/admin", adminRoutes);
	const del = (id, token = bearer(ADMIN_ID, "admin")) =>
		request(app).delete(`/api/admin/users/${id}`).set("Authorization", token);

	it("deletes a member and everything they made", async () => {
		User.findById = jest.fn(() => ({ select: () => Promise.resolve({ _id: USER_ID, role: "user" }) }));
		const res = await del(USER_ID);
		expect(res.statusCode).toBe(200);
		expect(res.body.message).toBe("User and their content permanently deleted.");
		expect(RefreshToken.deleteMany).toHaveBeenCalledWith({ user: USER_ID });
		expect(User.deleteOne).toHaveBeenCalledWith({ _id: USER_ID });
	});

	it("will not delete another admin", async () => {
		User.findById = jest.fn(() => ({ select: () => Promise.resolve({ _id: OTHER_ADMIN_ID, role: "admin" }) }));
		const res = await del(OTHER_ADMIN_ID);
		expect(res.statusCode).toBe(400);
		expect(res.body.message).toBe("Cannot delete an admin account. Remove their admin role first.");
		expect(User.deleteOne).not.toHaveBeenCalled();
	});

	it("will not delete your own account from the admin panel", async () => {
		const res = await del(ADMIN_ID);
		expect(res.statusCode).toBe(400);
		expect(User.deleteOne).not.toHaveBeenCalled();
	});

	it("answers 404 for an unknown user", async () => {
		User.findById = jest.fn(() => ({ select: () => Promise.resolve(null) }));
		const res = await del(USER_ID);
		expect(res.statusCode).toBe(404);
	});

	it("is admins only", async () => {
		const res = await del(USER_ID, bearer(USER_ID, "user"));
		expect(res.statusCode).toBe(403);
		expect(User.deleteOne).not.toHaveBeenCalled();
	});
});

describe("Messages with a deleted account (kept for the other person, like Facebook)", () => {
	const messageRoutes = require("../routes/messages");
	const app = express();
	app.use(express.json());
	app.use("/api/messages", messageRoutes);
	const GONE_ID = "660000000000000000000005";
	const FRIEND_ID = "660000000000000000000006";

	it("keeps the conversation and shows the deleted person as unavailable", async () => {
		const rows = [
			{
				_id: GONE_ID,
				lastMessage: { _id: "m2", sender: GONE_ID, receiver: USER_ID, content: "bye", read: false, timestamp: new Date("2026-12-07T10:00:00Z") },
				unreadCount: 1,
			},
			{
				_id: FRIEND_ID,
				lastMessage: { _id: "m1", sender: USER_ID, receiver: FRIEND_ID, content: "hi", read: true, timestamp: new Date("2026-12-06T10:00:00Z") },
				unreadCount: 0,
			},
		];
		Message.aggregate = jest.fn().mockResolvedValue(rows);
		User.find = jest.fn(() => ({ select: () => ({ lean: () => Promise.resolve([{ _id: FRIEND_ID, name: "Sam Lee" }]) }) }));

		const res = await request(app).get(`/api/messages/recent/${USER_ID}`).set("Authorization", bearer(USER_ID));

		expect(res.statusCode).toBe(200);
		expect(res.body).toHaveLength(2);
		expect(res.body[0].friend).toEqual({ _id: GONE_ID, name: "Unavailable user", profilePic: "", unavailable: true });
		expect(res.body[0].unreadCount).toBe(1);
		expect(res.body[0].lastMessage.receiver).toEqual({ _id: USER_ID });
		expect(res.body[1].friend.name).toBe("Sam Lee");
	});

	it("refuses new messages to a deleted account", async () => {
		User.exists = jest.fn().mockResolvedValue(null);
		Message.prototype.save = jest.fn();
		const res = await request(app)
			.post("/api/messages")
			.set("Authorization", bearer(USER_ID))
			.send({ receiverId: GONE_ID, content: "hello?" });
		expect(res.statusCode).toBe(404);
		expect(res.body.message).toBe("This account is no longer available.");
		expect(Message.prototype.save).not.toHaveBeenCalled();
	});
});
