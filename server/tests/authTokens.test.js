const crypto = require("crypto");

jest.mock("../models/AuthToken", () => ({
	create: jest.fn(),
	updateMany: jest.fn(),
	findOneAndUpdate: jest.fn(),
	findOne: jest.fn(),
	countDocuments: jest.fn(),
}));

const AuthToken = require("../models/AuthToken");
const { hashToken, issueToken, consumeToken, countRecentTokens, ownerOf } = require("../services/authTokens");

const USER = "660000000000000000000001";
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

describe("one-time auth tokens (password reset and email verification)", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		AuthToken.create.mockResolvedValue({});
		AuthToken.updateMany.mockResolvedValue({});
	});

	it("hashes a token with SHA-256", () => {
		expect(hashToken("abc")).toBe(sha256("abc"));
	});

	it("issues a long random token, stores only its hash, and sets the expiry", async () => {
		const before = Date.now();
		const { token, expiresAt } = await issueToken({ userId: USER, type: "reset", ttlMs: 30 * 60 * 1000 });

		expect(token).toMatch(/^[a-f0-9]{64}$/); // 32 random bytes
		const stored = AuthToken.create.mock.calls[0][0];
		expect(stored).toMatchObject({ userId: USER, type: "reset", tokenHash: sha256(token) });
		expect(JSON.stringify(stored)).not.toContain(token); // the raw token is never stored
		expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + 30 * 60 * 1000);
		expect(expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 60 * 1000);
	});

	it("retires the user's earlier unused links of the same type, so only the newest works", async () => {
		await issueToken({ userId: USER, type: "verify", ttlMs: 1000 });
		const [filter, update] = AuthToken.updateMany.mock.calls[0];
		expect(filter).toEqual({ userId: USER, type: "verify", usedAt: null });
		expect(update.$set.usedAt).toBeInstanceOf(Date);
	});

	it("tells whose link it is, also after it was used", async () => {
		AuthToken.findOne.mockResolvedValueOnce({ userId: USER }).mockResolvedValueOnce(null);
		expect(await ownerOf({ token: "abc", type: "verify" })).toBe(USER);
		expect(AuthToken.findOne).toHaveBeenCalledWith({ tokenHash: sha256("abc"), type: "verify" });
		expect(await ownerOf({ token: "abc", type: "verify" })).toBeNull();
		expect(await ownerOf({ token: { $ne: "" }, type: "verify" })).toBeNull();
	});

	it("gives two calls two different tokens", async () => {
		const a = await issueToken({ userId: USER, type: "reset", ttlMs: 1000 });
		const b = await issueToken({ userId: USER, type: "reset", ttlMs: 1000 });
		expect(a.token).not.toBe(b.token);
	});

	it("consumes a token atomically: unused, unexpired, right type, marked used in the same step", async () => {
		AuthToken.findOneAndUpdate.mockResolvedValue({ userId: USER });
		const userId = await consumeToken({ token: "raw-token", type: "reset" });

		expect(userId).toBe(USER);
		const [filter, update] = AuthToken.findOneAndUpdate.mock.calls[0];
		expect(filter.tokenHash).toBe(sha256("raw-token"));
		expect(filter.type).toBe("reset");
		expect(filter.usedAt).toBeNull();
		expect(filter.expiresAt.$gt).toBeInstanceOf(Date);
		expect(update.$set.usedAt).toBeInstanceOf(Date);
	});

	it("returns null for a used, expired, wrong-type or unknown token", async () => {
		AuthToken.findOneAndUpdate.mockResolvedValue(null);
		expect(await consumeToken({ token: "raw-token", type: "reset" })).toBeNull();
	});

	it("returns null without touching the database for a missing or non-string token", async () => {
		expect(await consumeToken({ token: undefined, type: "reset" })).toBeNull();
		expect(await consumeToken({ token: { $ne: null }, type: "reset" })).toBeNull();
		expect(AuthToken.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it("counts the tokens a user was sent in a recent window (for the 3-per-hour limit)", async () => {
		AuthToken.countDocuments.mockResolvedValue(2);
		const n = await countRecentTokens({ userId: USER, type: "reset", windowMs: 60 * 60 * 1000 });
		expect(n).toBe(2);
		const filter = AuthToken.countDocuments.mock.calls[0][0];
		expect(filter).toMatchObject({ userId: USER, type: "reset" });
		expect(filter.createdAt.$gt).toBeInstanceOf(Date);
	});
});
