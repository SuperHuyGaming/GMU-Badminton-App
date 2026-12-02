// server/utils/postScore.js

const countVisibleComments = (comments) => {
	if (!Array.isArray(comments)) {
		return typeof comments === "number" ? comments : 0;
	}
	return comments.reduce((acc, c) => {
		if (!c || c.isFlagged) return acc;
		const visibleReplies = Array.isArray(c.replies)
			? c.replies.filter((r) => r && !r.isFlagged).length
			: 0;
		return acc + 1 + visibleReplies;
	}, 0);
};

const computePostScore = (post) => {
	if (!post) return 0;
	const reactionUserIds = new Set(
		(Array.isArray(post.reactions) ? post.reactions : [])
			.map((r) => (r && r.userId ? String(r.userId) : null))
			.filter(Boolean)
	);
	const likedByOnlyCount = (Array.isArray(post.likedBy) ? post.likedBy : []).filter(
		(id) => id && !reactionUserIds.has(String(id))
	).length;
	const reactionsCount = Array.isArray(post.reactions) ? post.reactions.length : 0;
	const commentsCount = countVisibleComments(post.comments);
	return reactionsCount + likedByOnlyCount + commentsCount * 2 + (post.isPinned ? 1000 : 0);
};

const computeFeedItemScore = (item) => {
	if (!item) return 0;
	const baseMatchScore = item.type === "match"
		? (Number(item.team1Score) || 0) + (Number(item.team2Score) || 0)
		: 0;
	return baseMatchScore + computePostScore(item);
};

module.exports = { computePostScore, computeFeedItemScore, countVisibleComments };
