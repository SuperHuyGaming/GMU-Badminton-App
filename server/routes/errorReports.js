// server/routes/errorReports.js
const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");
const rateLimit = require("express-rate-limit");
const ErrorReport = require("../models/ErrorReport");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");
const { readPage, readSearch } = require("../utils/listQuery");

const router = express.Router();

const MOST_REPORTS = 1000;
const VALID_STATUSES = ["open", "resolved"];
const LIST_FIELDS = "message page source count status firstSeen lastSeen";

const reportLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 20,
	standardHeaders: true,
	legacyHeaders: false,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many error reports. Please try again later." },
});

const VALID_SOURCES = ["render", "window", "promise"];
const HEX24_RE = /\b[0-9a-f]{24}\b/gi;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const NUMBER_RE = /\b\d+(?:\.\d+)?\b/g;
const ABS_URL_SECRET_RE = /(https?:\/\/[^\s?#)'"<>]+)[?#][^\s)'"<>]*/gi;
const REL_URL_SECRET_RE = /(^|[\s('"<>])(\/[^\s?#)'"<>]*)[?#][^\s)'"<>]*/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}=*/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/-]{10,}=*/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

function scrubText(raw, maxLen, preCap) {
	if (typeof raw !== "string") return "";
	const bounded = raw.trim().slice(0, preCap);
	if (!bounded) return "";
	return bounded
		.replace(ABS_URL_SECRET_RE, "$1")
		.replace(REL_URL_SECRET_RE, "$1$2")
		.replace(JWT_RE, "[redacted]")
		.replace(BEARER_RE, "Bearer [redacted]")
		.replace(EMAIL_RE, "[redacted]")
		.slice(0, maxLen)
		.trim();
}

function normalizePage(raw) {
	if (typeof raw !== "string") return "";
	let page = raw.trim().slice(0, 2000);
	if (!page) return "";
	if (/^https?:\/\//i.test(page)) {
		try {
			page = new URL(page).pathname || "/";
		} catch {
			page = page.split(/[?#]/)[0];
		}
	} else {
		page = page.split(/[?#]/)[0];
	}
	return scrubText(page, 300, 2000).replace(HEX24_RE, ":id").slice(0, 300);
}

function normalizeMessageForFingerprint(message) {
	return message
		.replace(UUID_RE, "<id>")
		.replace(HEX24_RE, "<id>")
		.replace(NUMBER_RE, "<n>")
		.replace(/\s+/g, " ")
		.trim();
}

function firstStackFrame(stack) {
	if (!stack) return "";
	const lines = stack
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	if (lines.length === 0) return "";
	const frame = lines.find((line) => /^at\s+/i.test(line) || /@\S+/.test(line));
	return frame || lines[0];
}

function buildFingerprint(message, stack, page) {
	const key = `${normalizeMessageForFingerprint(message)}\n${firstStackFrame(stack)}\n${page}`;
	return crypto.createHash("sha256").update(key).digest("hex");
}

router.post("/", reportLimiter, async (req, res) => {
	try {
		const rawMessage = req.body?.message;
		if (typeof rawMessage !== "string" || !rawMessage.trim()) {
			return res.status(400).json({ message: "Error message is required." });
		}

		const message = scrubText(rawMessage, 300, 2000);
		if (!message) {
			return res.status(400).json({ message: "Error message is required." });
		}
		const stack = scrubText(req.body?.stack, 4000, 8000);
		const page = normalizePage(req.body?.page);
		const source = typeof req.body?.source === "string" && VALID_SOURCES.includes(req.body.source)
			? req.body.source
			: "window";

		const fingerprint = buildFingerprint(message, stack, page);
		// Anyone can send these, so they may not fill the database. Known crashes still count up.
		if ((await ErrorReport.estimatedDocumentCount()) >= MOST_REPORTS && !(await ErrorReport.exists({ fingerprint }))) {
			return res.status(204).end();
		}
		const now = new Date();
		const update = {
			$inc: { count: 1 },
			$set: { lastSeen: now, status: "open" },
			$setOnInsert: {
				fingerprint,
				message,
				stack,
				page,
				source,
				firstSeen: now,
			},
		};

		try {
			await ErrorReport.updateOne({ fingerprint }, update, { upsert: true });
		} catch (err) {
			if (err && err.code === 11000) {
				await ErrorReport.updateOne({ fingerprint }, update, { upsert: true });
			} else {
				throw err;
			}
		}

		return res.status(204).end();
	} catch (err) {
		console.error("[errorReports] failed to record report:", err?.message || err);
		return res.status(500).json({ message: "Could not record error report." });
	}
});

router.get("/admin", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		const { page, limit, skip } = readPage(req.query);
		const query = {};

		if (typeof req.query.status === "string" && VALID_STATUSES.includes(req.query.status)) {
			query.status = req.query.status;
		}

		const search = readSearch(req.query.q);
		if (search) {
			query.$or = [{ message: search }, { page: search }];
		}

		const [items, total] = await Promise.all([
			ErrorReport.find(query)
				.select(LIST_FIELDS)
				.sort({ lastSeen: -1, _id: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			ErrorReport.countDocuments(query),
		]);

		return res.json({ items, total, page, limit });
	} catch (err) {
		console.error("[errorReports] failed to list reports:", err?.message || err);
		return res.status(500).json({ message: "Could not load error reports." });
	}
});

router.get("/admin/:id", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid error report ID." });
		}

		const report = await ErrorReport.findById(id).lean();
		if (!report) {
			return res.status(404).json({ message: "Error report not found." });
		}

		return res.json(report);
	} catch (err) {
		console.error("[errorReports] failed to load report:", err?.message || err);
		return res.status(500).json({ message: "Could not load error report." });
	}
});

router.patch("/admin/:id", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid error report ID." });
		}

		const status = req.body?.status;
		if (typeof status !== "string" || !VALID_STATUSES.includes(status)) {
			return res.status(400).json({ message: "Status must be 'open' or 'resolved'." });
		}

		const updated = await ErrorReport.findByIdAndUpdate(
			id,
			{ $set: { status } },
			{ new: true }
		).lean();
		if (!updated) {
			return res.status(404).json({ message: "Error report not found." });
		}

		return res.json(updated);
	} catch (err) {
		console.error("[errorReports] failed to update report:", err?.message || err);
		return res.status(500).json({ message: "Could not update error report." });
	}
});

module.exports = router;
