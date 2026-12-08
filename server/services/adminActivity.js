// What members wrote and reacted to, as one list newest first. Comments, replies and reactions are
// stored inside their post, so this pulls them out with one query.
const Post = require("../models/Post");

const TEXT_SHOWN = 500;
const list = (path) => ({ $ifNull: [path, []] });

const commentEntry = (kind, at) => ({
	kind,
	id: `${at}._id`,
	authorId: `${at}.authorId`,
	authorName: `${at}.authorName`,
	text: `${at}.content`,
	at: `${at}.timestamp`,
	flagged: `${at}.isFlagged`,
	spam: `${at}.spamReasons`,
});

const COMMENTS = { $map: { input: list("$comments"), as: "c", in: commentEntry("comment", "$$c") } };
const REPLIES = {
	$reduce: {
		input: list("$comments"),
		initialValue: [],
		in: { $concatArrays: ["$$value", { $map: { input: list("$$this.replies"), as: "r", in: commentEntry("reply", "$$r") } }] },
	},
};
const REACTIONS = {
	$map: {
		input: list("$reactions"),
		as: "r",
		in: { kind: "reaction", authorId: "$$r.userId", authorName: "$$r.userName", text: "$$r.emoji", at: "$$r.createdAt", flagged: { $literal: false } },
	},
};
const OWN_POST = [[{ kind: "post", id: "$_id", authorId: "$authorId", authorName: "$authorName", text: "$content", at: "$timestamp", flagged: "$isFlagged" }]];

// `memberId` limits it to one member; otherwise only comments and replies, from everyone.
async function listActivity({ memberId = "", search = null, flagged = false, spam = false, skip, limit }) {
	const sources = memberId ? [...OWN_POST, COMMENTS, REPLIES, REACTIONS] : [COMMENTS, REPLIES];
	const posts = memberId
		? { $or: [{ authorId: memberId }, { "comments.authorId": memberId }, { "comments.replies.authorId": memberId }, { "reactions.userId": memberId }] }
		: { "comments.0": { $exists: true } };
	const wanted = {
		...(memberId && { "entry.authorId": memberId }),
		...(flagged && { "entry.flagged": true }),
		...(spam && { "entry.spam.0": { $exists: true } }),
		...(search && { $or: [{ "entry.text": search }, { "entry.authorName": search }, { "entry.kind": "post", title: search }] }),
	};
	const entries = [
		{ $match: posts },
		{ $project: { title: 1, hidden: { $eq: ["$status", "deleted"] }, entry: { $concatArrays: sources } } },
		{ $unwind: "$entry" },
		{ $match: wanted },
	];
	// Counting separately lets the first query keep only the page it needs while it sorts.
	const [rows, counted] = await Promise.all([
		Post.aggregate([...entries, { $sort: { "entry.at": -1, _id: -1, "entry.id": -1 } }, { $skip: skip }, { $limit: limit }]),
		Post.aggregate([...entries, { $count: "n" }]),
	]);
	return {
		items: rows.map(({ _id, title, hidden, entry }, i) => ({
			_id: `${entry.kind}-${entry.id || `${_id}-${i}`}`,
			kind: entry.kind,
			postId: String(_id),
			postTitle: title || "",
			postHidden: hidden,
			authorId: entry.authorId || "",
			authorName: entry.authorName || "",
			text: String(entry.text || "").slice(0, TEXT_SHOWN),
			at: entry.at,
			flagged: Boolean(entry.flagged),
			spam: entry.spam || [],
		})),
		total: counted[0]?.n || 0,
	};
}

module.exports = { listActivity };
