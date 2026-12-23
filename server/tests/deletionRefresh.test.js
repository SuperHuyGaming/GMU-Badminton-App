// Deleting an account: what other people's posts look like afterwards, in a real database.
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("../utils/pushNotifications", () => ({ sendPushToUser: jest.fn().mockResolvedValue({ success: true }) }));
jest.mock("../utils/kafkaProducer", () => ({ publishEventInBackground: jest.fn() }));

const User = require("../models/User");
const Post = require("../models/Post");
const ActivityFeed = require("../models/ActivityFeed");
const Notification = require("../models/Notification");
const { deleteAccount } = require("../services/accountDeletion");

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
const id = (who) => String(people[who]._id);
beforeEach(async () => {
	jest.clearAllMocks();
	await mongoose.connection.db.dropDatabase();
	people = {};
	for (const [key, name] of [["huy", "Huy Truong"], ["anna", "Anna Lee"], ["ben", "Ben Cho"]]) {
		people[key] = await User.create({ name, email: `${key}@gmu.edu`, password: "not-used-in-tests" });
	}
});

const inDays = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
const rally = (rallyDate) =>
	Post.create({
		title: "Doubles", content: "One spot left", authorId: id("huy"), authorName: "Huy Truong", category: "meetup_rally", targetDate: "2026-12-20",
		likedBy: [id("anna")],
		reactions: [{ userId: id("anna"), userName: "Anna Lee", emoji: "👍" }],
		comments: [{ authorId: id("anna"), authorName: "Anna Lee", content: "See you there" }],
		playerMatchmaking: {
			isEnabled: true, slotsNeeded: 1, isFilled: true, rallyDate,
			rsvpList: [
				{ userId: id("anna"), userName: "Anna Lee", status: "confirmed" },
				{ userId: id("ben"), userName: "Ben Cho", status: "waitlist" },
			],
		},
		rsvp: { capacity: 1, attendees: [id("anna")], waitlist: [id("ben")] },
	});
const waitingNotes = async () => {
	await new Promise((resolve) => setTimeout(resolve, 100)); // sent without holding up the deletion
	return Notification.countDocuments({ targetUserId: id("ben") });
};

it("gives the freed spot to the first person waiting, tells them, and updates the feed", async () => {
	const post = await rally(inDays(3));
	const before = await ActivityFeed.findOne({ referenceId: post._id }).lean();
	expect(before).toMatchObject({ comments: 1, likes: 1 });

	await deleteAccount(id("anna"));

	const after = await Post.findById(post._id).lean();
	expect(after.playerMatchmaking.rsvpList).toEqual([expect.objectContaining({ userId: id("ben"), status: "confirmed" })]);
	expect(after.playerMatchmaking.isFilled).toBe(true);
	expect(after.rsvp).toMatchObject({ attendees: [id("ben")], waitlist: [] });
	const row = await ActivityFeed.findOne({ referenceId: post._id }).lean();
	expect(row).toMatchObject({ comments: 0, likes: 0, reactions: [] });
	expect(row.playerMatchmaking.rsvpList).toEqual([expect.objectContaining({ userId: id("ben"), status: "confirmed" })]);
	expect(await waitingNotes()).toBe(1);
});

it("tells nobody they're in for a rally that is over", async () => {
	const post = await rally(inDays(-5));
	await deleteAccount(id("anna"));
	const after = await Post.findById(post._id).lean();
	expect(after.playerMatchmaking.rsvpList).toEqual([expect.objectContaining({ userId: id("ben"), status: "waitlist" })]);
	expect(await waitingNotes()).toBe(0);
	expect(await ActivityFeed.findOne({ referenceId: post._id }).lean()).toMatchObject({ comments: 0, likes: 0 });
});
