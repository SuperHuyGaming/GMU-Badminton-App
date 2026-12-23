// server/routes/groups.js
// Group chats: friends start a group and talk together. Only current members can see a group,
// and each member sees only messages sent since they joined.
const express = require("express");
const mongoose = require("mongoose");
const xss = require("xss");
const rateLimit = require("express-rate-limit");
const GroupChat = require("../models/GroupChat");
const GroupMessage = require("../models/GroupMessage");
const User = require("../models/User");
const { authMiddleware } = require("../middleware/auth");
const { analyzeContent } = require("../utils/aiModeration");
const { sendPushToUser } = require("../utils/pushNotifications");

const { PERSON, groupView, messageView } = require("../services/groupViews");
const { removeFromGroup, tidyGroup, addNote } = require("../services/groupMembership");
const { usersWithGroupOpen } = require("../services/openGroups");
const { isOurPhoto } = require("../utils/ourPhoto");
const { plainText } = require("../utils/messagePreview");
const { perUserKey } = require("../utils/perUserKey");
const parseClientMessageId = require("../utils/clientMessageId");

const router = express.Router();

// Same pace limit as one-to-one messages.
const messageLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 100,
	keyGenerator: perUserKey,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many messages sent, please slow down." },
});

// Reports: enough for real use, not enough to flood the admin queue.
const reportLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 20,
	keyGenerator: perUserKey,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many reports, please try again later." },
});

const MAX_MEMBERS = 30;
const MIN_MEMBERS = 3; // you plus at least two friends

const cleanName = (name) => (typeof name === "string" ? name.trim().slice(0, 50) : "");

const withClientId = (m) => ({
	...messageView(m),
	...(m.clientMessageId && { clientMessageId: m.clientMessageId }),
});

// What a member gets back about a group.

router.post("/", authMiddleware, async (req, res, next) => {
	try {
		const me = req.user.id;
		const ids = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds.map(String))].filter((x) => x !== me) : [];
		if (ids.some((x) => !mongoose.isValidObjectId(x))) return res.status(400).json({ message: "Some of those people aren't valid." });
		if (ids.length + 1 < MIN_MEMBERS) return res.status(400).json({ message: "Pick at least two friends for a group." });
		if (ids.length + 1 > MAX_MEMBERS) return res.status(400).json({ message: `A group can have up to ${MAX_MEMBERS} people.` });

		const creator = await User.findById(me, "friends");
		if (!creator) return res.status(404).json({ message: "Account not found." });
		const friends = new Set((creator.friends || []).map(String));
		if (ids.some((x) => !friends.has(x))) return res.status(403).json({ message: "You can only add your friends." });

		const now = new Date();
		const group = await GroupChat.create({
			name: cleanName(req.body.name),
			admin: me,
			members: [me, ...ids].map((user) => ({ user, joinedAt: now, lastReadAt: now })),
			createdAt: now,
			lastActivityAt: now,
		});
		await group.populate("members.user", PERSON);
		const view = groupView(group);
		const io = req.app.get("io");
		for (const m of view.members) io?.to(String(m.user._id)).emit("groupUpdated", view);
		res.status(201).json(view);
	} catch (err) {
		next(err);
	}
});

// What a member may see: messages since they joined, minus any an admin removed.
// Flagged messages still show, as in one-to-one chats; they go to the admin queue and skip push.
const visibleTo = (groupId, member) => ({
	group: groupId,
	timestamp: { $gte: member.joinedAt },
	isDeletedByAdmin: { $ne: true },
});


const PUSH_GAP_MS = 5 * 60 * 1000;

// Phone notifications for a new message: everyone but the sender who hasn't muted the group and
// doesn't have it open, at most once per 5 minutes per group. One conditional update claims everyone's
// slot, so two messages sent at the same moment can't both notify the same person.
async function notifyMembers(group, senderId, view, io) {
	const now = new Date();
	const cutoff = new Date(now.getTime() - PUSH_GAP_MS);
	const firstName = (view.sender?.name || "Someone").trim().split(/\s+/)[0];
	const body = `${firstName}: ${view.kind === "photo" ? "Photo" : plainText(view.content)}`.slice(0, 140);
	const payload = { title: group.name || "Group chat", body, url: `/messages?group=${group._id}`, tag: `group-${group._id}` };
	const reading = await usersWithGroupOpen(io, group._id);
	// `group` was read a moment ago, so whoever it says was just notified needs no database write.
	const due = (m) => !m.lastPushAt || m.lastPushAt <= cutoff;
	const targets = group.members.filter((m) => String(m.user) !== String(senderId) && !m.muted && due(m) && !reading.has(String(m.user)));
	if (targets.length === 0) return;
	const wanted = targets.map((m) => m.user);
	const before = await GroupChat.findOneAndUpdate(
		{ _id: group._id },
		{ $set: { "members.$[m].lastPushAt": now } },
		{
			arrayFilters: [{ "m.user": { $in: wanted }, "m.muted": { $ne: true }, "m.lastPushAt": { $not: { $gt: cutoff } } }],
			new: false,
			lean: true,
			projection: "members",
		},
	);
	// Whoever was still due just before that update is ours to notify.
	const ids = new Set(wanted.map(String));
	const claimed = (before?.members || []).filter((m) => ids.has(String(m.user)) && !m.muted && due(m)).map((m) => m.user);
	const withDevice = await User.find({ _id: { $in: claimed }, "pushSubscriptions.0": { $exists: true } }, "_id").lean();
	await Promise.all(withDevice.map((u) => sendPushToUser(String(u._id), payload).catch(() => {})));
}

const tell = (io, userIds, event, payload) => {
	for (const u of userIds) io?.to(String(u)).emit(event, payload);
};

// Loads the group and checks the caller is in it. Sends the error reply and returns null if not.
async function loadMembership(req, res) {
	const { groupId } = req.params;
	if (!mongoose.isValidObjectId(groupId)) {
		res.status(400).json({ message: "That group link isn't valid." });
		return null;
	}
	const group = await GroupChat.findById(groupId);
	if (!group) {
		res.status(404).json({ message: "This group no longer exists." });
		return null;
	}
	const member = group.members.find((m) => String(m.user) === req.user.id);
	if (!member) {
		res.status(403).json({ message: "You're not in this group." });
		return null;
	}
	return { group, member };
}

router.get("/", authMiddleware, async (req, res, next) => {
	try {
		const groups = await GroupChat.find({ "members.user": req.user.id }).sort({ lastActivityAt: -1 }).populate("members.user", PERSON);
		const lists = await Promise.all(
			groups.map(async (group) => {
				const member = group.members.find((m) => m.user && String(m.user._id) === req.user.id);
				const mine = { ...member.toObject(), user: member.user._id };
				const visible = visibleTo(group._id, mine);
				const [last, unread] = await Promise.all([
					GroupMessage.findOne(visible).sort({ timestamp: -1, _id: -1 }),
					GroupMessage.countDocuments({ ...visible, timestamp: { $gte: mine.joinedAt, $gt: mine.lastReadAt }, sender: { $ne: mine.user }, actor: { $ne: mine.user } }),
				]);
				return { view: { ...groupView(group), unread, muted: Boolean(mine.muted) }, last };
			}),
		);
		// Most senders are members, already loaded; look up the ones who left together.
		const known = new Map(groups.flatMap((g) => g.members.filter((m) => m.user).map((m) => [String(m.user._id), m.user])));
		const left = lists.map(({ last }) => last?.sender).filter((sender) => sender && !known.has(String(sender)));
		if (left.length) for (const u of await User.find({ _id: { $in: left } }, PERSON)) known.set(String(u._id), u);
		res.json(lists.map(({ view, last }) => ({ ...view, lastMessage: last && { ...messageView(last), sender: known.get(String(last.sender)) || null } })));
	} catch (err) {
		next(err);
	}
});

router.get("/:groupId", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		await found.group.populate("members.user", PERSON);
		// Older versions could leave a deleted account in the group, sometimes as its admin.
		const inGroup = found.group.members.map((m) => String(m.user?._id));
		const tidy = inGroup.includes(String(found.group.admin)) && !found.group.members.some((m) => !m.user);
		const group = tidy ? found.group : await tidyGroup(found.group._id, req.app.get("io"));
		if (!group) return gone(res);
		res.json({ ...groupView(group), muted: Boolean(found.member.muted) });
	} catch (err) {
		next(err);
	}
});

router.get("/:groupId/messages", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		const { group, member } = found;
		const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
		const filter = visibleTo(group._id, member);
		if (req.query.before) {
			if (!mongoose.isValidObjectId(req.query.before)) return res.status(400).json({ message: "Bad page marker." });
			const pivot = await GroupMessage.findOne({ _id: req.query.before, group: group._id }, "timestamp");
			if (pivot) filter.$and = [{ $or: [{ timestamp: { $lt: pivot.timestamp } }, { timestamp: pivot.timestamp, _id: { $lt: pivot._id } }] }];
		}
		const page = await GroupMessage.find(filter).sort({ timestamp: -1, _id: -1 }).limit(limit + 1).populate("sender", PERSON);
		const hasMore = page.length > limit;
		res.json({
			messages: page.slice(0, limit).reverse().map(withClientId),
			hasMore,
			readBy: group.members.map((m) => ({ user: String(m.user), lastReadAt: m.lastReadAt })),
		});
	} catch (err) {
		next(err);
	}
});

router.post("/:groupId/messages", authMiddleware, messageLimiter, async (req, res, next) => {
	try {
		const { content, photoUrl } = req.body;
		const parsedClientId = parseClientMessageId(req.body.clientMessageId);
		if (!parsedClientId.ok) return res.status(400).json({ message: "Invalid message ID." });
		const clientMessageId = parsedClientId.value;
		const isPhoto = photoUrl !== undefined;
		if (isPhoto && !isOurPhoto(photoUrl)) return res.status(400).json({ message: "That photo couldn't be sent. Please upload it again." });
		if (!isPhoto && (typeof content !== "string" || !content.trim())) return res.status(400).json({ message: "Message can't be empty." });
		if (!isPhoto && content.trim().length > 2000) return res.status(400).json({ message: "Messages can be up to 2,000 characters." });
		const found = await loadMembership(req, res);
		if (!found) return;

		if (clientMessageId) {
			const existing = await GroupMessage.findOne({ sender: req.user.id, clientMessageId }).populate("sender", PERSON);
			if (existing) {
				if (String(existing.group) !== String(found.group._id)) return res.status(409).json({ message: "Duplicate message ID." });
				return res.status(201).json(withClientId(existing));
			}
		}

		const clean = isPhoto ? "" : xss(content.trim());
		// A moderation outage must not stop people talking; the message just goes unchecked.
		// Photos have no text to check; they can still be reported.
		const check = isPhoto ? null : await analyzeContent(clean).catch(() => null);
		// That check can take a while and people may have left meanwhile. This one update proves the sender
		// is still in, and gives the members as they are now: only they get the message.
		const now = new Date();
		const group = await GroupChat.findOneAndUpdate(
			{ _id: found.group._id, "members.user": req.user.id },
			{ $set: { lastActivityAt: now, "members.$.lastReadAt": now } },
			{ new: true },
		);
		if (!group) return void (await loadMembership(req, res)); // says why: removed, or the group is gone
		let msg;
		try {
			msg = await GroupMessage.create({
				group: group._id,
				sender: req.user.id,
				kind: isPhoto ? "photo" : "text",
				content: clean,
				photoUrl: isPhoto ? photoUrl : "",
				...(clientMessageId && { clientMessageId }),
				timestamp: now,
				isFlagged: Boolean(check?.isFlagged),
				flagReason: check?.reason || "",
				toxicityScore: check?.score || 0,
			});
		} catch (createErr) {
			if (clientMessageId && createErr && createErr.code === 11000) {
				const dup = await GroupMessage.findOne({ sender: req.user.id, clientMessageId }).populate("sender", PERSON);
				if (dup) {
					if (String(dup.group) !== String(found.group._id)) return res.status(409).json({ message: "Duplicate message ID." });
					if (!(await GroupChat.exists({ _id: found.group._id, "members.user": req.user.id }))) {
						return void (await loadMembership(req, res));
					}
					return res.status(201).json(withClientId(dup));
				}
			}
			throw createErr;
		}
		await msg.populate("sender", PERSON);
		const view = withClientId(msg);
		tell(req.app.get("io"), group.members.map((m) => m.user), "groupMessage", view);
		res.status(201).json(view);
		// Flagged messages never reach anyone's lock screen, as in one-to-one chats.
		if (!msg.isFlagged) notifyMembers(group, req.user.id, view, req.app.get("io")).catch((err) => console.error("Group push failed:", err.message));
	} catch (err) {
		next(err);
	}
});

const cleanReason = (reason) => (typeof reason === "string" ? xss(reason.trim()).slice(0, 300) : "");

// A member reports one message: it goes to the admin queue (routes/adminGroups.js).
router.post("/:groupId/messages/:messageId/report", authMiddleware, reportLimiter, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		if (!mongoose.isValidObjectId(req.params.messageId)) return res.status(400).json({ message: "That message link isn't valid." });
		const msg = await GroupMessage.findOne({ _id: req.params.messageId, ...visibleTo(found.group._id, found.member) });
		if (!msg) return res.status(404).json({ message: "Message not found." });
		if (msg.kind === "system" || String(msg.sender) === req.user.id) return res.status(400).json({ message: "You can't report that message." });
		const reason = cleanReason(req.body?.reason);
		// Once per member: a repeat changes nothing, so no one can keep re-flagging a dismissed message.
		// An existing reason (for example the automatic "toxic") is kept; reports carry their own reasons.
		await GroupMessage.updateOne(
			{ _id: msg._id, "reports.by": { $ne: req.user.id }, isDeletedByAdmin: { $ne: true } },
			{
				$push: { reports: { by: req.user.id, reason, at: new Date() } },
				$set: { isFlagged: true, ...(!msg.flagReason && { flagReason: "Reported by a member" }) },
			},
		);
		res.json({ message: "Thanks. An admin will look at it." });
	} catch (err) {
		next(err);
	}
});

// A member reports the whole group. Each member counts once, including after an admin dismissed it.
router.post("/:groupId/report", authMiddleware, reportLimiter, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		await GroupChat.updateOne(
			{ _id: found.group._id, "members.user": req.user.id, "reports.by": { $ne: req.user.id }, dismissedReporters: { $ne: req.user.id } },
			{ $push: { reports: { by: req.user.id, reason: cleanReason(req.body?.reason), at: new Date() } } },
		);
		res.json({ message: "Thanks. An admin will look at this group." });
	} catch (err) {
		next(err);
	}
});

// ==========================================
// SETTINGS: rename, add, remove, make admin, leave (#370)
// ==========================================

const isAdmin = (group, req) => String(group.admin) === req.user.id;
// Checked in the same step as each admin change. An admin who has just left is still named as admin
// for a moment, until the next one takes over, so being a member counts too.
const stillAdmin = (req) => ({ admin: req.user.id, $and: [{ "members.user": req.user.id }] });
const nameOf = async (userId) => (await User.findById(userId, "name").lean())?.name?.trim() || "A member";
const listNames = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

const gone = (res) => res.status(404).json({ message: "This group no longer exists." });

// Sends the group as it is now to everyone in it, and returns that view (null if it's gone).
async function shareGroup(groupId, io) {
	const group = await GroupChat.findById(groupId).populate("members.user", PERSON);
	if (!group) return null;
	const view = groupView(group);
	tell(io, group.members.map((m) => m.user?._id || m.user), "groupUpdated", view);
	return { group, view };
}

router.put("/:groupId/name", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		if (!isAdmin(found.group, req)) return res.status(403).json({ message: "Only the group admin can rename the group." });
		const name = cleanName(req.body?.name);
		// Only while still the admin, so a hand-over at the same moment wins.
		const done = await GroupChat.updateOne({ ...stillAdmin(req), _id: found.group._id }, { $set: { name } });
		if (done.matchedCount === 0) return res.status(409).json({ message: "The group changed. Please try again." });
		const io = req.app.get("io");
		const shared = await shareGroup(found.group._id, io);
		if (!shared) return gone(res);
		const me = await nameOf(req.user.id);
		await addNote(shared.group, name ? `${me} named the group ${name}` : `${me} removed the group name`, io, new Date(), req.user.id);
		res.json(shared.view);
	} catch (err) {
		next(err);
	}
});

// Any member adds their own current friends. The 30-person limit is checked in the same update
// that adds them, so two people adding at once can't pass it together.
router.post("/:groupId/members", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		const ids = Array.isArray(req.body?.memberIds) ? [...new Set(req.body.memberIds.map(String))] : [];
		if (ids.length === 0 || ids.some((x) => !mongoose.isValidObjectId(x))) return res.status(400).json({ message: "Pick friends to add." });
		const inGroup = new Set(found.group.members.map((m) => String(m.user)));
		if (ids.some((x) => inGroup.has(x))) return res.status(400).json({ message: "Some of those people are already in the group." });
		const me = await User.findById(req.user.id, "name friends").lean();
		const friends = new Set((me?.friends || []).map(String));
		if (ids.some((x) => !friends.has(x))) return res.status(403).json({ message: "You can only add your friends." });

		const now = new Date();
		const added = await GroupChat.updateOne(
			{
				_id: found.group._id,
				"members.user": { $all: [new mongoose.Types.ObjectId(req.user.id)], $nin: ids },
				$expr: { $lte: [{ $size: "$members" }, MAX_MEMBERS - ids.length] },
			},
			{ $push: { members: { $each: ids.map((user) => ({ user, joinedAt: now, lastReadAt: now })) } } },
		);
		if (added.modifiedCount === 0) {
			const still = await GroupChat.exists({ _id: found.group._id, "members.user": req.user.id });
			if (!still) return res.status(403).json({ message: "You're not in this group." });
			return res.status(400).json({ message: `A group can have up to ${MAX_MEMBERS} people.` });
		}

		// Someone may have deleted their account while being added.
		const existing = await User.find({ _id: { $in: ids } }, "_id").lean();
		if (existing.length < ids.length) {
			const missing = ids.filter((x) => !existing.some((u) => String(u._id) === x));
			await GroupChat.updateOne({ _id: found.group._id }, { $pull: { members: { user: { $in: missing } } } });
		}

		const io = req.app.get("io");
		const shared = await shareGroup(found.group._id, io);
		if (!shared) return gone(res);
		const names = shared.group.members.filter((m) => m.user && ids.includes(String(m.user._id))).map((m) => m.user.name);
		// A moment after they joined, so the new people see this note too.
		if (names.length) await addNote(shared.group, `${me?.name || "A member"} added ${listNames(names)}`, io, new Date(now.getTime() + 1), req.user.id);
		res.json(shared.view);
	} catch (err) {
		next(err);
	}
});

router.delete("/:groupId/members/:userId", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		if (!isAdmin(found.group, req)) return res.status(403).json({ message: "Only the group admin can remove people." });
		const { userId } = req.params;
		if (userId === req.user.id) return res.status(400).json({ message: "To leave the group, use Leave." });
		if (!found.group.members.some((m) => String(m.user) === userId)) return res.status(404).json({ message: "That person isn't in this group." });
		const [me, them] = await Promise.all([nameOf(req.user.id), nameOf(userId)]);
		const after = await removeFromGroup(found.group._id, userId, `${me} removed ${them}`, req.app.get("io"), { onlyIf: stillAdmin(req), actor: req.user.id });
		if (!after) return res.status(409).json({ message: "The group changed. Please try again." });
		res.json(groupView(after));
	} catch (err) {
		next(err);
	}
});

router.post("/:groupId/leave", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		await removeFromGroup(found.group._id, req.user.id, `${await nameOf(req.user.id)} left the group`, req.app.get("io"));
		res.json({ message: "You left the group." });
	} catch (err) {
		next(err);
	}
});

router.put("/:groupId/admin", authMiddleware, async (req, res, next) => {
	try {
		const found = await loadMembership(req, res);
		if (!found) return;
		if (!isAdmin(found.group, req)) return res.status(403).json({ message: "Only the group admin can choose a new admin." });
		const userId = String(req.body?.userId || "");
		if (!found.group.members.some((m) => String(m.user) === userId)) return res.status(404).json({ message: "That person isn't in this group." });
		if (userId === req.user.id) return res.json(groupView(await found.group.populate("members.user", PERSON)));
		// Only while the caller is still admin, so two hand-overs at once can't both apply.
		const done = await GroupChat.updateOne({ ...stillAdmin(req), _id: found.group._id, "members.user": userId }, { $set: { admin: userId } });
		if (done.modifiedCount === 0) return res.status(409).json({ message: "The group changed. Please try again." });
		const io = req.app.get("io");
		const shared = await shareGroup(found.group._id, io);
		if (!shared) return gone(res);
		await addNote(shared.group, `${await nameOf(userId)} is now the admin`, io, new Date(), req.user.id);
		res.json(shared.view);
	} catch (err) {
		next(err);
	}
});

router.put("/:groupId/mute", authMiddleware, async (req, res, next) => {
	try {
		if (typeof req.body.muted !== "boolean") return res.status(400).json({ message: "Say true or false for muted." });
		const found = await loadMembership(req, res);
		if (!found) return;
		const after = await GroupChat.findOneAndUpdate({ _id: found.group._id, "members.user": req.user.id }, { $set: { "members.$.muted": req.body.muted } }, { new: true, populate: { path: "members.user", select: PERSON } });
		if (!after) return void (await loadMembership(req, res)); // says why: removed, or the group is gone
		// My other screens (the inbox's mute icon) update at once; muting is mine alone, so only I hear.
		tell(req.app.get("io"), [req.user.id], "groupUpdated", { ...groupView(after), muted: req.body.muted });
		res.json({ muted: req.body.muted });
	} catch (err) {
		next(err);
	}
});

router.put("/:groupId/read", authMiddleware, async (req, res, next) => {
	try {
		const { groupId } = req.params;
		const now = new Date();
		const group = mongoose.isValidObjectId(groupId) &&
			(await GroupChat.findOneAndUpdate({ _id: groupId, "members.user": req.user.id }, { $set: { "members.$.lastReadAt": now } }, { new: true, lean: true, projection: "members.user" }));
		if (!group) return void (await loadMembership(req, res)); // says why
		tell(req.app.get("io"), group.members.map((m) => m.user), "groupRead", { group: String(group._id), user: req.user.id, lastReadAt: now });
		res.json({ lastReadAt: now });
	} catch (err) {
		next(err);
	}
});

module.exports = router;
