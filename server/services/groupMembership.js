// server/services/groupMembership.js
// What happens when someone stops being in a group, whatever the cause (leaving, being removed,
// deleting their account): they come off the member list, a small note goes in the chat, the
// longest-standing member takes over if they were the admin, the others' screens update live,
// and an empty group is deleted, unless admins still have reports on it to look at.
const mongoose = require("mongoose");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const User = require("../models/User");
const { PERSON, groupView, messageView } = require("./groupViews");

const tell = (io, userIds, event, payload) => {
	for (const u of userIds) io?.to(String(u)).emit(event, payload);
};

/** A small note in the chat ("Anna left the group"), sent live to the members. */
async function addNote(group, content, io, at = new Date(), actor = null) {
	const msg = await GroupMessage.create({ group: group._id, kind: "system", content, timestamp: at, actor });
	await GroupChat.updateOne({ _id: group._id }, { $max: { lastActivityAt: at } });
	tell(io, group.members.map((m) => m.user?._id || m.user), "groupMessage", messageView(msg));
	return msg;
}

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

/** Members whose accounts no longer exist. */
async function deletedMembers(groupId) {
	const group = await GroupChat.findById(groupId, "members.user").lean();
	const ids = (group?.members || []).map((m) => m.user);
	const existing = new Set((await User.find({ _id: { $in: ids } }, "_id").lean()).map((u) => String(u._id)));
	return ids.filter((id) => !existing.has(String(id)));
}

// One database step that takes people off the list and, if the admin isn't among those left, hands the
// group to the earliest joined member (on a tie, whoever is listed first). Nothing can happen in between,
// so a group never keeps an admin who isn't in it.
const takeOut = (userIds, set = {}) => [
	{ $set: { ...set, members: { $filter: { input: "$members", cond: { $not: [{ $in: ["$$this.user", userIds] }] } } } } },
	{
		$set: {
			admin: {
				$cond: [
					{ $or: [{ $in: ["$admin", "$members.user"] }, { $eq: ["$members", []] }] },
					"$admin",
					{
						$let: {
							vars: {
								earliest: {
									$reduce: {
										input: "$members",
										initialValue: { $arrayElemAt: ["$members", 0] },
										in: { $cond: [{ $lt: ["$$this.joinedAt", "$$value.joinedAt"] }, "$$this", "$$value"] },
									},
								},
							},
							in: "$$earliest.user",
						},
					},
				],
			},
		},
	},
];

// After takeOut: shows the members left their group as it is now, with a note about what happened and
// another if the admin changed. Returns the group, or null if nobody is left.
async function tellMembers(before, note, io, { at = new Date(), actor = null } = {}) {
	const group = await GroupChat.findById(before._id).populate("members.user", PERSON);
	if (!group?.members.length) {
		await deleteIfAbandoned(before._id);
		return null;
	}
	tell(io, group.members.map((m) => m.user?._id || m.user), "groupUpdated", groupView(group));
	if (note) await addNote(group, note, io, at, actor);
	if (String(group.admin) !== String(before.admin)) {
		const next = group.members.find((m) => String(m.user?._id || m.user) === String(group.admin));
		await addNote(group, `${next?.user?.name || "A member"} is now the admin`, io, new Date(at.getTime() + 1));
	}
	return group;
}

/**
 * Takes one person out of one group. Returns the group as it is afterwards, or null if the group
 * is now empty or they weren't in it. `io` (optional) tells the remaining members live.
 */
async function removeFromGroup(groupId, userId, note, io, { onlyIf = {}, actor = null } = {}) {
	const id = String(userId);
	const at = new Date();
	const leaving = [new mongoose.Types.ObjectId(id), ...(await deletedMembers(groupId))];
	// Two removals at once can't both "succeed" on the same member. `onlyIf` adds conditions checked in
	// the same step, such as "the one removing is still the admin".
	const before = await GroupChat.findOneAndUpdate({ ...onlyIf, _id: groupId, "members.user": id }, takeOut(leaving, { lastActivityAt: at }), { new: false, lean: true, updatePipeline: true });
	if (!before) return null;
	// Their own screens drop the group at once; nothing else is sent to them from now on.
	tell(io, [id], "groupRemoved", { group: String(before._id) });
	return tellMembers(before, note, io, { at, actor });
}

/** Takes accounts that no longer exist off a group's list, with a new admin if theirs was one of them. */
async function tidyGroup(groupId, io) {
	const before = await GroupChat.findOneAndUpdate({ _id: groupId }, takeOut(await deletedMembers(groupId)), { new: false, lean: true, updatePipeline: true });
	return before && tellMembers(before, null, io);
}

/** Takes someone out of every group they're in (used when an account is deleted). */
async function leaveAllGroups(userId, name, io) {
	const groups = await GroupChat.find({ "members.user": userId }).select("_id").lean();
	for (const g of groups) await removeFromGroup(g._id, userId, `${name || "A member"} left the group`, io);
	return groups.length;
}

module.exports = { removeFromGroup, leaveAllGroups, tidyGroup, deleteIfAbandoned, addNote, tell };
