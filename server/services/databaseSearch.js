// Finds players and posts straight from the database, for when the search service can't be reached.
const User = require("../models/User");
const Post = require("../models/Post");

const MAX_RESULTS = 50;
// Matches read before sorting (players) or before private posts are taken out (posts). Players are read almost
// all at once, so a one-letter search still puts the best match first.
const MAX_PLAYERS_READ = 2000;
const MAX_POSTS_READ = 300;
// Each word is looked for in every post, so a very long search is cut short, and so is a very slow one.
const MAX_WORDS = 6;
const MAX_WORD_LENGTH = 30;
const MAX_MS = 3000;

// Every accented Latin letter by its plain one, so "truong" also finds "Trương".
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const accented = {};
for (const [from, to] of [[0xc0, 0x24f], [0x1e00, 0x1eff]]) {
	for (let code = from; code <= to; code += 1) {
		const letter = String.fromCharCode(code);
		const base = plain(letter);
		if (/^[a-z]$/.test(base)) accented[base] = (accented[base] || "") + letter;
	}
}
const pattern = (word) =>
	[...word].map((c) => (accented[c] ? `[${c}${accented[c]}]\\p{M}*` : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");

const wordsOf = (q) => {
	if (typeof q !== "string") return [];
	const words = plain(q.slice(0, 200)).split(/\s+/).filter(Boolean).map((word) => word.slice(0, MAX_WORD_LENGTH));
	return [...new Set(words)].slice(0, MAX_WORDS);
};
// Every word has to appear in one of the fields.
const matching = (words, fields) => words.map((word) => ({ $or: fields.map((field) => ({ [field]: { $regex: pattern(word), $options: "i" } })) }));

// The names the search filters use.
const SHORT_SCHOOL = {
	"George Mason University": "GMU",
	"Virginia Tech": "VT",
	"Virginia Commonwealth University": "VCU",
	"University of Virginia": "UVA",
};

async function findPlayers(q) {
	const words = wordsOf(q);
	if (words.length === 0) return [];
	const found = await User.find({ hideFromSearch: { $ne: true }, $and: matching(words, ["name"]) })
		.select("name profilePic skillLevel bio homeUniversity")
		.limit(MAX_PLAYERS_READ)
		.maxTimeMS(MAX_MS)
		.lean();
	const typed = words.join(" ");
	const startsWithTyped = (person) => plain(person.name).startsWith(typed);
	return found
		.sort((a, b) => startsWithTyped(b) - startsWithTyped(a) || a.name.localeCompare(b.name))
		.slice(0, MAX_RESULTS)
		.map(({ homeUniversity, ...person }) => ({ ...person, university: SHORT_SCHOOL[homeUniversity] || homeUniversity }));
}

/** Newest first. `keepVisible` takes out what the reader may not see. */
async function findPosts(q, keepVisible) {
	const words = wordsOf(q);
	if (words.length === 0) return [];
	const found = await Post.find({ status: { $nin: ["quarantined", "deleted"] }, isFlagged: { $ne: true }, $and: matching(words, ["title", "content", "authorName", "tags"]) })
		.select("title content authorName authorId visibility createdAt timestamp")
		.sort({ createdAt: -1 })
		.limit(MAX_POSTS_READ)
		.maxTimeMS(MAX_MS)
		.lean();
	return (await keepVisible(found)).slice(0, MAX_RESULTS);
}

module.exports = { findPlayers, findPosts };
