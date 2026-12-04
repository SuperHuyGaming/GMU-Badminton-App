// server/utils/spamRules.js
// Pure matching rules for the clean-up report: no database, so they are unit-tested on their own.
const {
	CRYPTO_PATTERNS,
	NSFW_PATTERNS,
	BOT_NAME_PATTERNS,
	BOT_EMAIL_PATTERNS,
	OWN_HOSTS,
	LINK_SPAM_MIN,
} = require("../scripts/spamPatterns");

const compile = (sources) => sources.map((s) => new RegExp(s, "i"));
const CRYPTO = compile(CRYPTO_PATTERNS);
const NSFW = compile(NSFW_PATTERNS);
const BOT_NAMES = compile(BOT_NAME_PATTERNS);
const BOT_EMAILS = compile(BOT_EMAIL_PATTERNS);
const LINK_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

const anyMatch = (patterns, text) => typeof text === "string" && patterns.some((re) => re.test(text));

const matchCrypto = (text) => anyMatch(CRYPTO, text);
const matchNsfw = (text) => anyMatch(NSFW, text);

const hostOf = (link) => {
	const withScheme = /^https?:\/\//i.test(link) ? link : `http://${link}`;
	try {
		return new URL(withScheme).hostname.toLowerCase();
	} catch {
		return "";
	}
};
const isOwnHost = (host) => OWN_HOSTS.some((own) => host === own || host.endsWith(`.${own}`));

const countExternalLinks = (text) => {
	if (typeof text !== "string") return 0;
	return (text.match(LINK_RE) || []).filter((link) => !isOwnHost(hostOf(link))).length;
};

// Reasons for a piece of text (title, body or comment), each listed once.
const classifyText = (text) => {
	const reasons = [];
	if (matchCrypto(text)) reasons.push("crypto-spam");
	if (matchNsfw(text)) reasons.push("nsfw");
	if (countExternalLinks(text) >= LINK_SPAM_MIN) reasons.push("link-spam");
	return reasons;
};

// Which test or bot pattern an account matches, or null.
const botAccountReason = (author) => {
	if (!author) return null;
	const name = String(author.name || "").trim();
	const email = String(author.email || "").trim();
	if (name && BOT_NAMES.some((re) => re.test(name))) return `name "${name}"`;
	if (email && BOT_EMAILS.some((re) => re.test(email))) return "test email address";
	return null;
};

// Keyboard mash ("retfgb rgfbhn", "asdf qwer") or digits only ("11"). Real short or vowel-light
// names ("Ng", "Thanh Trinh", "Wynn") are left alone; anything flagged is for a person to review.
const isSuspiciousName = (rawName) => {
	const name = String(rawName || "").trim();
	if (!name) return false;
	if (/^[\d\s]+$/.test(name)) return true;
	const letters = name.toLowerCase().replace(/[^a-z]/g, "");
	if (letters.length >= 6) {
		const vowels = (letters.match(/[aeiouy]/g) || []).length;
		if (vowels / letters.length < 0.2) return true;
	}
	const tokens = name.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
	return tokens.length > 0 && tokens.every((t) => t.length >= 4 && KEYBOARD_ROWS.some((row) => row.includes(t)));
};

const classifyAuthor = (author) => {
	if (!author) return [];
	if (botAccountReason(author)) return ["bot-account"];
	if (isSuspiciousName(author.name)) return ["suspicious-name"];
	return [];
};

// "nolan.nguyen@utah.edu" -> "n***n@utah.edu": enough to recognise, never the full address.
const maskEmail = (email) => {
	const value = String(email || "");
	const at = value.indexOf("@");
	if (at < 1) return value ? "***" : "";
	const local = value.slice(0, at);
	const domain = value.slice(at);
	return local.length <= 2 ? `${local[0]}***${domain}` : `${local[0]}***${local[local.length - 1]}${domain}`;
};

module.exports = {
	matchCrypto,
	matchNsfw,
	countExternalLinks,
	classifyText,
	botAccountReason,
	isSuspiciousName,
	classifyAuthor,
	maskEmail,
};
