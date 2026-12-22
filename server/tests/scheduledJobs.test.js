// The scheduled jobs: each deadline reminder goes out once, by day, and jobs don't run on top of each other.
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("node-cron", () => ({ schedule: jest.fn() }));
jest.mock("../utils/pushNotifications", () => ({ sendPushToAllUsers: jest.fn(async () => {}) }));
jest.mock("../utils/redis", () => ({ keys: jest.fn(async () => []), del: jest.fn(), get: jest.fn(async () => null), setex: jest.fn() }));
jest.mock("../utils/instagramScraper", () => ({ runInstagramScraper: jest.fn() }));

const cron = require("node-cron");
const { sendPushToAllUsers } = require("../utils/pushNotifications");
const startCronJobs = require("../utils/cronJobs");
const { processDiscoveryQueue } = require("../utils/autonomousHunter");
const DiscoveryQueue = require("../models/DiscoveryQueue");
const Tournament = require("../models/Tournament");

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
beforeEach(async () => {
	jest.clearAllMocks();
	await mongoose.connection.db.dropDatabase();
});

const tomorrow = () => new Date(Date.now() + 24 * 36e5);
const closing = (name, extra) => Tournament.create({ tournamentName: name, isOpenTournament: true, registrationDeadline: tomorrow(), ...extra });
const reminded = () => sendPushToAllUsers.mock.calls.map(([, text]) => text.match(/^Registration for (.+) at /)[1]).sort();

describe("deadline reminders", () => {
	it("go out once per tournament, also when two checks run at the same moment", async () => {
		await closing("Fall Open");
		await closing("Mason Cup");
		await Promise.all([startCronJobs.checkTournamentDeadlines(), startCronJobs.checkTournamentDeadlines()]);
		await startCronJobs.checkTournamentDeadlines();
		expect(reminded()).toEqual(["Fall Open", "Mason Cup"]);
	});

	it("skip canceled, archived and closed tournaments", async () => {
		await closing("Canceled Cup", { status: "canceled" });
		await closing("Old Cup", { status: "archived", isOpenTournament: false });
		await closing("Members Cup", { isOpenTournament: false });
		await closing("Fall Open");
		await startCronJobs.checkTournamentDeadlines();
		expect(reminded()).toEqual(["Fall Open"]);
	});
});

describe("the schedule", () => {
	it("sends reminders in the morning only, and never plans a job for the hour the clocks skip", async () => {
		await closing("Fall Open");
		const hourly = [];
		const spy = jest.spyOn(global, "setInterval").mockImplementation((job) => void hourly.push(job));
		startCronJobs();
		spy.mockRestore();
		hourly.forEach((job) => job());
		await new Promise((r) => setTimeout(r, 300));
		expect(sendPushToAllUsers).not.toHaveBeenCalled();

		// On the second Sunday of March, 2:00 to 2:59 in the morning doesn't exist in Fairfax.
		const inFairfax = cron.schedule.mock.calls.filter(([, , options]) => options?.timezone === "America/New_York").map(([time]) => time);
		expect(inFairfax).toContain("0 9 * * *");
		expect(inFairfax.filter((time) => time.split(" ")[1] === "2")).toEqual([]);
	});
});

describe("the discovery queue", () => {
	it("isn't processed twice at the same time", async () => {
		await DiscoveryQueue.create({ sourceUrl: "https://example.com/a", rawSnippet: "short" });
		// The queue waits when memory is short, and a full test run uses far more of it than the server does.
		const memory = jest.spyOn(process, "memoryUsage").mockReturnValue({ heapUsed: 50 * 1024 * 1024, heapTotal: 60 * 1024 * 1024, rss: 100 * 1024 * 1024 });
		const read = jest.spyOn(DiscoveryQueue, "find");
		const [first, second] = await Promise.all([processDiscoveryQueue(), processDiscoveryQueue()]);
		expect(read).toHaveBeenCalledTimes(1);
		expect(second).toEqual(first);
		await processDiscoveryQueue();
		expect(read).toHaveBeenCalledTimes(2);
		memory.mockRestore();
	});
});
