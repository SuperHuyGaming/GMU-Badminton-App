const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const User = require("../models/User");
const { authMiddleware } = require("../middleware/auth");
const Notification = require("../models/Notification");
const { executeWithTransactionOrFallback } = require("../utils/transactionHelper");
const { writeFriendPair, FriendStateChangedError, isWriteConflict } = require("../utils/friendPairWrite");
const feedCache = require("../utils/feedCache");
const {
	getIdempotentResult,
	markIdempotentInFlight,
	setIdempotentCompleted,
	clearIdempotentKey
} = require("../utils/idempotency");

const extractIdempotencyKey = (req) => {
	return req.headers["idempotency-key"] || req.headers["x-idempotency-key"] || req.body?.idempotencyKey || null;
};

const toIdString = (item) => {
	if (!item) return null;
	const raw = item._id !== undefined ? item._id : item;
	if (!raw) return null;
	const str = typeof raw.toString === "function" ? raw.toString() : String(raw);
	return str && str !== "[object Object]" ? str : null;
};

const safeIncludesId = (arr, idToFind) => {
	const target = toIdString(idToFind);
	if (!target || !Array.isArray(arr)) return false;
	return arr.some(item => toIdString(item) === target);
};

const safePushUnique = (arr, idToAdd) => {
	if (!arr || !Array.isArray(arr)) return;
	const target = toIdString(idToAdd);
	if (!target) return;
	if (!safeIncludesId(arr, target)) {
		arr.push(idToAdd);
	}
};

const clearBidirectionalRequests = (userA, userB) => {
	const idA = toIdString(userA?._id || userA);
	const idB = toIdString(userB?._id || userB);
	if (!idA || !idB || idA === idB) return;

	if (userA && userA.friendRequests) userA.friendRequests.pull(idB);
	if (userA && userA.sentFriendRequests) userA.sentFriendRequests.pull(idB);
	if (userB && userB.friendRequests) userB.friendRequests.pull(idA);
	if (userB && userB.sentFriendRequests) userB.sentFriendRequests.pull(idA);
};

// A friendship change alters which FRIENDS_ONLY posts both users may see: drop their cached feeds.
const invalidateFriendFeeds = (...userIds) => {
	try {
		if (typeof feedCache.invalidateUserFeeds === "function") {
			feedCache.invalidateUserFeeds(...userIds.map(toIdString));
		} else if (typeof feedCache.invalidateFeed === "function") {
			feedCache.invalidateFeed();
		}
	} catch (err) {
		console.error("Feed cache invalidation error (friends):", err?.message || err);
	}
};

// Two people acting on the same request at once: answer cleanly instead of with a 500.
const respondToFriendRace = (error, res) => {
	if (error instanceof FriendStateChangedError) {
		res.status(error.status).json({ message: error.message });
		return true;
	}
	if (isWriteConflict(error)) {
		res.status(409).json({ message: "That changed a moment ago. Please refresh and try again." });
		return true;
	}
	return false;
};

const FRIEND_REQUEST_NOTIFICATION = "friend_request";

// Both users' writes for one friend change, inside a transaction when the database has them.
// MongoDB asks for a transaction to be retried after a write conflict (two changes to the same
// user at once): try up to 3 times; each retry re-checks the claim, so it can't double-apply.
const FRIEND_CHANGE_ATTEMPTS = 3;
const writeFriendChange = async (plan) => {
	for (let attempt = 1; ; attempt++) {
		try {
			return await executeWithTransactionOrFallback({
				transactionFn: (session) => writeFriendPair(User, { ...plan, session }),
				fallbackFn: () => writeFriendPair(User, plan),
			});
		} catch (err) {
			if (attempt < FRIEND_CHANGE_ATTEMPTS && isWriteConflict(err)) {
				// A short, slightly random pause lets the other change commit before we try again.
				await new Promise((resolve) => setTimeout(resolve, 15 * attempt + Math.floor(Math.random() * 20)));
				continue;
			}
			throw err;
		}
	}
};

// After a lost claim: are they friends now? Then that is the honest answer to give.
const areFriendsNow = async (userId, otherId) =>
	typeof User.exists === "function" ? Boolean(await User.exists({ _id: userId, friends: otherId })) : false;

const alreadyFriendsIfSo = async (claimError, userId, otherId) => {
	if (claimError instanceof FriendStateChangedError && (await areFriendsNow(userId, otherId))) {
		return new FriendStateChangedError("Already friends", 400);
	}
	return claimError;
};

// When a request is cancelled, take its notification back and tell both sides' open tabs.
const removeFriendRequestNotifications = async (req, requesterId, recipientId, cancelledAt = new Date()) => {
	try {
		// Only notifications created before this cancel: a quick re-send keeps its own.
		const notifs = (await Notification.find({
			targetUserId: recipientId,
			time: { $lte: cancelledAt },
			$or: [
				{ type: FRIEND_REQUEST_NOTIFICATION, actorId: requesterId },
				// Notifications saved before they carried a type.
				{ link: `/profile/${requesterId}`, message: { $regex: /sent you a friend request\.$/ } },
			],
		})) || [];
		const ids = notifs.map((n) => n._id);
		if (ids.length) {
			// Scoped to the recipient too: an id can never reach another user's notification.
			await Notification.deleteMany({ _id: { $in: ids }, targetUserId: recipientId });
			const io = req.app?.get("io") || req.io;
			if (io) for (const id of ids) io.to(recipientId).emit("notificationRemoved", { notifId: toIdString(id) });
		}
	} catch (err) {
		console.error("Friend request notification cleanup error:", err?.message || err);
	}
	// The request itself is already cancelled: say so even if the cleanup above failed.
	const io = req.app?.get("io") || req.io;
	if (io) {
		io.to(recipientId).emit("friendRequestCancelled", { requesterId });
		io.to(requesterId).emit("friendRequestCancelled", { recipientId });
	}
};

// Setup Socket io mapping later in server.js but for API:

// GET: friends and friend requests
router.get("/:userId", authMiddleware, async (req, res, next) => {
	try {
		if (!mongoose.isValidObjectId(req.params.userId)) {
			return res.status(400).json({ message: "Invalid user ID format." });
		}

		const currentUserId = toIdString(req.user.id || req.user.userId);
		const isOwnerOrAdmin = currentUserId === req.params.userId || req.user.role === "admin";
		if (!isOwnerOrAdmin) {
			return res.status(403).json({ message: "Unauthorized to access this user's friend requests." });
		}

		const user = await User.findById(req.params.userId)
			.populate("friends", "_id name profilePic skillLevel lastActive")
			.populate("friendRequests", "_id name profilePic skillLevel")
			.populate("sentFriendRequests", "_id name profilePic skillLevel");

		if (!user) return res.status(404).json({ message: "User not found" });

		res.json({
			friends: (user.friends || []).filter(Boolean),
			friendRequests: (user.friendRequests || []).filter(Boolean),
			sentFriendRequests: (user.sentFriendRequests || []).filter(Boolean),
		});
	} catch (error) {
		next(error);
	}
});

// POST: send friend request
router.post("/request", authMiddleware, async (req, res, next) => {
	const idempotencyKey = extractIdempotencyKey(req);
	try {
		if (idempotencyKey) {
			const cached = await getIdempotentResult(idempotencyKey);
			if (cached) {
				if (cached.status === "in-flight") {
					return res.status(409).json({ message: "Friend request is already being processed." });
				}
				if (cached.status === "completed") {
					return res.status(cached.response?.status || 200).json({ ...cached.response?.body, idempotent: true });
				}
			}
			await markIdempotentInFlight(idempotencyKey);
		}

		const currentUserId = toIdString(req.user.id || req.user.userId);
		const requesterId = currentUserId;
		const recipientId = toIdString(req.body.recipientId || req.body.friendId || req.body.targetId);
		
		if (!recipientId || !mongoose.isValidObjectId(recipientId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Valid recipient ID is required." });
		}

		if (requesterId === recipientId) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Cannot add yourself" });
		}

		// Both lookups are independent: run them together to save a database round trip.
		const [requester, recipient] = await Promise.all([User.findById(requesterId), User.findById(recipientId)]);

		if (!requester || !recipient) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(404).json({ message: "User not found" });
		}

		if (safeIncludesId(recipient.friends, requesterId) || safeIncludesId(requester.friends, recipientId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Already friends" });
		}

		// If they already sent YOU a request, just accept it
		if (safeIncludesId(requester.friendRequests, recipientId)) {
			// Claim: their request to us must still be pending (they may have just cancelled it).
			await writeFriendChange({
				first: {
					filter: { _id: requesterId, friendRequests: recipientId },
					update: { $pull: { friendRequests: recipientId, sentFriendRequests: recipientId }, $addToSet: { friends: recipientId } },
					undo: { $pull: { friends: recipientId }, $addToSet: { friendRequests: recipientId } },
					claim: true,
				},
				second: {
					filter: { _id: recipientId },
					update: { $pull: { friendRequests: requesterId, sentFriendRequests: requesterId }, $addToSet: { friends: requesterId } },
					requireMatch: true,
					lostMessage: "User not found",
					lostStatus: 404,
				},
			});
			clearBidirectionalRequests(requester, recipient);
			safePushUnique(requester.friends, recipientId);
			safePushUnique(recipient.friends, requesterId);
			invalidateFriendFeeds(requesterId, recipientId);

			const io = req.app?.get("io") || req.io;
			if (io) {
				io.to(recipientId).emit("friendRequestAccepted", {
					userId: requesterId,
					friend: { _id: requester._id, name: requester.name, profilePic: requester.profilePic, skillLevel: requester.skillLevel }
				});
				io.to(requesterId).emit("friendRequestAccepted", {
					userId: recipientId,
					friend: { _id: recipient._id, name: recipient.name, profilePic: recipient.profilePic, skillLevel: recipient.skillLevel }
				});
			}
			const responseBody = { message: "Friend request accepted automatically" };
			if (idempotencyKey) {
				await setIdempotentCompleted(idempotencyKey, { status: 200, body: responseBody });
			}
			return res.json(responseBody);
		}

		if (safeIncludesId(recipient.friendRequests, requesterId) || safeIncludesId(requester.sentFriendRequests, recipientId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Request already sent" });
		}

		// Claim: no friendship and no request either way in the meantime (two people sending to each
		// other at the same instant would otherwise both "stick"; the loser retries and auto-accepts).
		await writeFriendChange({
			first: {
				filter: {
					_id: recipientId,
					friends: { $ne: requesterId },
					friendRequests: { $ne: requesterId },
					sentFriendRequests: { $ne: requesterId },
				},
				update: { $addToSet: { friendRequests: requesterId } },
				undo: { $pull: { friendRequests: requesterId } },
				claim: true,
			},
			second: {
				filter: { _id: requesterId, friends: { $ne: recipientId }, friendRequests: { $ne: recipientId } },
				update: { $addToSet: { sentFriendRequests: recipientId } },
				requireMatch: true,
			},
		});
		safePushUnique(recipient.friendRequests, requesterId);
		safePushUnique(requester.sentFriendRequests, recipientId);

		// Notify the recipient right away; cancelling removes the notification again.
		const addNotification = async () => {
			try {
				const notif = new Notification({
					targetUserId: recipientId,
					message: `${requester.name} sent you a friend request.`,
					link: `/profile/${requesterId}`,
					type: FRIEND_REQUEST_NOTIFICATION,
					actorId: requesterId,
				});
				await notif.save();

				// Checked after saving: a cancel that ran while we saved could not see this notification,
				// so take it back here instead of leaving an orphan "sent you a friend request".
				const checkRecipient = await User.findById(recipientId);
				if (!checkRecipient || !safeIncludesId(checkRecipient.friendRequests, requesterId)) {
					if (notif._id && typeof Notification.deleteOne === "function") {
						await Notification.deleteOne({ _id: notif._id, targetUserId: recipientId });
					}
					return;
				}

				const io = req.app?.get("io") || req.io;
				if (io) {
					io.to(recipientId).emit("newNotification", notif);
					io.to(recipientId).emit("friendRequestReceived", {
						requesterId,
						requester: {
							_id: requester._id,
							name: requester.name,
							profilePic: requester.profilePic,
							skillLevel: requester.skillLevel
						}
					});
				}
			} catch (err) {
				console.error("Friend request notification error:", err);
			}
		};

		await addNotification();

		const responseBody = { message: "Friend request sent" };
		if (idempotencyKey) {
			await setIdempotentCompleted(idempotencyKey, { status: 200, body: responseBody });
		}
		res.json(responseBody);
	} catch (error) {
		if (idempotencyKey) await clearIdempotentKey(idempotencyKey).catch(() => {});
		if (respondToFriendRace(error, res)) return;
		next(error);
	}
});

// POST: cancel friend request (Undo)
router.post("/cancel", authMiddleware, async (req, res, next) => {
	const idempotencyKey = extractIdempotencyKey(req);
	try {
		if (idempotencyKey) {
			const cached = await getIdempotentResult(idempotencyKey);
			if (cached) {
				if (cached.status === "in-flight") {
					return res.status(409).json({ message: "Friend request is already being processed." });
				}
				if (cached.status === "completed") {
					return res.status(cached.response?.status || 200).json({ ...cached.response?.body, idempotent: true });
				}
			}
			await markIdempotentInFlight(idempotencyKey);
		}

		const requesterId = toIdString(req.user.id || req.user.userId);
		const recipientId = toIdString(req.body.recipientId || req.body.targetId);

		if (!recipientId || !mongoose.isValidObjectId(recipientId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Valid recipient ID is required." });
		}

		// Both lookups are independent: run them together to save a database round trip.
		const [requester, recipient] = await Promise.all([User.findById(requesterId), User.findById(recipientId)]);

		if (!requester || !recipient) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(404).json({ message: "User not found" });
		}

		if (!safeIncludesId(recipient.friendRequests, requesterId) && !safeIncludesId(requester.sentFriendRequests, recipientId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "No pending request to cancel." });
		}

		try {
			// Claim: the request must still be pending on their side (they may have just accepted it).
			await writeFriendChange({
				first: {
					filter: { _id: recipientId, friendRequests: requesterId },
					update: { $pull: { friendRequests: requesterId, sentFriendRequests: requesterId } },
					undo: { $addToSet: { friendRequests: requesterId } },
					claim: true,
					lostMessage: "No pending request to cancel.",
					lostStatus: 400,
				},
				second: {
					filter: { _id: requesterId },
					update: { $pull: { friendRequests: recipientId, sentFriendRequests: recipientId } },
				},
			});
		} catch (claimError) {
			if (claimError instanceof FriendStateChangedError) {
				// Nothing pending on their side any more: just tidy our own stale "sent" entry.
				try {
					await User.updateOne({ _id: requesterId }, { $pull: { sentFriendRequests: recipientId } });
				} catch (tidyError) {
					console.error("Friend request tidy-up error:", tidyError?.message || tidyError);
				}
			}
			throw await alreadyFriendsIfSo(claimError, requesterId, recipientId);
		}
		// Taken after the writes: any notification saved before this moment belongs to this request.
		const cancelledAt = new Date();
		clearBidirectionalRequests(requester, recipient);

		await removeFriendRequestNotifications(req, requesterId, recipientId, cancelledAt);

		const responseBody = { message: "Friend request cancelled successfully" };
		if (idempotencyKey) {
			await setIdempotentCompleted(idempotencyKey, { status: 200, body: responseBody });
		}
		res.json(responseBody);
	} catch (error) {
		if (idempotencyKey) await clearIdempotentKey(idempotencyKey).catch(() => {});
		if (respondToFriendRace(error, res)) return;
		next(error);
	}
});

// POST: accept friend request
router.post("/accept", authMiddleware, async (req, res, next) => {
	const idempotencyKey = extractIdempotencyKey(req);
	try {
		if (idempotencyKey) {
			const cached = await getIdempotentResult(idempotencyKey);
			if (cached) {
				if (cached.status === "in-flight") {
					return res.status(409).json({ message: "Friend request is already being processed." });
				}
				if (cached.status === "completed") {
					return res.status(cached.response?.status || 200).json({ ...cached.response?.body, idempotent: true });
				}
			}
			await markIdempotentInFlight(idempotencyKey);
		}

		const currentUserId = toIdString(req.user.id || req.user.userId);
		const userId = currentUserId;
		const requesterId = toIdString(req.body.requesterId || req.body.friendId || req.body.targetId || req.body.recipientId);

		if (!requesterId || !mongoose.isValidObjectId(requesterId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Valid requester ID is required." });
		}

		// Both lookups are independent: run them together to save a database round trip.
		const [user, requester] = await Promise.all([User.findById(userId), User.findById(requesterId)]);

		if (!user || !requester) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(404).json({ message: "User not found" });
		}

		// Validate that requesterId exists in user.friendRequests
		const hasPendingRequest = safeIncludesId(user.friendRequests, requesterId);
		if (!hasPendingRequest) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "No pending friend request from this user" });
		}

		// Claim: the request must still be pending (the sender may have just cancelled it).
		try {
			await writeFriendChange({
				first: {
					filter: { _id: userId, friendRequests: requesterId },
					update: { $pull: { friendRequests: requesterId, sentFriendRequests: requesterId }, $addToSet: { friends: requesterId } },
					undo: { $pull: { friends: requesterId }, $addToSet: { friendRequests: requesterId } },
					claim: true,
					lostMessage: "No pending friend request from this user",
					lostStatus: 400,
				},
				second: {
					filter: { _id: requesterId },
					update: { $pull: { friendRequests: userId, sentFriendRequests: userId }, $addToSet: { friends: userId } },
					requireMatch: true,
					lostMessage: "User not found",
					lostStatus: 404,
				},
			});
		} catch (claimError) {
			throw await alreadyFriendsIfSo(claimError, userId, requesterId);
		}
		clearBidirectionalRequests(user, requester);
		safePushUnique(user.friends, requesterId);
		safePushUnique(requester.friends, userId);
		invalidateFriendFeeds(userId, requesterId);

		// Add Notification
		const notif = new Notification({
			targetUserId: requesterId,
			message: `${user.name} accepted your friend request!`,
			link: `/profile/${userId}`,
		});
		await notif.save();

		const io = req.app?.get("io") || req.io;
		if (io) {
			io.to(requesterId).emit("newNotification", notif);
			io.to(requesterId).emit("friendRequestAccepted", {
				userId,
				friend: { _id: user._id, name: user.name, profilePic: user.profilePic, skillLevel: user.skillLevel }
			});
			io.to(userId).emit("friendRequestAccepted", {
				userId: requesterId,
				friend: { _id: requester._id, name: requester.name, profilePic: requester.profilePic, skillLevel: requester.skillLevel }
			});
		}

		const responseBody = { message: "Friend request accepted" };
		if (idempotencyKey) {
			await setIdempotentCompleted(idempotencyKey, { status: 200, body: responseBody });
		}
		res.json(responseBody);
	} catch (error) {
		if (idempotencyKey) await clearIdempotentKey(idempotencyKey).catch(() => {});
		if (respondToFriendRace(error, res)) return;
		next(error);
	}
});

// Helper for decline/reject
const handleDeclineOrReject = async (req, res, next) => {
	const idempotencyKey = extractIdempotencyKey(req);
	try {
		if (idempotencyKey) {
			const cached = await getIdempotentResult(idempotencyKey);
			if (cached) {
				if (cached.status === "in-flight") {
					return res.status(409).json({ message: "Friend request is already being processed." });
				}
				if (cached.status === "completed") {
					return res.status(cached.response?.status || 200).json({ ...cached.response?.body, idempotent: true });
				}
			}
			await markIdempotentInFlight(idempotencyKey);
		}

		const currentUserId = toIdString(req.user.id || req.user.userId);
		const userId = currentUserId;
		const targetId = toIdString(req.body.requesterId || req.body.targetId || req.body.friendId || req.body.recipientId);

		if (!targetId || !mongoose.isValidObjectId(targetId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Valid target ID is required." });
		}

		if (userId === targetId) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Cannot decline yourself" });
		}

		// Both lookups are independent: run them together to save a database round trip.
		const [user, target] = await Promise.all([User.findById(userId), User.findById(targetId)]);

		if (!user || !target) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(404).json({ message: "User not found" });
		}

		if (safeIncludesId(user.friends, targetId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Already friends" });
		}

		// The pending request lives on the recipient: claim it there, so this serialises with accept
		// (Profile and Messages use /reject to cancel a request the user sent).
		const iReceivedIt = safeIncludesId(user.friendRequests, targetId);
		const iSentIt = !iReceivedIt && safeIncludesId(user.sentFriendRequests, targetId);
		const [recipientId, senderId] = iSentIt ? [targetId, userId] : [userId, targetId];
		const claimed = iReceivedIt || iSentIt;
		try {
			await writeFriendChange({
				first: {
					filter: claimed ? { _id: recipientId, friendRequests: senderId } : { _id: recipientId },
					update: { $pull: { friendRequests: senderId, sentFriendRequests: senderId } },
					undo: claimed ? { $addToSet: { friendRequests: senderId } } : undefined,
					claim: claimed,
					lostMessage: "No pending friend request.",
					lostStatus: 400,
				},
				second: {
					filter: { _id: senderId },
					update: { $pull: { friendRequests: recipientId, sentFriendRequests: recipientId } },
				},
			});
		} catch (claimError) {
			throw await alreadyFriendsIfSo(claimError, userId, targetId);
		}
		clearBidirectionalRequests(user, target);
		if (iSentIt) {
			// Cancelling my own request: take its notification back, like /cancel does.
			await removeFriendRequestNotifications(req, userId, targetId, new Date());
		}

		const io = req.app?.get("io") || req.io;
		if (io) {
			io.to(targetId).emit("friendRequestDeclined", { userId });
			io.to(userId).emit("friendRequestDeclined", { userId: targetId });
		}

		const responseBody = { message: "Friend request declined" };
		if (idempotencyKey) {
			await setIdempotentCompleted(idempotencyKey, { status: 200, body: responseBody });
		}
		res.json(responseBody);
	} catch (error) {
		if (idempotencyKey) await clearIdempotentKey(idempotencyKey).catch(() => {});
		if (respondToFriendRace(error, res)) return;
		next(error);
	}
};

// POST: decline friend request
router.post("/decline", authMiddleware, handleDeclineOrReject);

// POST: reject/cancel friend request (alias)
router.post("/reject", authMiddleware, handleDeclineOrReject);

// POST: remove friend
router.post("/remove", authMiddleware, async (req, res, next) => {
	const idempotencyKey = extractIdempotencyKey(req);
	try {
		if (idempotencyKey) {
			const cached = await getIdempotentResult(idempotencyKey);
			if (cached) {
				if (cached.status === "in-flight") {
					return res.status(409).json({ message: "Friend request is already being processed." });
				}
				if (cached.status === "completed") {
					return res.status(cached.response?.status || 200).json({ ...cached.response?.body, idempotent: true });
				}
			}
			await markIdempotentInFlight(idempotencyKey);
		}

		const currentUserId = toIdString(req.user.id || req.user.userId);
		const userId = currentUserId;
		const friendId = toIdString(req.body.friendId || req.body.targetId || req.body.recipientId);

		if (!friendId || !mongoose.isValidObjectId(friendId)) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(400).json({ message: "Valid friend ID is required." });
		}

		// Both lookups are independent: run them together to save a database round trip.
		const [user, friend] = await Promise.all([User.findById(userId), User.findById(friendId)]);

		if (!user || !friend) {
			if (idempotencyKey) await clearIdempotentKey(idempotencyKey);
			return res.status(404).json({ message: "User not found" });
		}

		// The removed person loses access first. If the second write then fails, only the person who
		// asked to unfriend still has the other in their list (never the reverse), and a retry, which
		// is just two idempotent pulls, finishes the job. No undo: it could restore a friendship that
		// someone else ended a moment ago.
		await writeFriendChange({
			first: {
				filter: { _id: friendId },
				update: { $pull: { friends: userId, friendRequests: userId, sentFriendRequests: userId } },
			},
			second: {
				filter: { _id: userId },
				update: { $pull: { friends: friendId, friendRequests: friendId, sentFriendRequests: friendId } },
			},
		});
		if (user.friends) user.friends.pull(friendId);
		if (friend.friends) friend.friends.pull(userId);
		clearBidirectionalRequests(user, friend);
		invalidateFriendFeeds(userId, friendId);

		const io = req.app?.get("io") || req.io;
		if (io) {
			io.to(userId).emit("friendRemoved", { friendId });
			io.to(friendId).emit("friendRemoved", { friendId: userId });
		}

		const responseBody = { message: "Friend removed" };
		if (idempotencyKey) {
			await setIdempotentCompleted(idempotencyKey, { status: 200, body: responseBody });
		}
		res.json(responseBody);
	} catch (error) {
		if (idempotencyKey) await clearIdempotentKey(idempotencyKey).catch(() => {});
		if (respondToFriendRace(error, res)) return;
		next(error);
	}
});

const escapeRegex = (string) => {
	if (typeof string !== "string") return "";
	return string.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// GET: search users. Members who hide from search are only found by their friends.
router.get("/search/:query", authMiddleware, async (req, res, next) => {
	try {
		const rawQuery = (req.params.query || "").trim();
		if (!rawQuery) {
			return res.json([]);
		}
		const safeQuery = escapeRegex(rawQuery);
		const users = await User.find({
			name: { $regex: safeQuery, $options: "i" },
			$or: [{ hideFromSearch: { $ne: true } }, { friends: req.user.id || req.user.userId }]
		}).select("_id name profilePic skillLevel").limit(10);
		res.json(users);
	} catch (error) {
		next(error);
	}
});

// GET: a member's friends, 20 at a time. ?tab= all (default), mutual (also your friends) or
// recent (newest first); ?search= looks at names.
router.get("/:id/list", authMiddleware, async (req, res, next) => {
	try {
		const targetId = req.params.id;
		if (!mongoose.isValidObjectId(targetId)) {
			return res.status(400).json({ message: "Invalid user ID format." });
		}

		const currentUserId = toIdString(req.user.id || req.user.userId);
		const currentUserIdObj = new mongoose.Types.ObjectId(currentUserId);
		const targetUserIdObj = new mongoose.Types.ObjectId(targetId);

		const targetUser = await User.findById(targetUserIdObj).select("friends friendsListVisibility").lean();
		if (!targetUser) return res.status(404).json({ message: "User not found" });

		const currentUser = await User.findById(currentUserIdObj).select("role friends").lean();
		if (!currentUser) return res.status(404).json({ message: "Current user not found" });

		const isOwner = currentUserId === targetId;
		const isAdmin = currentUser.role === "admin";

		if (!isOwner && !isAdmin) {
			const visibility = targetUser.friendsListVisibility || "Public";
			if (visibility === "Only Me") {
				return res.status(403).json({ message: "Unauthorized to access this user's friends list." });
			} else if (visibility === "Friends Only") {
				const isFriend = await User.exists({ _id: targetUserIdObj, friends: currentUserIdObj });
				if (!isFriend) {
					return res.status(403).json({ message: "Unauthorized to access this user's friends list." });
				}
			}
		}

		const { tab } = req.query;
		const cursor = String(req.query.cursor || "");
		const limit = 20;
		const myFriends = new Set((currentUser.friends || []).map(String));

		// friends is kept in the order people were added.
		let ids = (targetUser.friends || []).map(String);
		if (tab === "mutual") ids = ids.filter((id) => myFriends.has(id));
		if (tab === "recent") ids.reverse();
		else ids.sort();
		const search = escapeRegex(req.query.search);
		if (search) {
			const named = await User.find({ _id: { $in: ids }, name: { $regex: search, $options: "i" } }).select("_id").lean();
			const found = new Set(named.map((u) => String(u._id)));
			ids = ids.filter((id) => found.has(id));
		}

		// Continue after the last one shown, also when that person was removed in the meantime.
		if (cursor && tab !== "recent") ids = ids.filter((id) => id > cursor);
		else if (cursor) ids = ids.includes(cursor) ? ids.slice(ids.indexOf(cursor) + 1) : [];
		const page = ids.slice(0, limit);
		const nextCursor = ids.length > limit ? page[limit - 1] : null;

		const people = await User.find({ _id: { $in: page } })
			.select("name profilePic skillLevel lastActive friends friendRequests sentFriendRequests")
			.lean();
		const byId = new Map(people.map((p) => [String(p._id), p]));
		const includesMe = (list) => safeIncludesId(list, currentUserId);
		const friends = page
			.map((id) => byId.get(id))
			.filter(Boolean) // deleted accounts
			.map((p) => ({
				_id: p._id,
				name: p.name,
				profilePic: p.profilePic,
				skillLevel: p.skillLevel,
				lastActive: p.lastActive,
				mutualFriendsCount: (p.friends || []).filter((id) => myFriends.has(String(id))).length,
				friendshipStatus: includesMe(p.friends)
					? "friends"
					: includesMe(p.sentFriendRequests)
						? "request_received"
						: includesMe(p.friendRequests)
							? "pending"
							: "none",
			}));

		res.json({
			friends,
			nextCursor
		});
	} catch (error) {
		next(error);
	}
});

module.exports = router;
