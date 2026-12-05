// server/config/testLogin.js
// The tester sign-in exists only on staging and local machines. Four locks keep it off the live
// site: it is mounted only when allowed here; the server refuses to start if it is switched on in
// production (or "local" on a Render server); staging needs a 24+ character secret and an
// allow-list; and the release check expects 404 live.
const crypto = require("crypto");

const norm = (v) => String(v || "").trim().toLowerCase();
const isOn = (v) => norm(v) === "true";
const appEnv = (env) => norm(env.APP_ENV);
const onRender = (env) => isOn(env.RENDER) || Boolean(String(env.RENDER_SERVICE_ID || "").trim());
const MIN_SECRET = 24;

const allowList = (env) =>
	String(env.TEST_LOGIN_ALLOWLIST || "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);

const testLoginAllowed = (env = process.env) => {
	if (!isOn(env.ENABLE_TEST_LOGIN)) return false;
	if (appEnv(env) === "staging") return true;
	return appEnv(env) === "local" && !onRender(env) && norm(env.NODE_ENV) !== "production";
};

function assertSafeTestLoginConfig(env = process.env) {
	if (!isOn(env.ENABLE_TEST_LOGIN)) return;
	if (appEnv(env) === "production" || (norm(env.NODE_ENV) === "production" && appEnv(env) !== "staging")) {
		throw new Error("Refusing to start: ENABLE_TEST_LOGIN=true is not allowed in production. Remove it.");
	}
	if (appEnv(env) === "local" && onRender(env)) {
		throw new Error("Refusing to start: APP_ENV=local is for your own computer, not a Render server.");
	}
	if (appEnv(env) === "staging") {
		const secret = String(env.TEST_LOGIN_SECRET || "").trim();
		if (!secret) {
			throw new Error("Refusing to start: ENABLE_TEST_LOGIN on staging needs TEST_LOGIN_SECRET and TEST_LOGIN_ALLOWLIST.");
		}
		if (secret.length < MIN_SECRET) {
			throw new Error(`Refusing to start: TEST_LOGIN_SECRET must be at least ${MIN_SECRET} characters.`);
		}
		if (allowList(env).length === 0) {
			throw new Error("Refusing to start: ENABLE_TEST_LOGIN on staging needs TEST_LOGIN_ALLOWLIST (tester emails).");
		}
	}
}

// Compares fixed-length digests, so neither the content nor the length of the secret leaks.
const sameSecret = (given, expected) => {
	if (typeof given !== "string" || !given || !expected) return false;
	const a = crypto.createHash("sha256").update(given).digest();
	const b = crypto.createHash("sha256").update(expected).digest();
	return crypto.timingSafeEqual(a, b);
};

// Whether this request may use the tester sign-in.
function checkTestLogin(env, { secret, email }) {
	if (!testLoginAllowed(env)) return false;
	if (typeof email !== "string" || !email.trim()) return false;
	const configuredSecret = String(env.TEST_LOGIN_SECRET || "").trim();
	const list = allowList(env);

	// Your own computer with nothing configured: anyone (it only runs locally).
	if (appEnv(env) === "local" && !configuredSecret && list.length === 0) return true;

	if (!sameSecret(secret, configuredSecret)) return false;
	return list.includes(email.trim().toLowerCase());
}

module.exports = { testLoginAllowed, assertSafeTestLoginConfig, checkTestLogin };
