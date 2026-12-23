// The confirmed spots and waitlist of a rally post: who is in, who moves up when a spot opens.
// Used by the RSVP and edit routes (routes/forum.js) and by account deletion.
const Post = require("../models/Post");
const { sendPushToUser } = require("../utils/pushNotifications");
const { sendNotification } = require("../utils/sendNotification");

const getRallyCapacity = (post) => post?.playerMatchmaking?.slotsNeeded || post?.rsvp?.capacity || 1;

// Aggregation expression: number of confirmed entries in playerMatchmaking.rsvpList
const confirmedRsvpCountExpr = {
	$size: {
		$filter: {
			input: { $ifNull: ["$playerMatchmaking.rsvpList", []] },
			as: "r",
			cond: { $eq: ["$$r.status", "confirmed"] }
		}
	}
};

const loadPostLean = async (postId) => {
	let query = Post.findById(postId);
	if (query && typeof query.lean === "function") query = query.lean();
	return query;
};

// Promotes waitlisted RSVPs in FIFO order while confirmed slots are free.
// Each promotion is a conditional positional update guarded by the confirmed count,
// so concurrent cancellations/joins can never push the rally over capacity.
const promoteWaitlistedRsvps = async (postId, capacity) => {
	const promoted = [];
	let current = await loadPostLean(postId);
	for (let attempt = 0; attempt < 50 && current; attempt++) {
		const list = Array.isArray(current.playerMatchmaking?.rsvpList) ? current.playerMatchmaking.rsvpList : [];
		const confirmedCount = list.filter(r => r.status === "confirmed").length;
		if (confirmedCount >= capacity) break;
		const next = list.find(r => r.status === "waitlist");
		if (!next) break;
		const nextUserId = String(next.userId);

		const updated = await Post.findOneAndUpdate(
			{
				_id: postId,
				"playerMatchmaking.rsvpList": { $elemMatch: { userId: nextUserId, status: "waitlist" } },
				$expr: { $lt: [confirmedRsvpCountExpr, capacity] }
			},
			{
				$set: { "playerMatchmaking.rsvpList.$.status": "confirmed" },
				$pull: { "rsvp.waitlist": nextUserId },
				$addToSet: { "rsvp.attendees": nextUserId }
			},
			{ returnDocument: "after", lean: true }
		);

		if (updated) {
			promoted.push({ ...next, userId: nextUserId, status: "confirmed" });
			current = updated;
		} else {
			// Lost a race (entry changed or slot taken): re-read and re-evaluate
			current = await loadPostLean(postId);
		}
	}
	return promoted;
};

// Recomputes isFilled from the stored list in a single pipeline update and returns the fresh post.
const syncRallyFilledFlag = (postId, capacity) => Post.findOneAndUpdate(
	{ _id: postId },
	[{ $set: { "playerMatchmaking.isFilled": { $gte: [confirmedRsvpCountExpr, capacity] } } }],
	{ returnDocument: "after", lean: true, updatePipeline: true }
);

const notifyPromotedRsvps = (io, post, promoted) => {
	for (const entry of promoted || []) {
		const promotedId = String(entry.userId);
		// Fire-and-forget: never block the response on push delivery
		Promise.resolve().then(() => sendPushToUser(promotedId, {
			title: "🏸 You're in! Rally Spot Confirmed",
			body: "A spot opened up and you've been promoted from the waitlist!",
			url: `/community?postId=${post._id}`
		})).catch(err => console.error("[Push] Error sending waitlist promotion push:", err?.message || err));

		Promise.resolve().then(() => sendNotification(
			io,
			promotedId,
			"You've been promoted from the waitlist to confirmed for a badminton rally!",
			`/community?postId=${post._id}`
		)).catch(err => console.error("[Notify] Error sending waitlist promotion notification:", err?.message || err));

		if (io) {
			io.to(promotedId).emit("waitlistPromoted", {
				postId: post._id,
				userId: promotedId,
				status: "confirmed"
			});
		}
	}
};

module.exports = {
	confirmedRsvpCountExpr,
	getRallyCapacity,
	loadPostLean,
	notifyPromotedRsvps,
	promoteWaitlistedRsvps,
	syncRallyFilledFlag,
};
