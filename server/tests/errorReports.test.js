const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/ErrorReport");

const ErrorReport = require("../models/ErrorReport");
const errorReportsRoutes = require("../routes/errorReports");
const { JWT_SECRET } = require("../config/jwtSecret");

const adminToken = jwt.sign({ userId: "660000000000000000000001", role: "admin" }, JWT_SECRET);
const userToken = jwt.sign({ userId: "660000000000000000000002", role: "user" }, JWT_SECRET);

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use("/api/error-reports", errorReportsRoutes);

let ipCounter = 1;
const nextIp = () => `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

function matchesFilter(doc, filter = {}) {
	for (const [key, cond] of Object.entries(filter)) {
		if (key === "$or") {
			if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
		} else if (cond && typeof cond === "object" && "$regex" in cond) {
			const re = new RegExp(cond.$regex, cond.$options || "");
			if (!re.test(String(doc[key] || ""))) return false;
		} else if (doc[key] !== cond) {
			return false;
		}
	}
	return true;
}

function projectDoc(doc, selectSpec) {
	if (!selectSpec) return { ...doc };
	const tokens = String(selectSpec).trim().split(/\s+/).filter(Boolean);
	if (tokens.every((t) => t.startsWith("-"))) {
		const copy = { ...doc };
		for (const t of tokens) delete copy[t.slice(1)];
		return copy;
	}
	const out = { _id: doc._id };
	for (const t of tokens) {
		if (t in doc) out[t] = doc[t];
	}
	return out;
}

function createStore(initialDocs = []) {
	const docs = initialDocs.map((d) => ({ ...d }));
	let idSeq = docs.length + 1;

	const makeId = () => `660000000000000000${String(idSeq++).padStart(6, "0")}`;

	ErrorReport.updateOne.mockImplementation(async (filter, update, options) => {
		let doc = docs.find((d) => d.fingerprint === filter.fingerprint);
		if (!doc && options?.upsert) {
			doc = {
				_id: makeId(),
				...(update.$setOnInsert || {}),
				...(update.$set || {}),
				count: update.$inc?.count || 0,
			};
			docs.push(doc);
			return { upsertedCount: 1, modifiedCount: 0 };
		}
		if (!doc) return { matchedCount: 0, modifiedCount: 0 };
		if (update.$set) Object.assign(doc, update.$set);
		if (update.$inc) {
			for (const [k, v] of Object.entries(update.$inc)) {
				doc[k] = (doc[k] || 0) + v;
			}
		}
		return { matchedCount: 1, modifiedCount: 1 };
	});

	ErrorReport.find.mockImplementation((filter = {}) => {
		let selectSpec = null;
		let sortSpec = null;
		let skipCount = 0;
		let limitCount = Infinity;

		const run = () => {
			let list = docs.filter((d) => matchesFilter(d, filter));
			if (sortSpec && sortSpec.lastSeen === -1) {
				list = [...list].sort((a, b) => new Date(b.lastSeen) - new Date(a.lastSeen));
			}
			list = list.slice(skipCount, skipCount + limitCount);
			return list.map((d) => projectDoc(d, selectSpec));
		};

		const q = {
			select: jest.fn((spec) => { selectSpec = spec; return q; }),
			sort: jest.fn((spec) => { sortSpec = spec; return q; }),
			skip: jest.fn((n) => { skipCount = n; return q; }),
			limit: jest.fn((n) => { limitCount = n; return q; }),
			lean: jest.fn(() => Promise.resolve(run())),
			then: (ok, bad) => Promise.resolve(run()).then(ok, bad),
		};
		return q;
	});

	ErrorReport.countDocuments.mockImplementation(async (filter = {}) => {
		return docs.filter((d) => matchesFilter(d, filter)).length;
	});

	ErrorReport.findById.mockImplementation((id) => {
		const found = docs.find((d) => d._id === id) || null;
		const copy = found ? { ...found } : null;
		return {
			lean: jest.fn(() => Promise.resolve(copy)),
			then: (ok, bad) => Promise.resolve(copy).then(ok, bad),
		};
	});

	ErrorReport.findByIdAndUpdate.mockImplementation((id, update) => {
		const found = docs.find((d) => d._id === id) || null;
		if (found && update?.$set) Object.assign(found, update.$set);
		const copy = found ? { ...found } : null;
		return {
			lean: jest.fn(() => Promise.resolve(copy)),
			then: (ok, bad) => Promise.resolve(copy).then(ok, bad),
		};
	});

	return { docs };
}

describe("POST /api/error-reports", () => {
	let store;

	beforeEach(() => {
		jest.resetAllMocks();
		store = createStore();
	});

	it("accepts a public error report signed out and answers 204 with no body", async () => {
		const res = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({
				message: "Cannot read properties of undefined",
				stack: "TypeError: Cannot read properties of undefined\n    at CourtCard (https://site.test/app.js:12:4)",
				page: "/courts",
				source: "render",
			});

		expect(res.status).toBe(204);
		expect(res.text).toBe("");
		expect(store.docs).toHaveLength(1);
		expect(store.docs[0]).toMatchObject({
			message: "Cannot read properties of undefined",
			page: "/courts",
			source: "render",
			count: 1,
			status: "open",
		});
	});

	it("rejects missing, blank, or non-string message with 400", async () => {
		for (const body of [{}, { message: "" }, { message: "   " }, { message: 123 }, { message: { $ne: "" } }]) {
			const res = await request(app)
				.post("/api/error-reports")
				.set("X-Forwarded-For", nextIp())
				.send(body);
			expect(res.status).toBe(400);
		}
		expect(store.docs).toHaveLength(0);
	});

	it("groups repeats with different ids/numbers into one record, separates different first frames, and reopens resolved reports", async () => {
		const res1 = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({
				message: "Post 660000000000000000000001 failed after 42 ms",
				stack: "Error: boom\n    at PostCard (https://site.test/app.js:10:2)\n    at List (https://site.test/app.js:50:1)",
				page: "/post/660000000000000000000001",
				source: "render",
			});
		expect(res1.status).toBe(204);
		expect(store.docs).toHaveLength(1);
		const firstSeen = store.docs[0].firstSeen;

		// Simulate an admin resolving the report
		store.docs[0].status = "resolved";

		const res2 = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({
				message: "Post 660000000000000000000099 failed after 999 ms",
				stack: "Error: boom\n    at PostCard (https://site.test/app.js:10:2)\n    at OtherParent (https://site.test/app.js:90:1)",
				page: "/post/660000000000000000000099",
				source: "render",
			});
		expect(res2.status).toBe(204);
		expect(store.docs).toHaveLength(1);
		expect(store.docs[0].count).toBe(2);
		expect(store.docs[0].status).toBe("open");
		expect(store.docs[0].firstSeen).toBe(firstSeen);

		// Different first stack frame produces a separate group
		const res3 = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({
				message: "Post 660000000000000000000099 failed after 999 ms",
				stack: "Error: boom\n    at DifferentComponent (https://site.test/app.js:77:8)",
				page: "/post/660000000000000000000099",
				source: "render",
			});
		expect(res3.status).toBe(204);
		expect(store.docs).toHaveLength(2);
	});

	it("stops saving new crashes once there are too many, but still counts known ones", async () => {
		createStore();
		ErrorReport.estimatedDocumentCount.mockResolvedValue(1000);
		ErrorReport.exists.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: "x" });
		ErrorReport.updateOne.mockClear();
		for (const saves of [0, 1]) {
			const res = await request(app).post("/api/error-reports").set("X-Forwarded-For", nextIp()).send({ message: "boom" });
			expect(res.status).toBe(204);
			expect(ErrorReport.updateOne).toHaveBeenCalledTimes(saves);
		}
		ErrorReport.estimatedDocumentCount.mockReset();
		ErrorReport.exists.mockReset();
	});

	it("retries once on a duplicate-key race error (E11000)", async () => {
		const origImpl = ErrorReport.updateOne.getMockImplementation();
		let failedOnce = false;
		ErrorReport.updateOne.mockImplementation(async (...args) => {
			if (!failedOnce) {
				failedOnce = true;
				const err = new Error("E11000 duplicate key error");
				err.code = 11000;
				throw err;
			}
			return origImpl(...args);
		});

		const res = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({ message: "Race crash", page: "/courts", source: "window" });

		expect(res.status).toBe(204);
		expect(ErrorReport.updateOne).toHaveBeenCalledTimes(2);
		expect(store.docs).toHaveLength(1);
	});

	it("scrubs secrets from URLs, JWTs, emails, 24-hex page ids, and ignores extra/non-string fields", async () => {
		const fakeJwt = jwt.sign({ userId: "660000000000000000000009" }, JWT_SECRET);
		const res = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.set("Authorization", `Bearer ${adminToken}`)
			.send({
				message: `Failed for sam.lee+1@gmu.edu on https://site.test/reset-password?token=supersecret#frag with ${fakeJwt}`,
				stack: `Error: oops\n    at reset (https://site.test/reset-password?code=secret999#hash)\n    at notify (email: bob@example.org, jwt: ${fakeJwt})`,
				page: "/users/6600000000000000000000ab/settings?token=mysecret#section",
				source: "promise",
				email: "should-not-be-stored@gmu.edu",
				name: "Sam Lee",
				ip: "1.2.3.4",
				token: fakeJwt,
				body: { secretField: "hunter2-secret" },
			});

		expect(res.status).toBe(204);
		expect(store.docs).toHaveLength(1);
		const saved = store.docs[0];
		const serialized = JSON.stringify(saved);

		expect(saved.page).toBe("/users/:id/settings");
		expect(serialized).not.toContain("supersecret");
		expect(serialized).not.toContain("#frag");
		expect(serialized).not.toContain("secret999");
		expect(serialized).not.toContain("#hash");
		expect(serialized).not.toContain("mysecret");
		expect(serialized).not.toContain("#section");
		expect(serialized).not.toContain("sam.lee+1@gmu.edu");
		expect(serialized).not.toContain("bob@example.org");
		expect(serialized).not.toContain(fakeJwt);
		expect(serialized).not.toContain("should-not-be-stored");
		expect(serialized).not.toContain("Sam Lee");
		expect(serialized).not.toContain("1.2.3.4");
		expect(serialized).not.toContain("hunter2-secret");
		expect(saved.message).toContain("https://site.test/reset-password");
		expect(saved.stack).toContain("https://site.test/reset-password");
		expect(Object.keys(saved).sort()).toEqual(
			["_id", "count", "fingerprint", "firstSeen", "lastSeen", "message", "page", "source", "stack", "status"].sort()
		);
	});

	it("caps field lengths and ignores non-string optional fields or unknown sources", async () => {
		const res = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({
				message: "m".repeat(500),
				stack: "s".repeat(6000),
				page: "/" + "p".repeat(500),
				source: "evil-source",
			});

		expect(res.status).toBe(204);
		expect(store.docs[0].message).toHaveLength(300);
		expect(store.docs[0].stack).toHaveLength(4000);
		expect(store.docs[0].page).toHaveLength(300);
		expect(store.docs[0].source).toBe("window");

		const res2 = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({
				message: "Non-string optionals",
				stack: { $ne: "x" },
				page: ["bad"],
				source: 42,
			});

		expect(res2.status).toBe(204);
		expect(store.docs[1].stack).toBe("");
		expect(store.docs[1].page).toBe("");
		expect(store.docs[1].source).toBe("window");
	});

	it("rate limits POST / to 20 requests per IP per 15 minutes", async () => {
		const ip = nextIp();
		for (let i = 0; i < 20; i++) {
			const res = await request(app)
				.post("/api/error-reports")
				.set("X-Forwarded-For", ip)
				.send({ message: `Crash ${i}`, page: "/home" });
			expect(res.status).toBe(204);
		}
		const blocked = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", ip)
			.send({ message: "Crash 21", page: "/home" });
		expect(blocked.status).toBe(429);

		const otherIp = await request(app)
			.post("/api/error-reports")
			.set("X-Forwarded-For", nextIp())
			.send({ message: "Crash from another IP", page: "/home" });
		expect(otherIp.status).toBe(204);
	});
});

describe("GET /api/error-reports/admin", () => {
	const sampleDocs = [
		{
			_id: "660000000000000000000101",
			fingerprint: "fp1",
			message: "Older open crash",
			stack: "Error: older\n at A (app.js:1:1)",
			page: "/courts",
			source: "render",
			count: 3,
			status: "open",
			firstSeen: new Date("2026-12-01T10:00:00Z"),
			lastSeen: new Date("2026-12-02T10:00:00Z"),
		},
		{
			_id: "660000000000000000000102",
			fingerprint: "fp2",
			message: "Newest open crash",
			stack: "Error: newest\n at B (app.js:2:2)",
			page: "/tournaments",
			source: "window",
			count: 40,
			status: "open",
			firstSeen: new Date("2026-12-03T10:00:00Z"),
			lastSeen: new Date("2026-12-08T10:00:00Z"),
		},
		{
			_id: "660000000000000000000103",
			fingerprint: "fp3",
			message: "Resolved crash",
			stack: "Error: fixed\n at C (app.js:3:3)",
			page: "/messages",
			source: "promise",
			count: 5,
			status: "resolved",
			firstSeen: new Date("2026-12-04T10:00:00Z"),
			lastSeen: new Date("2026-12-07T10:00:00Z"),
		},
	];

	beforeEach(() => {
		jest.resetAllMocks();
		createStore(sampleDocs);
	});

	it("requires admin authentication", async () => {
		expect((await request(app).get("/api/error-reports/admin")).status).toBe(401);
		expect(
			(await request(app).get("/api/error-reports/admin").set("Authorization", `Bearer ${userToken}`)).status
		).toBe(403);
	});

	it("returns newest lastSeen first without stack, supports status filter, search, and paging", async () => {
		const res = await request(app)
			.get("/api/error-reports/admin?status=open&page=1&limit=10")
			.set("Authorization", `Bearer ${adminToken}`);

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ total: 2, page: 1, limit: 10 });
		expect(res.body.items.map((i) => i.message)).toEqual(["Newest open crash", "Older open crash"]);
		expect(res.body.items[0].stack).toBeUndefined();
		expect(res.body.items[0].count).toBe(40);

		const resolvedRes = await request(app)
			.get("/api/error-reports/admin?status=resolved")
			.set("Authorization", `Bearer ${adminToken}`);
		expect(resolvedRes.status).toBe(200);
		expect(resolvedRes.body.items.map((i) => i.message)).toEqual(["Resolved crash"]);

		const searchRes = await request(app)
			.get("/api/error-reports/admin?q=tournaments")
			.set("Authorization", `Bearer ${adminToken}`);
		expect(searchRes.status).toBe(200);
		expect(searchRes.body.items.map((i) => i.message)).toEqual(["Newest open crash"]);
	});

	it("never passes query operators like ?status[$ne]= or ?q[$ne]= to Mongo", async () => {
		const res = await request(app)
			.get("/api/error-reports/admin?status[$ne]=resolved&q[$ne]=x")
			.set("Authorization", `Bearer ${adminToken}`);

		expect(res.status).toBe(200);
		expect(ErrorReport.find).toHaveBeenCalledWith({});
		expect(ErrorReport.countDocuments).toHaveBeenCalledWith({});
	});
});

describe("GET and PATCH /api/error-reports/admin/:id", () => {
	const existing = {
		_id: "660000000000000000000201",
		fingerprint: "fp-detail",
		message: "Crash on courts",
		stack: "Error: Crash on courts\n    at CourtList (https://site.test/app.js:12:3)",
		page: "/courts",
		source: "render",
		count: 12,
		status: "open",
		firstSeen: new Date("2026-12-01T10:00:00Z"),
		lastSeen: new Date("2026-12-08T10:00:00Z"),
	};

	beforeEach(() => {
		jest.resetAllMocks();
		createStore([existing]);
	});

	it("requires admin auth for GET and PATCH by id", async () => {
		expect((await request(app).get(`/api/error-reports/admin/${existing._id}`)).status).toBe(401);
		expect(
			(await request(app).get(`/api/error-reports/admin/${existing._id}`).set("Authorization", `Bearer ${userToken}`)).status
		).toBe(403);
		expect((await request(app).patch(`/api/error-reports/admin/${existing._id}`).send({ status: "resolved" })).status).toBe(401);
		expect(
			(
				await request(app)
					.patch(`/api/error-reports/admin/${existing._id}`)
					.set("Authorization", `Bearer ${userToken}`)
					.send({ status: "resolved" })
			).status
		).toBe(403);
	});

	it("returns one report with stack, 400 on invalid id, and 404 when missing", async () => {
		const okRes = await request(app)
			.get(`/api/error-reports/admin/${existing._id}`)
			.set("Authorization", `Bearer ${adminToken}`);
		expect(okRes.status).toBe(200);
		expect(okRes.body).toMatchObject({
			_id: existing._id,
			message: existing.message,
			stack: existing.stack,
			count: 12,
			status: "open",
		});

		expect(
			(await request(app).get("/api/error-reports/admin/not-an-id").set("Authorization", `Bearer ${adminToken}`)).status
		).toBe(400);
		expect(
			(
				await request(app)
					.get("/api/error-reports/admin/660000000000000000000999")
					.set("Authorization", `Bearer ${adminToken}`)
			).status
		).toBe(404);
	});

	it("updates status via PATCH, validates id and status, and rejects operators", async () => {
		const res1 = await request(app)
			.patch(`/api/error-reports/admin/${existing._id}`)
			.set("Authorization", `Bearer ${adminToken}`)
			.send({ status: "resolved" });
		expect(res1.status).toBe(200);
		expect(res1.body.status).toBe("resolved");

		const res2 = await request(app)
			.patch(`/api/error-reports/admin/${existing._id}`)
			.set("Authorization", `Bearer ${adminToken}`)
			.send({ status: "open" });
		expect(res2.status).toBe(200);
		expect(res2.body.status).toBe("open");

		for (const badBody of [{}, { status: "deleted" }, { status: { $ne: "open" } }]) {
			const bad = await request(app)
				.patch(`/api/error-reports/admin/${existing._id}`)
				.set("Authorization", `Bearer ${adminToken}`)
				.send(badBody);
			expect(bad.status).toBe(400);
		}

		expect(
			(
				await request(app)
					.patch("/api/error-reports/admin/bad-id")
					.set("Authorization", `Bearer ${adminToken}`)
					.send({ status: "resolved" })
			).status
		).toBe(400);

		expect(
			(
				await request(app)
					.patch("/api/error-reports/admin/660000000000000000000999")
					.set("Authorization", `Bearer ${adminToken}`)
					.send({ status: "resolved" })
			).status
		).toBe(404);
	});
});

describe("ErrorReport schema indexes", () => {
	it("defines unique fingerprint, status+lastSeen compound index, and 90-day TTL on lastSeen", () => {
		const ActualErrorReport = jest.requireActual("../models/ErrorReport");
		const indexes = ActualErrorReport.schema.indexes();

		expect(indexes).toEqual(
			expect.arrayContaining([
				[{ fingerprint: 1 }, expect.objectContaining({ unique: true })],
				[{ status: 1, lastSeen: -1 }, expect.any(Object)],
				[{ lastSeen: 1 }, expect.objectContaining({ expireAfterSeconds: 90 * 24 * 60 * 60 })],
			])
		);
	});
});
