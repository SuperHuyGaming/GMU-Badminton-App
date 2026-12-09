// What members did, as one list newest first. Comments, replies, reactions, sign-ups and reports are
// stored inside their post, so one query pulls them out, and adds matches, listings and feedback.
const mongoose = require("mongoose");
const Post = require("../models/Post");
const Match = require("../models/Match");
const EquipmentListing = require("../models/EquipmentListing");
const Feedback = require("../models/Feedback");
const { memberNames } = require("../utils/memberNames");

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
const each = (input, entry) => ({ $map: { input: list(input), as: "r", in: entry } });
const inEachComment = (entries) => ({ $reduce: { input: list("$comments"), initialValue: [], in: { $concatArrays: ["$$value", entries] } } });
const inEachReply = (entries) => inEachComment({ $reduce: { input: list("$$this.replies"), initialValue: [], in: { $concatArrays: ["$$value", entries] } } });

const reacted = { kind: "reaction", authorId: "$$r.userId", authorName: "$$r.userName", text: "$$r.emoji", at: "$$r.createdAt" };
const reported = { kind: "report", id: "$$r._id", authorId: { $toString: "$$r.reportedBy" }, text: "$$r.reason", at: "$$r.timestamp" };
const signedUp = { kind: "signup", id: "$$r._id", authorId: "$$r.userId", authorName: "$$r.userName", text: "$$r.status", at: "$$r.joinedAt" };

// Everything inside posts that can be one member's doing, besides what they wrote.
const DEEDS = [
	each("$reactions", reacted),
	each("$reports", reported),
	inEachComment(each("$$this.reports", reported)),
	inEachReply(each("$$this.reports", reported)),
	each("$playerMatchmaking.rsvpList", signedUp),
];
const OWN_POST = [[{ kind: "post", id: "$_id", authorId: "$authorId", authorName: "$authorName", text: "$content", at: "$timestamp", flagged: "$isFlagged" }]];

// What a member did outside posts. Each becomes rows of the same shape as the ones from posts.
const outsidePosts = (memberId) => {
	const id = new mongoose.Types.ObjectId(memberId);
	const add = (Model, match, title, kind, text, at, extra) => ({
		$unionWith: {
			coll: Model.collection.name,
			pipeline: [{ $match: match }, { $project: { title, hidden: { $literal: false }, entry: { kind: { $literal: kind }, id: "$_id", authorId: { $literal: memberId }, text, at, ...extra } } }],
		},
	});
	// The result and score from this member's side.
	const mine = (ifTeam1, ifTeam2) => ({ $cond: [{ $in: [id, list("$team1")] }, ifTeam1, ifTeam2] });
	const result = {
		$concat: [
			{ $cond: [{ $eq: ["$winner", mine("team1", "team2")] }, ", won ", ", lost "] },
			{ $toString: mine("$team1Score", "$team2Score") },
			"–",
			{ $toString: mine("$team2Score", "$team1Score") },
		],
	};
	const game = { $concat: [{ $ifNull: ["$type", "singles"] }, { $ifNull: [result, ""] }, ", ", { $ifNull: ["$status", "pending"] }] };
	return [
		add(Match, { $or: [{ team1: id }, { team2: id }] }, { $literal: "" }, "match", game, "$date", { against: mine(list("$team2"), list("$team1")) }),
		add(EquipmentListing, { sellerId: id }, "$title", "listing", { $concat: ["$title", ", $", { $toString: "$price" }, ", ", "$status"] }, "$date"),
		add(Feedback, { user: id }, "$title", "feedback", "$title", "$createdAt", { bug: { $eq: ["$type", "bug"] } }),
	];
};

const KINDS = ["post", "comment", "reply", "reaction", "signup", "match", "listing", "feedback", "report"];
const IN_POSTS = ["post", "comment", "reply", "reaction", "signup", "report"];

// `memberId` limits it to one member; otherwise only comments and replies, from everyone.
async function listActivity({ memberId = "", search = null, flagged = false, spam = false, kind = "", from = null, to = null, skip, limit }) {
	const sources = memberId ? [...OWN_POST, COMMENTS, REPLIES, ...DEEDS] : [COMMENTS, REPLIES];
	const posts = memberId
		? {
			$or: [
				...["authorId", "comments.authorId", "comments.replies.authorId", "reactions.userId", "playerMatchmaking.rsvpList.userId"].map((path) => ({ [path]: memberId })),
				...["reports.reportedBy", "comments.reports.reportedBy", "comments.replies.reports.reportedBy"].map((path) => ({ [path]: new mongoose.Types.ObjectId(memberId) })),
			],
		}
		: { "comments.0": { $exists: true } };
	const wanted = {
		...(memberId && { "entry.authorId": memberId }),
		...(flagged && { "entry.flagged": true }),
		...(spam && { "entry.spam.0": { $exists: true } }),
		...(KINDS.includes(kind) && { "entry.kind": kind }),
		...((from || to) && { "entry.at": { ...(from && { $gte: from }), ...(to && { $lt: to }) } }),
		...(search && { $or: [{ "entry.text": search }, { "entry.authorName": search }, { "entry.kind": "post", title: search }] }),
	};
	const entries = [
		{ $match: posts },
		{ $project: { title: 1, hidden: { $eq: ["$status", "deleted"] }, entry: { $concatArrays: sources } } },
		{ $unwind: "$entry" },
		...(memberId ? outsidePosts(memberId) : []),
		{ $match: wanted },
	];
	// Counting separately lets the first query keep only the page it needs while it sorts.
	const [rows, counted] = await Promise.all([
		Post.aggregate([...entries, { $sort: { "entry.at": -1, _id: -1, "entry.id": -1 } }, { $skip: skip }, { $limit: limit }]),
		Post.aggregate([...entries, { $count: "n" }]),
	]);
	const opponents = rows.flatMap(({ entry }) => entry.against || []);
	const person = opponents.length ? await memberNames(opponents) : null;
	const against = (ids) => (ids?.length ? ` against ${ids.map((id) => person(id).name).join(" and ")}` : "");
	return {
		items: rows.map(({ _id, title, hidden, entry }, i) => ({
			_id: `${entry.kind}-${entry.id || `${_id}-${i}`}`,
			kind: entry.kind,
			postId: IN_POSTS.includes(entry.kind) ? String(_id) : "",
			postTitle: title || "",
			postHidden: hidden,
			authorId: entry.authorId || "",
			authorName: entry.authorName || "",
			text: `${String(entry.text || "").slice(0, TEXT_SHOWN)}${against(entry.against)}`,
			at: entry.at,
			bug: Boolean(entry.bug),
			flagged: Boolean(entry.flagged),
			spam: entry.spam || [],
		})),
		total: counted[0]?.n || 0,
	};
}

module.exports = { listActivity };
