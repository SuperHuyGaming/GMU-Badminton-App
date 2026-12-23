// server/services/accountDeletion.js
// Permanently deletes a member and what they made. Used by "Delete my account" and by the admin
// delete, so both remove the same things.
//
// Deleted: sessions and one-time links, their posts (with those posts' replies, feed items and
// bookmarks), their replies, comments, reactions, likes and sign-ups on other posts, marketplace
// listings, coach chats, notifications to or from them, their place in other members' friend
// lists, court check-ins, their place in group chats, and finally the account.
// Kept: direct and group messages (others still see the conversation, with this account shown as
// unavailable) and shared records other people rely on (match results, tournaments, feedback).
//
// Order matters so a failure part-way can simply be retried: sessions first; things that hang off
// the member's posts before the posts themselves (a retry finds the posts again); the account last.
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const AuthToken = require("../models/AuthToken");
const Post = require("../models/Post");
const Reply = require("../models/Reply");
const Notification = require("../models/Notification");
const ActivityFeed = require("../models/ActivityFeed");
const EquipmentListing = require("../models/EquipmentListing");
const CoachChat = require("../models/CoachChat");
const Court = require("../models/Court");
const { rememberDeletedAccount } = require("./deletedAccounts");
const { leaveAllGroups } = require("./groupMembership");
const { getRallyCapacity, notifyPromotedRsvps, promoteWaitlistedRsvps, syncRallyFilledFlag } = require("./rallySpots");
const feedCache = require("../utils/feedCache");

// Clean-up edits must not look like the other members changed their own documents.
const QUIET = { timestamps: false };

// The member's traces on other people's posts. Each removal only touches posts that contain the
// member in exactly that place, so a post with a missing or odd field elsewhere is never edited,
// and nested lists use array filters that match the member (never "$[]" over every comment).
const traceRemovals = (id) => [
	[{ "comments.replies.likedBy": id }, { $pull: { "comments.$[c].replies.$[r].likedBy": id } }, [{ "c.replies.likedBy": id }, { "r.likedBy": id }]],
	[{ "comments.replies.reactions.userId": id }, { $pull: { "comments.$[c].replies.$[r].reactions": { userId: id } } }, [{ "c.replies.reactions.userId": id }, { "r.reactions.userId": id }]],
	[{ "comments.replies.authorId": id }, { $pull: { "comments.$[c].replies": { authorId: id } } }, [{ "c.replies.authorId": id }]],
	[{ "comments.reactions.userId": id }, { $pull: { "comments.$[c].reactions": { userId: id } } }, [{ "c.reactions.userId": id }]],
	[{ "comments.likedBy": id }, { $pull: { "comments.$[c].likedBy": id } }, [{ "c.likedBy": id }]],
	[{ "comments.authorId": id }, { $pull: { comments: { authorId: id } } }],
	[{ "reactions.userId": id }, { $pull: { reactions: { userId: id } } }],
	[{ likedBy: id }, { $pull: { likedBy: id } }],
	[{ "rsvp.attendees": id }, { $pull: { "rsvp.attendees": id } }],
	[{ "rsvp.waitlist": id }, { $pull: { "rsvp.waitlist": id } }],
	[{ "playerMatchmaking.rsvpList.userId": id }, { $pull: { "playerMatchmaking.rsvpList": { userId: id } } }],
];

const DAY = 24 * 60 * 60 * 1000;
// A rally that is over must not tell anyone "you're in": a day after its date, or a week after it
// was posted when it has none.
const isRallyOver = (post) => {
	const { rallyDate } = post.playerMatchmaking;
	return Date.now() > (rallyDate ? new Date(rallyDate).getTime() + DAY : new Date(post.createdAt).getTime() + 7 * DAY);
};

// Other people's posts that lost something of the member's: a spot freed in a coming rally goes
// to the first person waiting, and the post's row in the community feed is written again.
async function refreshPosts(postIds, io) {
	for (const postId of postIds) {
		try {
			let post = await Post.findById(postId).lean();
			if (!post) continue;
			if (post.playerMatchmaking?.rsvpList?.length && !isRallyOver(post)) {
				const capacity = getRallyCapacity(post);
				const promoted = await promoteWaitlistedRsvps(postId, capacity);
				post = (await syncRallyFilledFlag(postId, capacity)) || post;
				notifyPromotedRsvps(io, post, promoted);
			}
			await Post.syncFeedRow(post);
		} catch (err) {
			// The account must still go, even if one post's row stays out of date.
			console.error("Account deletion: could not refresh a post:", err?.message || err);
		}
	}
}

async function deleteAccount(userId, { io } = {}) {
	const id = String(userId);

	try {
		await RefreshToken.deleteMany({ user: id });
		await AuthToken.deleteMany({ userId: id });

		const ownPosts = await Post.find({ authorId: id }).select("_id").lean();
		const postIds = ownPosts.map((p) => p._id);

		const removals = traceRemovals(id);
		const touched = await Post.find({ authorId: { $ne: id }, $or: removals.map(([filter]) => filter) }).select("_id").lean();
		for (const [filter, update, arrayFilters] of removals) {
			await Post.updateMany(
				{ ...filter, authorId: { $ne: id } },
				update,
				arrayFilters ? { ...QUIET, arrayFilters } : QUIET
			);
		}
		await refreshPosts(touched.map((p) => p._id), io);

		await Reply.deleteMany({ $or: [{ authorId: id }, { postId: { $in: postIds } }] });
		await ActivityFeed.deleteMany({ $or: [{ authorId: id }, { referenceId: { $in: postIds } }] });
		if (postIds.length > 0) {
			await User.updateMany(
				{ $or: [{ bookmarkedPosts: { $in: postIds } }, { savedPosts: { $in: postIds } }] },
				{ $pull: { bookmarkedPosts: { $in: postIds }, savedPosts: { $in: postIds } } },
				QUIET
			);
		}
		await Post.deleteMany({ authorId: id });

		// Direct messages stay, like on Facebook: the other person keeps the conversation and sees
		// this account as unavailable (routes/messages.js). Nobody can read it as the deleted member.
		await EquipmentListing.deleteMany({ sellerId: id });
		await CoachChat.deleteMany({ userId: id });
		await Notification.deleteMany({ $or: [{ targetUserId: id }, { actorId: id }] });

		await User.updateMany(
			{ $or: [{ friends: id }, { friendRequests: id }, { sentFriendRequests: id }] },
			{ $pull: { friends: id, friendRequests: id, sentFriendRequests: id } },
			QUIET
		);
		await Court.updateMany(
			{ "recreationalOccupancy.checkedInUsers.userId": id },
			{ $pull: { "recreationalOccupancy.checkedInUsers": { userId: id } } },
			QUIET
		);

		const account = await User.findOne({ _id: id }, "email googleId name");
		// Out of every group chat: their messages stay (shown as from an unavailable user), the next
		// member takes over as admin, and a group left empty is deleted.
		await leaveAllGroups(id, account?.name, io);

		// Just before the account goes, so there is never a moment when neither exists.
		if (account) await rememberDeletedAccount(account);
		const { deletedCount } = await User.deleteOne({ _id: id });
		// Once more, in case a friend added them to a group during the steps above.
		await leaveAllGroups(id, account?.name, io);
		return { deleted: deletedCount > 0, postsDeleted: postIds.length };
	} finally {
		// Even after a failure part-way, posts or comments may already be gone.
		feedCache.invalidateFeed();
	}
}

module.exports = { deleteAccount };
