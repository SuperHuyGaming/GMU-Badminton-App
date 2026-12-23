// server/services/spamScan.js
// Read-only spam scanner shared by the Admin API and the CLI report script.
// Uses rules from ../utils/spamRules without duplicating word lists.
const { classifyText, classifyAuthor } = require("../utils/spamRules");

const excerpt = (text) => String(text || "").replace(/\s+/g, " ").trim().slice(0, 120);

const isoDate = (value) => {
	if (!value) return "";
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? "" : date.toISOString();
};

const ITEMS_SHOWN = 300; // the newest; checking again after hiding some shows the next ones

const unique = (list) => [...new Set(list)];

async function* iterateLean(query) {
	if (query && typeof query.cursor === "function") {
		for await (const doc of query.cursor()) {
			yield doc;
		}
		return;
	}
	const docs = await query;
	if (Array.isArray(docs)) {
		for (const doc of docs) {
			yield doc;
		}
	}
}

async function scanForSpam({ User, Post, Reply }) {
	const users = new Map();
	const accounts = [];

	const userDocs = (await User.find({}, "name email createdAt role hideFromSearch").lean()) || [];
	for (const u of userDocs) {
		const id = String(u._id);
		users.set(id, u);
		const reasons = classifyAuthor(u);
		if (reasons.length > 0) {
			accounts.push({
				id,
				name: u.name || "",
				reasons,
				hidden: Boolean(u.hideFromSearch),
				createdAt: isoDate(u.createdAt),
			});
		}
	}

	const authorOf = (id, fallbackName) =>
		(id ? users.get(String(id)) : null) || (fallbackName ? { name: fallbackName } : null);

	const items = [];
	let skippedDeleted = 0;

	const record = ({ kind, id, postId, createdAt, authorId, authorName, text, visibility, status }) => {
		const author = authorOf(authorId, authorName);
		const reasons = unique([...classifyAuthor(author), ...classifyText(text)]);
		if (!reasons.length) return;
		items.push({
			kind,
			id: String(id),
			postId: postId ? String(postId) : "",
			authorId: authorId ? String(authorId) : "",
			authorName: author?.name || authorName || "",
			reasons,
			excerpt: excerpt(text),
			createdAt: isoDate(createdAt),
			visibility: visibility || "",
			status: status || "",
		});
	};

	const postQuery = Post.find(
		{},
		"title content authorId authorName createdAt timestamp visibility status comments"
	).lean();

	for await (const post of iterateLean(postQuery)) {
		if (post.status === "deleted") {
			skippedDeleted += 1;
			continue;
		}
		record({
			kind: "post",
			id: post._id,
			postId: post._id,
			createdAt: post.createdAt || post.timestamp,
			authorId: post.authorId,
			authorName: post.authorName,
			text: `${post.title || ""}\n${post.content || ""}`,
			visibility: post.visibility,
			status: post.status,
		});
		for (const c of post.comments || []) {
			record({
				kind: "comment",
				id: c._id,
				postId: post._id,
				createdAt: c.timestamp,
				authorId: c.authorId,
				authorName: c.authorName,
				text: c.content,
				visibility: post.visibility,
				status: post.status,
			});
		}
	}

	const replyQuery = Reply.find({}, "postId authorId authorName content createdAt timestamp").lean();
	for await (const reply of iterateLean(replyQuery)) {
		record({
			kind: "reply",
			id: reply._id,
			postId: reply.postId,
			createdAt: reply.createdAt || reply.timestamp,
			authorId: reply.authorId,
			authorName: reply.authorName,
			text: reply.content,
		});
	}

	items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	accounts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

	return { items: items.slice(0, ITEMS_SHOWN), total: items.length, accounts, skippedDeleted };
}

module.exports = { scanForSpam, excerpt, isoDate };
