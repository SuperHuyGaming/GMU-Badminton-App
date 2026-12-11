// server/services/groupMembership.js
// What happens when someone stops being in a group, whatever the cause (leaving, being removed,
// deleting their account): they come off the member list, a small note goes in the chat, the
// longest-standing member takes over if they were the admin, the others' screens update live,
// and an empty group is deleted, unless admins still have reports on it to look at.
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const { PERSON, groupView, messageView } = require("./groupViews");

const tell = (io, userIds, event, payload) => {
	for (const u of userIds) io?.to(String(u)).emit(event, payload);
};

/** True while admins still have something to review in the group. */
async function hasOpenReports(group) {
	if (group.reports?.length) return true;
	return Boolean(await GroupMessage.exists({ group: group._id, isFlagged: true }));
}

/**
 * Deletes a group with no members and nothing left for admins to review. Called when the last member
 * leaves, and again after an admin clears the last report on an emptied group.
 */
async function deleteIfAbandoned(groupId) {
	const group = await GroupChat.findOne({ _id: groupId, members: { $size: 0 } }).lean();
	if (!group || (await hasOpenReports(group))) return false;
	await GroupMessage.deleteMany({ group: group._id });
	await GroupChat.deleteOne({ _id: group._id, members: { $size: 0 } });
	return true;
}

/**
 * Takes one person out of one group. Returns the group as it is afterwards, or null if the group
 * is now empty or they weren't in it. `io` (optional) tells the remaining members live.
 */
async function removeFromGroup(groupId, userId, note, io) {
	const id = String(userId);
	// One atomic pull, so two removals at once can't both "succeed" on the same member.
	const after = await GroupChat.findOneAndUpdate({ _id: groupId, "members.user": id }, { $pull: { members: { user: id } } }, { new: true });
	if (!after) return null;

	if (after.members.length === 0) {
		await deleteIfAbandoned(after._id);
		return null;
	}

	const now = new Date();
	const update = { lastActivityAt: now };
	if (String(after.admin) === id) {
		// The earliest joined member takes over; on a tie, whoever is listed first.
		const next = after.members.reduce((a, b) => (new Date(b.joinedAt) < new Date(a.joinedAt) ? b : a));
		update.admin = next.user;
	}
	const saved = await GroupChat.findByIdAndUpdate(after._id, { $set: update }, { new: true }).populate("members.user", PERSON);
	if (!saved) return null;
	const memberIds = saved.members.map((m) => m.user?._id || m.user);
	tell(io, memberIds, "groupUpdated", groupView(saved));
	if (note) {
		const msg = await GroupMessage.create({ group: saved._id, kind: "system", content: note, timestamp: now });
		tell(io, memberIds, "groupMessage", messageView(msg));
	}
	return saved;
}

/** Takes someone out of every group they're in (used when an account is deleted). */
async function leaveAllGroups(userId, name, io) {
	const groups = await GroupChat.find({ "members.user": userId }).select("_id").lean();
	for (const g of groups) await removeFromGroup(g._id, userId, `${name || "A member"} left the group`, io);
	return groups.length;
}

module.exports = { removeFromGroup, leaveAllGroups, deleteIfAbandoned };
