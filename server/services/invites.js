// server/services/invites.js
// Invite links: each member has one lasting code; whoever signs up with it becomes their friend.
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

const findInviter = (code) => (isInviteCode(code) ? User.findOne({ inviteCode: code }, "firstName name profilePic") : null);

// Called right after an account is created. Never throws: an invite problem must not fail sign-up.
async function befriendInviter(newUser, code, io) {
	try {
		const inviter = await findInviter(code);
		if (!inviter || String(inviter._id) === String(newUser._id)) return false;
		const inviterId = inviter._id;
		const newId = newUser._id;
		await writeFriendPair(User, {
			first: { filter: { _id: newId }, update: { $addToSet: { friends: inviterId } } },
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

module.exports = { inviteCodeFor, findInviter, befriendInviter, isInviteCode };
