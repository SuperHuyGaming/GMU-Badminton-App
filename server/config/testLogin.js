// server/config/testLogin.js
// The tester sign-in exists only on staging and local machines. Four locks keep it off the live
// site: it is mounted only when allowed here; the server refuses to start if it is switched on in
// production; staging needs a secret and an allow-list; and the release check expects 404 live.
const crypto = require("crypto");

const isOn = (v) => String(v || "").trim().toLowerCase() === "true";
const appEnv = (env) => String(env.APP_ENV || "").trim().toLowerCase();

const testLoginAllowed = (env = process.env) =>
	isOn(env.ENABLE_TEST_LOGIN) && (appEnv(env) === "staging" || appEnv(env) === "local");

function assertSafeTestLoginConfig(env = process.env) {
	if (!isOn(env.ENABLE_TEST_LOGIN)) return;
	if (appEnv(env) === "production" || (String(env.NODE_ENV) === "production" && appEnv(env) !== "staging")) {
		throw new Error("Refusing to start: ENABLE_TEST_LOGIN=true is not allowed in production. Remove it.");
	}
	if (appEnv(env) === "staging" && !String(env.TEST_LOGIN_SECRET || "").trim()) {
		throw new Error("Refusing to start: ENABLE_TEST_LOGIN on staging needs TEST_LOGIN_SECRET and TEST_LOGIN_ALLOWLIST.");
	}
}

const sameSecret = (a, b) => {
	const x = Buffer.from(String(a || ""));
	const y = Buffer.from(String(b || ""));
	return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

// Whether this request may use the tester sign-in.
function checkTestLogin(env, { secret, email }) {
	if (!testLoginAllowed(env)) return false;
	if (typeof email !== "string" || !email.trim()) return false;
	const configuredSecret = String(env.TEST_LOGIN_SECRET || "").trim();
	const list = String(env.TEST_LOGIN_ALLOWLIST || "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);

	// Local machines with nothing configured: anyone (it only runs on your computer).
	if (appEnv(env) === "local" && !configuredSecret && list.length === 0) return true;

	if (!sameSecret(secret, configuredSecret)) return false;
	return list.includes(email.trim().toLowerCase());
}

module.exports = { testLoginAllowed, assertSafeTestLoginConfig, checkTestLogin };
