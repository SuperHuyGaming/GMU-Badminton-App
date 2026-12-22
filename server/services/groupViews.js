// server/services/groupViews.js
// The shapes group chats are sent to members in, over HTTP and live events.
const PERSON = "_id name profilePic";

function groupView(group) {
	const g = group.toObject ? group.toObject() : group;
	return {
		_id: String(g._id),
		name: g.name,
		admin: String(g.admin),
		lastActivityAt: g.lastActivityAt,
		// A member whose account is gone populates as null; leave them out rather than break the group.
		members: g.members.filter((m) => m.user).map((m) => ({ user: m.user, joinedAt: m.joinedAt })),
	};
}

const messageView = (m) => ({
	_id: String(m._id),
	group: String(m.group),
	sender: m.sender || null,
	...(m.actor && { actor: String(m.actor) }),
	kind: m.kind,
	content: m.content,
	photoUrl: m.photoUrl || "",
	timestamp: m.timestamp,
});

module.exports = { PERSON, groupView, messageView };
