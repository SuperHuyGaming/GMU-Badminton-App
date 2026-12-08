// What every request goes through in the real app, and the one door that opens without signing in.
jest.mock("natural", () => ({ BayesClassifier: jest.fn(() => ({ addDocument: jest.fn(), train: jest.fn(), classify: jest.fn(() => "ham") })) }));
jest.mock("../utils/kafkaConsumer", () => ({ ...jest.requireActual("../utils/kafkaConsumer"), handleMessage: jest.fn() }));

const request = require("supertest");
const { handleMessage } = require("../utils/kafkaConsumer");
const { app } = require("../server");

const SECRET = "a-long-local-test-secret";
const before = process.env.SCRAPER_SECRET;
const ingest = (secret, body = { tournamentName: "Fall Open" }) => {
	const req = request(app).post("/api/admin/tournaments/ingest");
	return (secret === undefined ? req : req.set("x-scraper-secret", secret)).send(body);
};

beforeEach(() => {
	handleMessage.mockReset().mockResolvedValue({ _id: "t1" });
	process.env.SCRAPER_SECRET = SECRET;
});

afterAll(() => {
	if (before === undefined) delete process.env.SCRAPER_SECRET;
	else process.env.SCRAPER_SECRET = before;
});

describe("tournament import", () => {
	it("works with the right secret", async () => {
		expect((await ingest(SECRET)).status).toBe(200);
		expect(handleMessage).toHaveBeenCalledTimes(1);
	});

	it.each([[undefined], [""], ["wrong"], [`${SECRET}x`]])("refuses the secret %p", async (secret) => {
		expect((await ingest(secret)).status).toBe(401);
		expect(handleMessage).not.toHaveBeenCalled();
	});

	it.each([[undefined], [""]])("is closed when the server's secret is %p", async (configured) => {
		if (configured === undefined) delete process.env.SCRAPER_SECRET;
		else process.env.SCRAPER_SECRET = configured;
		for (const secret of [undefined, "", "undefined", SECRET]) expect((await ingest(secret)).status).toBe(401);
		expect(handleMessage).not.toHaveBeenCalled();
	});

	it("does not tell the caller about server errors", async () => {
		handleMessage.mockRejectedValue(new Error("db password is hunter2"));
		const res = await ingest(SECRET);
		expect(res.status).toBe(500);
		expect(res.text).not.toContain("hunter2");
	});
});

describe("database operators in what people send", () => {
	const received = async (send) => {
		await send(request(app).post("/api/admin/tournaments/ingest").set("x-scraper-secret", SECRET));
		return JSON.parse(handleMessage.mock.calls[0][0].message.value);
	};

	it("are removed from JSON, at any depth, and ordinary text is kept", async () => {
		const body = await received((req) => req.send({ name: "Costs $50. Really.", a: { $ne: 1, ok: 1 }, list: [{ $where: "x", ok: 2 }], "role.admin": true }));
		expect(body).toEqual({ name: "Costs $50. Really.", a: { ok: 1 }, list: [{ ok: 2 }] });
	});

	it("are removed from form posts", async () => {
		expect(await received((req) => req.type("form").send("name=Ann&email[$ne]=x"))).toEqual({ name: "Ann", email: {} });
	});
});
