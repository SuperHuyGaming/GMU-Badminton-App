// server/scripts/spamPatterns.js
// Word lists for the clean-up report (server/scripts/spam-report.js). Kept short and factual:
// enough to find candidates for a human to review, never to remove anything on its own.

// Crypto and money-scam spam. Each entry is a regular expression source, matched case-insensitively
// on word boundaries. "wallet" alone is NOT here: "I lost my wallet at the gym" is a real post.
const CRYPTO_PATTERNS = [
	"\\b(?:bitcoin|btc|ethereum|usdt|tether|binance|dogecoin|solana|altcoins?)\\b",
	"\\bcrypto(?:currency|currencies)?\\b",
	"\\b(?:sell|buy|selling|buying)\\s+(?:bitcoin|btc|crypto|usdt|eth)\\b",
	"\\b(?:send|deposit)\\b[^.!?]{0,40}\\bwallet\\b",
	"\\bguaranteed\\s+(?:profits?|returns?|income)\\b",
	"\\bdouble\\s+your\\s+(?:money|investment|deposit)\\b",
	"\\binvestment\\s+opportunit(?:y|ies)\\b",
	"\\bearn\\s+\\$?\\d[\\d,]*\\s*(?:per|a|each)\\s+(?:day|week|hour)\\b",
	"\\b(?:forex|trading\\s+signals?)\\b",
	"\\b(?:dm|message|text|contact|reach)\\s+me\\s+on\\s+(?:telegram|whatsapp)\\b",
	"\\b(?:t\\.me|wa\\.me)\\/",
];

// Not-safe-for-work words. "cock" is deliberately absent: "shuttle cock" is a badminton term.
const NSFW_PATTERNS = [
	"\\b(?:porn|porno|pornhub|xxx|nsfw)\\b",
	"\\b(?:nude|nudes|naked)\\b",
	"\\bonlyfans\\b",
	"\\b(?:escort|escorts|hookup|hook\\s+up\\s+tonight)\\b",
	"\\b(?:horny|sexy|sex)\\b",
	"\\b(?:boobs|pussy)\\b",
	"\\bfuck(?:ing|er|ed|s)?\\b",
];

// Accounts the automated tests and seed scripts create.
const BOT_NAME_PATTERNS = [
	"^bot\\s+\\S", // "Bot Alice", "Bot Bob" (two-user browser test)
	"^(?:test|demo)(?:\\s+(?:user|player|account|bot))?(?:\\s*\\d+)?$", // "Test User", "Demo Player"
	"^user\\s*\\d+$", // "User 3"
];

const BOT_EMAIL_PATTERNS = [
	"\\.bot\\.\\d+@", // alice.bot.<run>@gmu.edu (two-user browser test)
	"^bot[._+-]",
	"@(?:[a-z0-9-]+\\.)*(?:example\\.(?:com|org|net)|test|example|invalid|localhost|local)$",
	"@(?:mailinator|guerrillamail|10minutemail|tempmail|yopmail)\\.",
];

// Links to these hosts are the app's own and never count as link spam.
const OWN_HOSTS = ["gmubadmintonschedule.bentruong.dev", "gmu.edu", "onrender.com"];

// Three or more external links in one post or comment counts as link spam.
const LINK_SPAM_MIN = 3;

module.exports = { CRYPTO_PATTERNS, NSFW_PATTERNS, BOT_NAME_PATTERNS, BOT_EMAIL_PATTERNS, OWN_HOSTS, LINK_SPAM_MIN };
