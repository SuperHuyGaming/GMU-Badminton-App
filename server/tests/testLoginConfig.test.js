const { testLoginAllowed, assertSafeTestLoginConfig, checkTestLogin } = require("../config/testLogin");

describe("tester sign-in switch", () => {
	it("is off unless APP_ENV is staging or local AND ENABLE_TEST_LOGIN=true", () => {
		expect(testLoginAllowed({})).toBe(false);
		expect(testLoginAllowed({ ENABLE_TEST_LOGIN: "true" })).toBe(false); // APP_ENV missing
		expect(testLoginAllowed({ APP_ENV: "staging" })).toBe(false);
		expect(testLoginAllowed({ APP_ENV: "production", ENABLE_TEST_LOGIN: "true" })).toBe(false);
		expect(testLoginAllowed({ APP_ENV: "staging", ENABLE_TEST_LOGIN: "true" })).toBe(true);
		expect(testLoginAllowed({ APP_ENV: "local", ENABLE_TEST_LOGIN: "true" })).toBe(true);
	});

	it("stops the server from starting if production and ENABLE_TEST_LOGIN are set together", () => {
		expect(() => assertSafeTestLoginConfig({ APP_ENV: "production", ENABLE_TEST_LOGIN: "true" })).toThrow(/ENABLE_TEST_LOGIN/);
		expect(() => assertSafeTestLoginConfig({ NODE_ENV: "production", ENABLE_TEST_LOGIN: "true" })).toThrow(/ENABLE_TEST_LOGIN/);
		expect(() => assertSafeTestLoginConfig({ APP_ENV: "staging", ENABLE_TEST_LOGIN: "true", TEST_LOGIN_SECRET: "s" })).not.toThrow();
		expect(() => assertSafeTestLoginConfig({ APP_ENV: "production" })).not.toThrow();
	});

	it("on staging, refuses to start without a secret and an allow-list", () => {
		expect(() => assertSafeTestLoginConfig({ APP_ENV: "staging", ENABLE_TEST_LOGIN: "true" })).toThrow(/TEST_LOGIN_SECRET/);
	});
});

describe("checkTestLogin (who may use it)", () => {
	const staging = { APP_ENV: "staging", ENABLE_TEST_LOGIN: "true", TEST_LOGIN_SECRET: "letmein-123", TEST_LOGIN_ALLOWLIST: "tester@gmu.edu, Qa@Example.com" };

	it("on staging needs the right secret and an allow-listed email (any capitals)", () => {
		expect(checkTestLogin(staging, { secret: "letmein-123", email: "tester@gmu.edu" })).toBe(true);
		expect(checkTestLogin(staging, { secret: "letmein-123", email: "qa@example.com" })).toBe(true);
		expect(checkTestLogin(staging, { secret: "wrong", email: "tester@gmu.edu" })).toBe(false);
		expect(checkTestLogin(staging, { secret: "letmein-123", email: "stranger@gmu.edu" })).toBe(false);
		expect(checkTestLogin(staging, { secret: undefined, email: "tester@gmu.edu" })).toBe(false);
	});

	it("is always refused when the switch is off", () => {
		expect(checkTestLogin({ ...staging, APP_ENV: "production" }, { secret: "letmein-123", email: "tester@gmu.edu" })).toBe(false);
	});

	it("locally, with no secret or list configured, lets any email in", () => {
		expect(checkTestLogin({ APP_ENV: "local", ENABLE_TEST_LOGIN: "true" }, { email: "anyone@example.com" })).toBe(true);
	});
});
