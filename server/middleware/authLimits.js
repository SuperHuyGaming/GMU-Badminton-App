// How often the sign-in routes may be used. Many students share one campus address, so the limits per
// address leave room for a whole club signing up in one evening; the tight ones count per account.
const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");
const { perUserKey } = require("../utils/perUserKey");

const limit = (max, options = {}) => rateLimit({
	windowMs: 15 * 60 * 1000,
	max,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many attempts. Please try again in 15 minutes." },
	...options,
});

const typedEmail = (req) => String(req.body?.email || "").trim().toLowerCase().slice(0, 254);

// Signing in: wrong tries only. The account's own limit comes first: tries it already refused must not use up
// the ones left for everyone else on the same address.
const loginLimits = [
	limit(10, { skipSuccessfulRequests: true, keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${typedEmail(req)}` }),
	limit(100, { skipSuccessfulRequests: true }),
];
const googleLimiter = limit(100, { skipSuccessfulRequests: true });
const registerLimiter = limit(60);
// Reset links also stop at 3 an hour per account (EMAILS_PER_HOUR).
const forgotLimiter = limit(30);
// Opening an emailed link.
const linkLimiter = limit(60);
// Passwords and deletion, for a signed-in member: wrong tries only. Use after authMiddleware.
const accountLimiter = limit(10, { skipSuccessfulRequests: true, keyGenerator: perUserKey });
// "Resend the confirmation link": one member can't flood a mailbox.
const verifySendLimiter = limit(5, {
	keyGenerator: (req) => `verify-send:${req.user?.userId || ""}`,
	message: { message: "Please wait before asking for another link." },
});
const refreshLimiter = limit(1000);

module.exports = { loginLimits, googleLimiter, registerLimiter, forgotLimiter, linkLimiter, accountLimiter, verifySendLimiter, refreshLimiter };
