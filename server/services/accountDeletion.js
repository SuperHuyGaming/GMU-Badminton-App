// server/services/accountDeletion.js
// Permanently deletes a member and what they made. Used by "Delete my account" and by the admin
// delete, so both remove the same things.
//
// Deleted: sessions and one-time links, their posts (with those posts' replies, feed items and
// bookmarks), their replies, comments, reactions, likes and sign-ups on other posts, direct
// messages they sent or received, marketplace listings, coach chats, notifications to or from
// them, their place in other members' friend lists, court check-ins, and finally the account.
// Kept: shared records other people rely on (match results, tournaments, feedback).
//
// Sessions go first so the member can't act while the rest is removed; the account goes last so
// a failure part-way leaves an account that can simply be deleted again (every step is repeatable).
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const AuthToken = require("../models/AuthToken");
const Post = require("../models/Post");
const Reply = require("../models/Reply");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const ActivityFeed = require("../models/ActivityFeed");
const EquipmentListing = require("../models/EquipmentListing");
const CoachChat = require("../models/CoachChat");
const Court = require("../models/Court");
const feedCache = require("../utils/feedCache");

async function deleteAccount(userId) {
	const id = String(userId);

	await RefreshToken.deleteMany({ user: id });
	await AuthToken.deleteMany({ userId: id });

	const ownPosts = await Post.find({ authorId: id }).select("_id").lean();
	const postIds = ownPosts.map((p) => p._id);

	// Their part of other people's posts. Nested paths ("comments.$[]...") and the whole
	// "comments" array can't be changed in one update, so these are two steps. The "$[]" step only
	// touches posts that have comments: Mongo refuses it on a post with no comments array.
	await Post.updateMany(
		{ "comments.0": { $exists: true } },
		{
			$pull: {
				"comments.$[].replies": { authorId: id },
				"comments.$[].reactions": { userId: id },
				"comments.$[].likedBy": id,
			},
		}
	);
	await Post.updateMany(
		{
			$or: [
				{ "comments.authorId": id },
				{ "reactions.userId": id },
				{ likedBy: id },
				{ "rsvp.attendees": id },
				{ "rsvp.waitlist": id },
				{ "playerMatchmaking.rsvpList.userId": id },
			],
		},
		{
			$pull: {
				comments: { authorId: id },
				reactions: { userId: id },
				likedBy: id,
				"rsvp.attendees": id,
				"rsvp.waitlist": id,
				"playerMatchmaking.rsvpList": { userId: id },
			},
		}
	);

	await Post.deleteMany({ authorId: id });
	await Reply.deleteMany({ $or: [{ authorId: id }, { postId: { $in: postIds } }] });
	await ActivityFeed.deleteMany({ $or: [{ authorId: id }, { referenceId: { $in: postIds } }] });
	if (postIds.length > 0) {
		await User.updateMany(
			{ $or: [{ bookmarkedPosts: { $in: postIds } }, { savedPosts: { $in: postIds } }] },
			{ $pull: { bookmarkedPosts: { $in: postIds }, savedPosts: { $in: postIds } } }
		);
	}

	await Message.deleteMany({ $or: [{ sender: id }, { receiver: id }] });
	await EquipmentListing.deleteMany({ sellerId: id });
	await CoachChat.deleteMany({ userId: id });
	await Notification.deleteMany({ $or: [{ targetUserId: id }, { actorId: id }] });

	await User.updateMany(
		{ $or: [{ friends: id }, { friendRequests: id }, { sentFriendRequests: id }] },
		{ $pull: { friends: id, friendRequests: id, sentFriendRequests: id } }
	);
	await Court.updateMany(
		{ "recreationalOccupancy.checkedInUsers.userId": id },
		{ $pull: { "recreationalOccupancy.checkedInUsers": { userId: id } } }
	);

	const { deletedCount } = await User.deleteOne({ _id: id });
	feedCache.invalidateFeed();

	return { deleted: deletedCount > 0, postsDeleted: postIds.length };
}

module.exports = { deleteAccount };
