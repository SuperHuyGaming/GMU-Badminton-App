// server/routes/visits.js
const express = require("express");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const SiteVisit = require("../models/SiteVisit");
const { JWT_SECRET } = require("../config/jwtSecret");

const router = express.Router();

const ALLOWED_ORIGIN = "https://gmubadmintonschedule.bentruong.dev";
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Known bots, headless browsers, preview scrapers, HTTP libraries, AI crawlers, and cloud/CI fetchers.
// Tested against real iPhone, Android, Chrome, Firefox, Edge, Samsung, Instagram, and Facebook UAs.
const BOT_UA_RE = new RegExp(
	[
		"bot",
		"crawl",
		"spider",
		"slurp",
		"headless",
		"puppeteer",
		"playwright",
		"selenium",
		"phantom",
		"lighthouse",
		"pagespeed",
		"pingdom",
		"uptime",
		"monitor",
		"preview",
		"facebookexternalhit",
		"whatsapp",
		"python",
		"curl",
		"wget",
		"axios",
		"\\bnode(?:js)?\\b",
		"go-http",
		"java/",
		"okhttp",
		"scrapy",
		"gptbot",
		"claude",
		"anthropic",
		"perplexity",
		"bytespider",
		// Additional HTTP libraries and cloud/CI fetchers
		"undici",
		"got/",
		"httpie",
		"libwww-perl",
		"lwp-",
		"php/",
		"\\bruby\\b",
		"aiohttp",
		"httpx",
		"urllib",
		"postman",
		"insomnia",
		"apache-httpclient",
		"httpclient",
		"guzzlehttp",
		"faraday",
		"mechanize",
		"deno/",
		"bun/",
		"github-actions",
		"gitlab",
		"circleci",
		"jenkins",
		"travis",
		"vercel",
		"cloudflare",
		"aws-sdk",
		"aws-lambda",
		"amazon-cloudfront",
		"google-cloud",
		"appengine",
		"azure-functions",
		"datadog",
		"newrelic",
		"statuscake",
		"betterstack",
		"checkly",
		"synthetic",
		"kube-probe",
		"render-health",
		"fly-",
		"meta-externalagent",
		"chatgpt-user",
		"oai-searchbot",
		"yandex",
		"censys",
		"shodan",
		"zgrab",
		"masscan",
		"nuclei",
		"nikto",
		"sqlmap",
		"nmap",
	].join("|"),
	"i"
);

const NEW_VISITOR_CAP_PER_HOUR = 60;
const NEW_VISITOR_WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_IPS = 5000;

// In-memory only: tracks timestamps of newly inserted visitor rows per IP for the last hour.
// Campus Wi-Fi shares IPs, so the cap is generous for real students while blocking scripts.
const newVisitorsByIp = new Map();

const visitsLimiter = rateLimit({
	windowMs: 60 * 1000,
	max: 300,
	standardHeaders: false,
	legacyHeaders: false,
	skip: (req) => req.method === "OPTIONS" || process.env.NODE_ENV === "test",
	handler: (_req, res) => res.status(204).end(),
});

function isBotUserAgent(ua) {
	if (typeof ua !== "string" || !ua.trim()) return true;
	return BOT_UA_RE.test(ua);
}

function hashVisitor(visitor) {
	return crypto.createHash("sha256").update(visitor.toLowerCase()).digest("hex");
}

// "guest" (no token), "member", "admin", or "invalid" (for example an expired token).
function requester(req) {
	const authHeader = req.header("Authorization");
	if (!authHeader || typeof authHeader !== "string") return "guest";
	const match = authHeader.match(/^Bearer\s+(.+)$/i);
	if (!match) return "guest";
	try {
		const decoded = jwt.verify(match[1].trim(), JWT_SECRET);
		return decoded && decoded.role === "admin" ? "admin" : "member";
	} catch {
		return "invalid";
	}
}

function getClientIp(req) {
	return req.ip || req.socket?.remoteAddress || "unknown";
}

function allowNewVisitorForIp(ip, nowMs) {
	const cutoff = nowMs - NEW_VISITOR_WINDOW_MS;

	if (newVisitorsByIp.size > MAX_TRACKED_IPS) {
		for (const [key, timestamps] of newVisitorsByIp.entries()) {
			const kept = timestamps.filter((ts) => ts > cutoff);
			if (kept.length === 0) {
				newVisitorsByIp.delete(key);
			} else {
				newVisitorsByIp.set(key, kept);
			}
		}
		if (newVisitorsByIp.size > MAX_TRACKED_IPS) {
			const oldestKey = newVisitorsByIp.keys().next().value;
			if (oldestKey !== undefined) newVisitorsByIp.delete(oldestKey);
		}
	}

	const existing = newVisitorsByIp.get(ip) || [];
	const recent = existing.filter((ts) => ts > cutoff);
	if (recent.length >= NEW_VISITOR_CAP_PER_HOUR) {
		newVisitorsByIp.set(ip, recent);
		return false;
	}

	recent.push(nowMs);
	newVisitorsByIp.set(ip, recent);
	return true;
}

router.post("/", visitsLimiter, async (req, res) => {
	try {
		const origin = req.get("origin");
		if (origin !== ALLOWED_ORIGIN) {
			return res.status(204).end();
		}

		const visitor = req.body && req.body.visitor;
		if (typeof visitor !== "string" || !UUID_V4_RE.test(visitor)) {
			return res.status(204).end();
		}

		const userAgent = req.get("user-agent");
		if (isBotUserAgent(userAgent)) {
			return res.status(204).end();
		}

		const visitorHash = hashVisitor(visitor);

		// An expired token could belong to an admin, so it is never counted.
		const who = requester(req);
		if (who === "invalid") {
			return res.status(204).end();
		}
		if (who === "admin") {
			await SiteVisit.deleteOne({ visitorHash });
			return res.status(204).end();
		}

		const now = new Date();
		const updated = await SiteVisit.findOneAndUpdate(
			{ visitorHash },
			{ $set: { lastSeen: now } },
			{ new: true }
		);
		if (updated) {
			return res.status(204).end();
		}

		if (!allowNewVisitorForIp(getClientIp(req), now.getTime())) {
			return res.status(204).end();
		}

		try {
			await SiteVisit.create({ visitorHash, firstSeen: now, lastSeen: now });
		} catch (err) {
			if (err && err.code === 11000) {
				await SiteVisit.updateOne({ visitorHash }, { $set: { lastSeen: now } });
			} else {
				throw err;
			}
		}
	} catch (err) {
		console.error("[visits] failed to record visit:", err?.message || err);
	}

	return res.status(204).end();
});

router._isBotUserAgent = isBotUserAgent;
router._hashVisitor = hashVisitor;
router._NEW_VISITOR_CAP_PER_HOUR = NEW_VISITOR_CAP_PER_HOUR;
router._resetNewVisitorCap = () => newVisitorsByIp.clear();

module.exports = router;
