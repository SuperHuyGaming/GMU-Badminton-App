const request = require("supertest");
const express = require("express");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");

// Mock Mongoose models before loading routes so tests run fast in memory
jest.mock("../models/SiteVisit");
jest.mock("../models/User");
jest.mock("../models/Post");
jest.mock("../models/Reply");
jest.mock("../models/Message");
jest.mock("../models/ActivityFeed");
jest.mock("../utils/feedCache", () => ({ invalidateFeed: jest.fn() }));
jest.mock("../services/spamScan", () => ({ scanForSpam: jest.fn() }));

const SiteVisit = require("../models/SiteVisit");
const visitsRoutes = require("../routes/visits");
const adminRoutes = require("../routes/admin");
const { JWT_SECRET } = require("../config/jwtSecret");

const PROD_ORIGIN = "https://gmubadmintonschedule.bentruong.dev";
const CHROME_UA =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const adminToken = jwt.sign({ userId: "660000000000000000000001", role: "admin" }, JWT_SECRET);
const userToken = jwt.sign({ userId: "660000000000000000000002", role: "user" }, JWT_SECRET);

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use("/api/visits", visitsRoutes);
app.use("/api/admin", adminRoutes);

function makeUuidV4(seed) {
	const hex = crypto.createHash("sha256").update(String(seed)).digest("hex");
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function sha256(str) {
	return crypto.createHash("sha256").update(str.toLowerCase()).digest("hex");
}

function createInMemoryVisitStore(initialRows = []) {
	const rows = new Map();
	for (const r of initialRows) {
		rows.set(r.visitorHash, { ...r });
	}

	SiteVisit.findOneAndUpdate.mockImplementation(async (filter, update) => {
		const existing = rows.get(filter.visitorHash);
		if (!existing) return null;
		if (update?.$set) Object.assign(existing, update.$set);
		return { ...existing };
	});

	SiteVisit.create.mockImplementation(async (doc) => {
		if (rows.has(doc.visitorHash)) {
			const err = new Error("E11000 duplicate key error");
			err.code = 11000;
			throw err;
		}
		const saved = { ...doc };
		rows.set(doc.visitorHash, saved);
		return { ...saved };
	});

	SiteVisit.updateOne.mockImplementation(async (filter, update) => {
		const existing = rows.get(filter.visitorHash);
		if (!existing) return { matchedCount: 0, modifiedCount: 0 };
		if (update?.$set) Object.assign(existing, update.$set);
		return { matchedCount: 1, modifiedCount: 1 };
	});

	SiteVisit.deleteOne.mockImplementation(async (filter) => {
		const existed = rows.delete(filter.visitorHash);
		return { deletedCount: existed ? 1 : 0 };
	});

	SiteVisit.countDocuments.mockImplementation(async (filter = {}) => {
		const list = Array.from(rows.values());
		if (!filter || Object.keys(filter).length === 0) return list.length;
		if (filter.lastSeen && filter.lastSeen.$gte) {
			const cutoff = new Date(filter.lastSeen.$gte).getTime();
			return list.filter((r) => new Date(r.lastSeen).getTime() >= cutoff).length;
		}
		return list.length;
	});

	SiteVisit.findOne.mockImplementation(() => {
		const list = Array.from(rows.values());
		const query = {
			sort(spec) {
				if (spec && spec.firstSeen === 1) {
					list.sort((a, b) => new Date(a.firstSeen) - new Date(b.firstSeen));
				}
				return query;
			},
			lean() {
				return Promise.resolve(list.length > 0 ? { firstSeen: list[0].firstSeen } : null);
			},
		};
		return query;
	});

	return rows;
}

describe("SiteVisit model schema", () => {
	it("defines only visitorHash (unique), firstSeen, and lastSeen (indexed) with no personal fields", () => {
		const actualModel = jest.requireActual("../models/SiteVisit");
		const paths = actualModel.schema.paths;

		expect(paths.visitorHash).toBeDefined();
		expect(paths.visitorHash.options.unique).toBe(true);
		expect(paths.firstSeen).toBeDefined();
		expect(paths.lastSeen).toBeDefined();
		expect(paths.lastSeen.options.index).toBe(true);

		expect(paths.ip).toBeUndefined();
		expect(paths.userAgent).toBeUndefined();
		expect(paths.userId).toBeUndefined();
	});
});

describe("POST /api/visits", () => {
	let store;

	beforeEach(() => {
		jest.clearAllMocks();
		visitsRoutes._resetNewVisitorCap();
		store = createInMemoryVisitStore();
	});

	it("records a valid visit hashed with sha256 and returns 204 with empty body", async () => {
		const visitor = makeUuidV4("alice");
		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.send({ visitor });

		expect(res.statusCode).toBe(204);
		expect(res.text).toBe("");

		const expectedHash = sha256(visitor);
		expect(store.size).toBe(1);
		expect(store.has(expectedHash)).toBe(true);
		expect(store.has(visitor)).toBe(false);
		const row = store.get(expectedHash);
		expect(row.firstSeen).toBeInstanceOf(Date);
		expect(row.lastSeen).toBeInstanceOf(Date);
	});

	it("updates lastSeen without changing firstSeen on repeat visits", async () => {
		const visitor = makeUuidV4("returning");
		const hash = sha256(visitor);
		const originalFirst = new Date("2026-04-01T10:00:00.000Z");
		store = createInMemoryVisitStore([
			{ visitorHash: hash, firstSeen: originalFirst, lastSeen: originalFirst },
		]);

		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.send({ visitor });

		expect(res.statusCode).toBe(204);
		expect(store.get(hash).firstSeen).toEqual(originalFirst);
		expect(store.get(hash).lastSeen.getTime()).toBeGreaterThan(originalFirst.getTime());
	});

	it.each([
		["missing origin", null],
		["localhost", "http://localhost:5173"],
		["staging subdomain", "https://staging.gmubadmintonschedule.bentruong.dev"],
		["http instead of https", "http://gmubadmintonschedule.bentruong.dev"],
		["trailing slash", "https://gmubadmintonschedule.bentruong.dev/"],
		["other domain", "https://example.com"],
	])("ignores %s and still returns 204 with empty body", async (_label, origin) => {
		const req = request(app)
			.post("/api/visits")
			.set("User-Agent", CHROME_UA)
			.send({ visitor: makeUuidV4("bad-origin") });
		if (origin !== null) req.set("Origin", origin);

		const res = await req;
		expect(res.statusCode).toBe(204);
		expect(res.text).toBe("");
		expect(store.size).toBe(0);
	});

	it.each([
		["missing", undefined],
		["empty string", ""],
		["not a uuid", "hello-world"],
		["uuid v1 (not v4)", "6ba7b810-9dad-11d1-80b4-00c04fd430c8"],
		["number", 12345],
		["object", { $ne: null }],
	])("ignores invalid visitor (%s) and returns 204", async (_label, visitor) => {
		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.send(visitor === undefined ? {} : { visitor });

		expect(res.statusCode).toBe(204);
		expect(res.text).toBe("");
		expect(store.size).toBe(0);
	});

	it("ignores missing or blank User-Agent", async () => {
		const res1 = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", "")
			.send({ visitor: makeUuidV4("empty-ua") });

		expect(res1.statusCode).toBe(204);
		expect(store.size).toBe(0);
	});

	it.each([
		"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
		"Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)",
		"ClaudeBot/1.0 (+https://anthropic.com)",
		"Anthropic-AI/1.0",
		"PerplexityBot/1.0",
		"Bytespider",
		"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0.0.0 Safari/537.36",
		"Puppeteer/22.0",
		"Playwright/1.48",
		"Selenium/4.0",
		"PhantomJS/2.1.1",
		"Chrome-Lighthouse",
		"Google PageSpeed Insights",
		"Pingdom.com_bot_version_1.4",
		"UptimeRobot/2.0",
		"Site24x7 Monitor",
		"SlackLinkPreview/1.0",
		"facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
		"WhatsApp/2.23.20.0",
		"python-requests/2.31.0",
		"curl/8.4.0",
		"Wget/1.21.4",
		"axios/1.7.2",
		"node-fetch/3.3.2",
		"node",
		"Go-http-client/2.0",
		"Java/17.0.8",
		"okhttp/4.12.0",
		"Scrapy/2.11.0",
		"Mozilla/5.0 (compatible; Yahoo! Slurp)",
		"WebCrawler/1.0",
		"Baiduspider/2.0",
		"GitHub-Actions-Runner/2.319",
		"Cloudflare-Healthchecks",
		"aws-sdk-js/3.0",
		"undici",
		"kube-probe/1.28",
	])("ignores bot or automated User-Agent: %s", async (ua) => {
		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", ua)
			.send({ visitor: makeUuidV4(ua) });

		expect(res.statusCode).toBe(204);
		expect(res.text).toBe("");
		expect(store.size).toBe(0);
	});

	it.each([
		[
			"iPhone Safari",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
		],
		[
			"Android Chrome",
			"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.100 Mobile Safari/537.36",
		],
		[
			"Desktop Chrome Windows",
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
		],
		[
			"Firefox Desktop",
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
		],
		[
			"Firefox Android",
			"Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0",
		],
		[
			"Edge Desktop",
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
		],
		[
			"Samsung Internet",
			"Mozilla/5.0 (Linux; Android 14; SM-S928U) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
		],
		[
			"Instagram in-app iOS",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 358.0.0.29.88 (iPhone16,2; iOS 18_1; en_US; en; scale=3.00; 1290x2796; 665963210)",
		],
		[
			"Instagram in-app Android",
			"Mozilla/5.0 (Linux; Android 14; SM-S928U Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.100 Mobile Safari/537.36 Instagram 358.0.0.42.90 Android (34/14; 450dpi; 1080x2340; samsung; SM-S928U; e3q; qcom; en_US; 665963210)",
		],
		[
			"Facebook in-app iOS",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/491.0.0.48.106;FBBV/665963210;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5;FBRV/0]",
		],
		[
			"Facebook in-app Android",
			"Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.100 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/491.0.0.50.111;]",
		],
	])("counts real browser User-Agent: %s", async (label, ua) => {
		const visitor = makeUuidV4(label);
		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", ua)
			.send({ visitor });

		expect(res.statusCode).toBe(204);
		expect(store.has(sha256(visitor))).toBe(true);
	});

	it("does not count an admin request and deletes any existing row for that visitorHash", async () => {
		const visitor = makeUuidV4("owner-browser");
		const hash = sha256(visitor);
		store = createInMemoryVisitStore([
			{ visitorHash: hash, firstSeen: new Date(), lastSeen: new Date() },
		]);
		expect(store.has(hash)).toBe(true);

		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.set("Authorization", `Bearer ${adminToken}`)
			.send({ visitor });

		expect(res.statusCode).toBe(204);
		expect(res.text).toBe("");
		expect(SiteVisit.deleteOne).toHaveBeenCalledWith({ visitorHash: hash });
		expect(store.has(hash)).toBe(false);
	});

	it("counts a member, but not a request whose token is invalid (it may be an admin)", async () => {
		const v1 = makeUuidV4("regular-member");
		const v2 = makeUuidV4("expired-token");

		const res1 = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.set("Authorization", `Bearer ${userToken}`)
			.send({ visitor: v1 });

		const res2 = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.set("Authorization", "Bearer not-a-valid-jwt")
			.send({ visitor: v2 });

		expect(res1.statusCode).toBe(204);
		expect(res2.statusCode).toBe(204);
		expect(store.has(sha256(v1))).toBe(true);
		expect(store.has(sha256(v2))).toBe(false);
	});

	it("retries with updateOne on E11000 duplicate key race and still returns 204", async () => {
		const visitor = makeUuidV4("race");
		const hash = sha256(visitor);

		SiteVisit.findOneAndUpdate.mockResolvedValueOnce(null);
		SiteVisit.create.mockRejectedValueOnce(Object.assign(new Error("E11000"), { code: 11000 }));

		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.send({ visitor });

		expect(res.statusCode).toBe(204);
		expect(SiteVisit.updateOne).toHaveBeenCalledWith(
			{ visitorHash: hash },
			{ $set: { lastSeen: expect.any(Date) } }
		);
	});

	it("never throws to the client when the database fails", async () => {
		const spy = jest.spyOn(console, "error").mockImplementation(() => {});
		SiteVisit.findOneAndUpdate.mockRejectedValueOnce(new Error("db down"));

		const res = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.send({ visitor: makeUuidV4("db-error") });

		expect(res.statusCode).toBe(204);
		expect(res.text).toBe("");
		spy.mockRestore();
	});

	it("caps new visitor rows per IP per hour while still updating existing visitors and allowing other IPs", async () => {
		const cap = visitsRoutes._NEW_VISITOR_CAP_PER_HOUR;
		let firstVisitor;

		for (let i = 0; i < cap; i++) {
			const v = makeUuidV4(`ip1-v${i}`);
			if (i === 0) firstVisitor = v;
			const res = await request(app)
				.post("/api/visits")
				.set("Origin", PROD_ORIGIN)
				.set("User-Agent", CHROME_UA)
				.set("X-Forwarded-For", "198.51.100.10")
				.send({ visitor: v });
			expect(res.statusCode).toBe(204);
		}
		expect(store.size).toBe(cap);

		// One more NEW visitor from the same IP is silently dropped
		const blockedVisitor = makeUuidV4("ip1-overflow");
		const blockedRes = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.set("X-Forwarded-For", "198.51.100.10")
			.send({ visitor: blockedVisitor });
		expect(blockedRes.statusCode).toBe(204);
		expect(store.has(sha256(blockedVisitor))).toBe(false);
		expect(store.size).toBe(cap);

		// Existing visitor from the same IP still updates
		const repeatRes = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.set("X-Forwarded-For", "198.51.100.10")
			.send({ visitor: firstVisitor });
		expect(repeatRes.statusCode).toBe(204);

		// A new visitor from a different IP still counts
		const otherIpVisitor = makeUuidV4("ip2-v1");
		const otherRes = await request(app)
			.post("/api/visits")
			.set("Origin", PROD_ORIGIN)
			.set("User-Agent", CHROME_UA)
			.set("X-Forwarded-For", "198.51.100.99")
			.send({ visitor: otherIpVisitor });
		expect(otherRes.statusCode).toBe(204);
		expect(store.has(sha256(otherIpVisitor))).toBe(true);
	});
});

describe("GET /api/admin/visits", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it("returns 401 without a token", async () => {
		const res = await request(app).get("/api/admin/visits");
		expect(res.statusCode).toBe(401);
	});

	it("returns 403 for a non-admin user", async () => {
		const res = await request(app)
			.get("/api/admin/visits")
			.set("Authorization", `Bearer ${userToken}`);
		expect(res.statusCode).toBe(403);
	});

	it("returns zeroed stats and since: null when no visits exist, with Cache-Control: no-store", async () => {
		createInMemoryVisitStore([]);

		const res = await request(app)
			.get("/api/admin/visits")
			.set("Authorization", `Bearer ${adminToken}`);

		expect(res.statusCode).toBe(200);
		expect(res.headers["cache-control"]).toBe("no-store");
		expect(res.body).toEqual({
			online: 0,
			today: 0,
			last7Days: 0,
			total: 0,
			since: null,
		});
	});

	it("computes online (90s), today (America/New_York midnight), last7Days, total, and oldest since", async () => {
		// 2026-07-15T14:00:00Z = 10:00 AM EDT in America/New_York (midnight NY = 2026-07-15T04:00:00Z)
		const fixedNow = new Date("2026-07-15T14:00:00.000Z");
		jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
		jest.setSystemTime(fixedNow);

		createInMemoryVisitStore([
			// Online now (30s ago) + today + last7Days
			{
				visitorHash: "h1",
				firstSeen: new Date("2026-07-15T13:55:00.000Z"),
				lastSeen: new Date("2026-07-15T13:59:30.000Z"),
			},
			// Offline (95s ago) but still today + last7Days
			{
				visitorHash: "h2",
				firstSeen: new Date("2026-07-15T04:01:00.000Z"), // 00:01 EDT today
				lastSeen: new Date("2026-07-15T13:58:25.000Z"),
			},
			// Yesterday in NY (23:59 EDT on July 14 = 2026-07-15T03:59:00Z), still in last7Days
			{
				visitorHash: "h3",
				firstSeen: new Date("2026-07-10T12:00:00.000Z"),
				lastSeen: new Date("2026-07-15T03:59:00.000Z"),
			},
			// Older than 7 days, oldest firstSeen overall
			{
				visitorHash: "h4",
				firstSeen: new Date("2026-06-01T15:30:00.000Z"),
				lastSeen: new Date("2026-07-01T12:00:00.000Z"),
			},
		]);

		const res = await request(app)
			.get("/api/admin/visits")
			.set("Authorization", `Bearer ${adminToken}`);

		expect(res.statusCode).toBe(200);
		expect(res.headers["cache-control"]).toBe("no-store");
		expect(res.body).toEqual({
			online: 1,
			today: 2,
			last7Days: 3,
			total: 4,
			since: "2026-06-01T15:30:00.000Z",
		});
	});

	it("handles EST (UTC-5) midnight boundary in America/New_York", async () => {
		// 2026-12-07T03:00:00Z = Dec 6 10:00 PM EST (midnight NY for Dec 6 = 2026-12-06T05:00:00Z)
		const fixedNow = new Date("2026-12-07T03:00:00.000Z");
		jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
		jest.setSystemTime(fixedNow);

		createInMemoryVisitStore([
			// Dec 6 00:05 EST (2026-12-06T05:05:00Z) -> counts as today in NY
			{
				visitorHash: "est1",
				firstSeen: new Date("2026-12-06T05:05:00.000Z"),
				lastSeen: new Date("2026-12-06T05:05:00.000Z"),
			},
			// Dec 5 23:55 EST (2026-12-06T04:55:00Z) -> yesterday in NY
			{
				visitorHash: "est2",
				firstSeen: new Date("2026-12-06T04:55:00.000Z"),
				lastSeen: new Date("2026-12-06T04:55:00.000Z"),
			},
		]);

		const res = await request(app)
			.get("/api/admin/visits")
			.set("Authorization", `Bearer ${adminToken}`);

		expect(res.statusCode).toBe(200);
		expect(res.body.today).toBe(1);
		expect(res.body.total).toBe(2);
	});
});
