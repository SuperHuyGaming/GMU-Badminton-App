// server/services/groupMembership.js
// What happens when someone stops being in a group, whatever the cause (leaving, being removed,
// deleting their account): they come off the member list, a small note goes in the chat, the
// longest-standing member takes over if they were the admin, and an empty group is deleted.
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");

/**
 * Takes one person out of one group. Returns the group as it is afterwards, or null if the group
 * is gone (it was empty) or they weren't in it.
 */
async function removeFromGroup(groupId, userId, note) {
	const id = String(userId);
	// One atomic pull, so two removals at once can't both "succeed" on the same member.
	const after = await GroupChat.findOneAndUpdate({ _id: groupId, "members.user": id }, { $pull: { members: { user: id } } }, { new: true });
	if (!after) return null;

	if (after.members.length === 0) {
		await GroupMessage.deleteMany({ group: after._id });
		await GroupChat.deleteOne({ _id: after._id, members: { $size: 0 } });
		return null;
	}

	const now = new Date();
	if (String(after.admin) === id) {
		// The earliest joined member takes over; on a tie, whoever is listed first.
		const next = after.members.reduce((a, b) => (new Date(b.joinedAt) < new Date(a.joinedAt) ? b : a));
		await GroupChat.updateOne({ _id: after._id, admin: id }, { $set: { admin: next.user } });
		after.admin = next.user;
	}
	if (note) {
		await GroupMessage.create({ group: after._id, kind: "system", content: note, timestamp: now });
		await GroupChat.updateOne({ _id: after._id }, { $set: { lastActivityAt: now } });
	}
	return after;
}

/** Takes someone out of every group they're in (used when an account is deleted). */
async function leaveAllGroups(userId, name) {
	const groups = await GroupChat.find({ "members.user": userId }).select("_id").lean();
	for (const g of groups) await removeFromGroup(g._id, userId, `${name || "A member"} left the group`);
	return groups.length;
}

module.exports = { removeFromGroup, leaveAllGroups };
