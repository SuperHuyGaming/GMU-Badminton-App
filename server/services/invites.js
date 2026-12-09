// server/services/invites.js
// Invite links: each member has a personal code; whoever joins with it becomes their friend.
// Email sign-ups only become friends once the email is confirmed (so throwaway addresses can't
// pile onto someone's friends list); Google sign-ups are already confirmed.
const crypto = require("crypto");
const User = require("../models/User");
const Notification = require("../models/Notification");
const { writeFriendPair } = require("../utils/friendPairWrite");

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"; // no look-alikes (0/O, 1/l/I)
const CODE_RE = /^[A-Za-z0-9]{8}$/;

const newCode = () => Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");

const isInviteCode = (code) => typeof code === "string" && CODE_RE.test(code);

// The member's code, created on first use. Two tabs asking at once still end up with one code.
async function inviteCodeFor(userId) {
	const user = await User.findById(userId, "inviteCode");
	if (!user) return null;
	if (user.inviteCode) return user.inviteCode;
	await User.updateOne({ _id: userId, inviteCode: { $exists: false } }, { $set: { inviteCode: newCode() } });
	return (await User.findById(userId, "inviteCode"))?.inviteCode || null;
}

// A fresh code; the old link stops working.
async function resetInviteCode(userId) {
	const code = newCode();
	const result = await User.updateOne({ _id: userId }, { $set: { inviteCode: code } });
	return result?.matchedCount === 0 ? null : code;
}

const findInviter = (code) => (isInviteCode(code) ? User.findOne({ inviteCode: code }, "firstName name profilePic") : null);

// Makes the two friends and tells the inviter. Never throws: an invite problem must not fail sign-up.
async function befriend(newUser, inviterId, io) {
	try {
		const newId = newUser._id;
		if (!inviterId || String(inviterId) === String(newId)) return false;
		await writeFriendPair(User, {
			first: { filter: { _id: newId }, update: { $addToSet: { friends: inviterId } }, undo: { $pull: { friends: inviterId } } },
			second: { filter: { _id: inviterId }, update: { $addToSet: { friends: newId } }, requireMatch: true },
		});
		const notif = await Notification.create({
			targetUserId: String(inviterId),
			message: `${newUser.name} joined from your invite. You're now friends.`,
			link: `/profile/${newId}`,
			type: "INVITE_JOINED",
			actorId: String(newId),
		});
		io?.to(String(inviterId)).emit("newNotification", notif);
		return true;
	} catch (err) {
		console.error("Invite friend link failed:", err?.message || err);
		return false;
	}
}

// A confirmed new account (Google): friends right away.
async function befriendInviter(newUser, code, io) {
	try {
		const inviter = await findInviter(code);
		return inviter ? befriend(newUser, inviter._id, io) : false;
	} catch (err) {
		console.error("Invite lookup failed:", err?.message || err);
		return false;
	}
}

// An email sign-up, before it's saved: remember who invited them until the email is confirmed.
async function rememberInviter(user, code) {
	try {
		const inviter = await findInviter(code);
		if (inviter) user.invitedBy = inviter._id;
	} catch (err) {
		console.error("Invite lookup failed:", err?.message || err);
	}
}

// Their email is now confirmed: make the remembered friendship, once.
async function claimInvite(userId, io) {
	try {
		const before = await User.findOneAndUpdate(
			{ _id: userId, invitedBy: { $exists: true } },
			{ $unset: { invitedBy: 1 } },
			{ projection: { invitedBy: 1, name: 1 } }
		);
		return before?.invitedBy ? befriend(before, before.invitedBy, io) : false;
	} catch (err) {
		console.error("Invite claim failed:", err?.message || err);
		return false;
	}
}

module.exports = { inviteCodeFor, resetInviteCode, findInviter, befriendInviter, rememberInviter, claimInvite, isInviteCode };
