#!/usr/bin/env node
// server/scripts/spam-report.js
// Step 1 of the clean-up (docs/CLEANUP_PLAN.md): FIND posts, comments and replies that look like
// bot/test content, crypto spam, not-safe-for-work content or link spam, and write a report for a
// person to review. READ-ONLY: it only reads. Nothing is changed, hidden or removed.
//
//   MONGO_URI="<your connection string>" node scripts/spam-report.js [--out <dir>] [--include-accounts]
//
// The connection string is read from the environment and never printed.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { botAccountReason, maskEmail } = require("../utils/spamRules");
const { scanForSpam, excerpt, isoDate } = require("../services/spamScan");

const parseArgs = (argv) => {
	const args = { out: null, includeAccounts: false };
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--out") args.out = argv[++i];
		else if (argv[i] === "--include-accounts") args.includeAccounts = true;
		else if (argv[i] === "--help" || argv[i] === "-h") args.help = true;
	}
	return args;
};

const csvCell = (value) => {
	const text = value === undefined || value === null ? "" : String(value);
	return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csvLine = (cells) => cells.map(csvCell).join(",");

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		console.log("Usage: MONGO_URI=... node scripts/spam-report.js [--out <dir>] [--include-accounts]");
		return 0;
	}
	const uri = process.env.MONGO_URI;
	if (!uri) {
		console.error("MONGO_URI is not set. Set it in this terminal only, then run again. Nothing was read.");
		return 1;
	}

	const outDir = path.resolve(args.out || `spam-report-${new Date().toISOString().slice(0, 10)}`);
	fs.mkdirSync(outDir, { recursive: true });

	// autoIndex/autoCreate off: connecting must not build indexes or create collections on production.
	await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
	const User = require("../models/User");
	const Post = require("../models/Post");
	const Reply = require("../models/Reply");

	const { items, accounts: candidateAccounts, skippedDeleted: alreadyHidden } = await scanForSpam({
		User,
		Post,
		Reply,
	});

	const users = new Map();
	for (const u of await User.find({}, "name email createdAt role").lean()) {
		users.set(String(u._id), u);
	}

	const rows = [];
	const accountHits = new Map(); // author id -> { author, reasons, items }

	for (const item of items) {
		const author = item.authorId ? users.get(item.authorId) : item.authorName ? { name: item.authorName } : null;
		const parentPostId = item.kind === "post" ? "" : item.postId;
		rows.push({
			kind: item.kind,
			id: item.id,
			parentPostId,
			createdAt: item.createdAt,
			authorName: item.authorName,
			authorId: item.authorId,
			authorEmail: maskEmail(author?.email),
			reasons: item.reasons,
			excerpt: item.excerpt,
			visibility: item.visibility,
			status: item.status,
		});
		const key = item.authorId || `name:${item.authorName}`;
		const hit = accountHits.get(key) || { author, authorId: item.authorId, reasons: new Set(), items: 0 };
		item.reasons.forEach((r) => hit.reasons.add(r));
		hit.items += 1;
		accountHits.set(key, hit);
	}

	const header = ["kind", "id", "parentPostId", "createdAt", "authorName", "authorId", "authorEmail", "reasons", "excerpt", "visibility", "status"];
	fs.writeFileSync(
		path.join(outDir, "flagged-content.csv"),
		[csvLine(header), ...rows.map((r) => csvLine([r.kind, r.id, r.parentPostId, r.createdAt, r.authorName, r.authorId, r.authorEmail, r.reasons.join(" "), r.excerpt, r.visibility, r.status]))].join("\n") + "\n"
	);

	const reasonCounts = {};
	const kindCounts = {};
	for (const r of rows) {
		kindCounts[r.kind] = (kindCounts[r.kind] || 0) + 1;
		for (const reason of r.reasons) reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
	}

	const accounts = [...accountHits.values()].sort((a, b) => b.items - a.items);
	const summary = [
		`# Spam report (${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC)`,
		"",
		"Read-only: nothing in the database was changed. Review `flagged-content.csv`, delete the rows that should STAY, and send back the rest.",
		"",
		`- Flagged items: ${rows.length} (${Object.entries(kindCounts).map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`).join(", ") || "none"})`,
		`- Posts already removed and skipped: ${alreadyHidden}`,
		"",
		"## By reason",
		"",
		"| Reason | Items |",
		"| --- | --- |",
		...Object.entries(reasonCounts).sort((a, b) => b[1] - a[1]).map(([reason, n]) => `| ${reason} | ${n} |`),
		"",
		"## Authors of flagged items",
		"",
		"| Name | Account id | Email (masked) | Reasons | Items |",
		"| --- | --- | --- | --- | --- |",
		...accounts.map((a) => `| ${a.author?.name || ""} | ${a.authorId} | ${maskEmail(a.author?.email)} | ${[...a.reasons].join(", ")} | ${a.items} |`),
		"",
	];
	fs.writeFileSync(path.join(outDir, "summary.md"), summary.join("\n"));

	if (args.includeAccounts) {
		const candidates = candidateAccounts.map((acc) => {
			const u = users.get(acc.id) || { _id: acc.id, name: acc.name, createdAt: acc.createdAt };
			return { u, reasons: acc.reasons, detail: botAccountReason(u) || "" };
		});
		fs.writeFileSync(
			path.join(outDir, "candidate-accounts.csv"),
			[
				csvLine(["accountId", "name", "emailMasked", "createdAt", "role", "reasons", "detail"]),
				...candidates.map(({ u, reasons, detail }) => csvLine([String(u._id), u.name, maskEmail(u.email), isoDate(u.createdAt), u.role, reasons.join(" "), detail])),
			].join("\n") + "\n"
		);
	}

	console.log(`Report written to ${outDir}`);
	console.log(`Flagged items: ${rows.length}. Already removed posts skipped: ${alreadyHidden}.`);
	return 0;
}

if (require.main === module) {
	main()
		.then(async (code) => {
			await mongoose.disconnect().catch(() => {});
			process.exit(code);
		})
		.catch(async (err) => {
			console.error("Report failed:", err?.message || err);
			await mongoose.disconnect().catch(() => {});
			process.exit(1);
		});
}

module.exports = { parseArgs, csvLine, excerpt };
