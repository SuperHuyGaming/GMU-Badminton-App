const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Message = require("../models/Message");
const User = require("../models/User");
const { authMiddleware } = require("../middleware/auth");
const { analyzeContent } = require("../utils/aiModeration");
const { decrypt } = require("../utils/encryption");
const { formatMessagePushBody } = require("../utils/messagePreview");
const { sendPushToUser } = require("../utils/pushNotifications");

const { censored } = require("../utils/censored");
const { markPhoto } = require("../utils/ourPhoto");
const parseClientMessageId = require("../utils/clientMessageId");

// A message as the two people in the chat get it.
const forReader = (message) => markPhoto(censored(message));

const MESSAGE_SELECT = "_id sender receiver content clientMessageId read timestamp isFlagged flagReason toxicityScore isDeletedByAdmin";

const sendMessagePushNotification = ({ receiverId, senderId, senderName, content }) =>
	sendPushToUser(receiverId, {
		title: `New message from ${senderName}`,
		body: formatMessagePushBody(content, 50),
		url: senderId ? `/messages?userId=${encodeURIComponent(senderId)}` : "/messages",
		...(senderId && { tag: `dm-${senderId}` }),
	});

// GET: all recent conversations (latest message per friend)
router.get("/recent/:userId", authMiddleware, async (req, res, next) => {
	try {
		const { userId } = req.params;

		if (!mongoose.isValidObjectId(userId)) {
			return res.status(400).json({ message: "Invalid user ID format." });
		}

		const currentUserId = (req.user.id || req.user.userId).toString();
		// Admins too: they read other people's chats through routes/adminChats.js, which logs it.
		if (currentUserId !== userId) {
			return res.status(403).json({ message: "Unauthorized to access these conversations." });
		}

		const userObjectId = new mongoose.Types.ObjectId(userId);

		// Group per conversation partner in MongoDB so we only load the latest message per chat
		const rows = await Message.aggregate([
			{
				$match: {
					$or: [{ sender: userObjectId }, { receiver: userObjectId }],
				},
			},
			{ $sort: { timestamp: -1 } },
			{
				$group: {
					_id: {
						$cond: [{ $eq: ["$sender", userObjectId] }, "$receiver", "$sender"],
					},
					lastMessage: { $first: "$$ROOT" },
					unreadCount: {
						$sum: {
							$cond: [
								{
									$and: [
										{ $eq: ["$receiver", userObjectId] },
										{ $ne: ["$read", true] },
									],
								},
								1,
								0,
							],
						},
					},
				},
			},
			{ $sort: { "lastMessage.timestamp": -1 } },
		]);

		if (rows.length === 0) {
			return res.json([]);
		}

		// Look up the people on the other side. One whose account was deleted keeps the
		// conversation, shown as unavailable (like Facebook), instead of the chat vanishing.
		const otherIds = rows
			.map((row) => row._id)
			.filter((id) => id != null && String(id) !== userId);
		const people = otherIds.length > 0
			? await User.find({ _id: { $in: otherIds } }).select("_id name profilePic lastActive").lean()
			: [];
		const byId = new Map(people.map((p) => [String(p._id), p]));
		const personFor = (id) =>
			id === userId
				? { _id: userId }
				: byId.get(id) || { _id: id, name: "Unavailable user", profilePic: "", unavailable: true };

		const recentChats = rows
			.map((row) => {
				const msg = row.lastMessage || {};
				const senderId = String(msg.sender);
				const receiverId = String(msg.receiver);
				const otherId = String(row._id);
				const content = typeof msg.content === "string" && msg.content.startsWith("ENC:")
					? decrypt(msg.content)
					: msg.content;

				return {
					friend: personFor(otherId),
					lastMessage: {
						...forReader({ ...msg, content }),
						sender: personFor(senderId),
						receiver: personFor(receiverId),
					},
					unreadCount: row.unreadCount || 0,
				};
			})
			.sort((a, b) => new Date(b.lastMessage.timestamp) - new Date(a.lastMessage.timestamp));

		res.json(recentChats);
	} catch (error) {
		next(error);
	}
});

// GET: conversation history between two users (Paginated)
router.get("/:userId/:friendId", authMiddleware, async (req, res, next) => {
	try {
		const { userId, friendId } = req.params;

		if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(friendId)) {
			return res.status(400).json({ message: "Invalid user ID format." });
		}

		const currentUserId = (req.user.id || req.user.userId).toString();
		if (currentUserId !== userId && currentUserId !== friendId) {
			return res.status(403).json({ message: "Unauthorized to access this conversation." });
		}

		const page = Math.max(1, parseInt(req.query.page, 10) || 1);
		const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
		const skip = (page - 1) * limit;
		const isPeek = req.query.peek === "1" || req.query.peek === "true";

		// Sort by descending timestamp to get the newest messages first
		let messages = await Message.find({
			$or: [
				{ sender: userId, receiver: friendId },
				{ sender: friendId, receiver: userId },
			],
		})
			.select(MESSAGE_SELECT)
			.sort({ timestamp: -1 })
			.skip(skip)
			.limit(limit)
			.lean();

		// Reverse the array so the frontend renders them top-down chronologically
		messages = messages.reverse().map(forReader);

		// Mark unread messages as read only for the actual recipient on page 1 (never on peek)
		if (page === 1 && !isPeek && currentUserId === userId) {
			const io = req.app.get("io");
			try {
				// Saved before responding: the client refetches its unread counts right after this.
				const updateResult = await Message.updateMany(
					{ sender: friendId, receiver: userId, read: false },
					{ $set: { read: true } }
				);
				if (updateResult && updateResult.modifiedCount > 0 && io) {
					io.to(friendId).emit("messagesRead", { readerId: userId });
				}
			} catch (err) {
				console.error("Failed to mark messages as read:", err);
			}
		}

		res.json({
			messages,
			hasMore: messages.length === limit,
			page
		});
	} catch (error) {
		next(error);
	}
});



// POST: send message
const xss = require("xss");
const rateLimit = require("express-rate-limit");
const { perUserKey } = require("../utils/perUserKey");

const messageLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 100,
	keyGenerator: perUserKey,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many messages sent, please slow down." }
});

router.post("/", authMiddleware, messageLimiter, async (req, res, next) => {
	try {
		const currentUserId = (req.user.id || req.user.userId).toString();
		const { receiverId, content } = req.body;
		const parsedClientId = parseClientMessageId(req.body.clientMessageId);
		if (!parsedClientId.ok) {
			return res.status(400).json({ message: "Invalid message ID." });
		}
		const clientMessageId = parsedClientId.value;
		
		if (!content || typeof content !== "string" || !content.trim()) {
			return res.status(400).json({ message: "Message content cannot be empty." });
		}
		if (content.trim().length > 2000) {
			return res.status(400).json({ message: "Message content cannot exceed 2000 characters." });
		}

		if (!receiverId || !mongoose.isValidObjectId(receiverId)) {
			return res.status(400).json({ message: "Valid receiver ID is required." });
		}

		if (receiverId.toString() === currentUserId) {
			return res.status(400).json({ message: "Cannot send message to yourself." });
		}

		// A deleted account keeps its old conversations but can't receive new messages.
		if (!(await User.exists({ _id: receiverId }))) {
			return res.status(404).json({ message: "This account is no longer available." });
		}

		// Strictly enforce sender is the authenticated user to prevent sender spoofing
		const senderId = currentUserId;
		const findSavedByClientId = () =>
			Message.findOne({ sender: senderId, clientMessageId })
				.populate("sender", "_id name profilePic")
				.populate("receiver", "_id name profilePic");

		if (clientMessageId) {
			const existing = await findSavedByClientId();
			if (existing) {
				if (String(existing.receiver?._id ?? existing.receiver) !== String(receiverId)) {
					return res.status(409).json({ message: "Duplicate message ID." });
				}
				return res.json(forReader(existing));
			}
		}

		const cleanContent = xss(content.trim());
		
		const mlResult = await analyzeContent(cleanContent);
		
		const msg = new Message({
			sender: senderId,
			receiver: receiverId,
			content: cleanContent,
			...(clientMessageId && { clientMessageId }),
			isFlagged: mlResult.isFlagged,
			flagReason: mlResult.reason,
			toxicityScore: mlResult.score || 0
		});
		try {
			await msg.save();
		} catch (saveErr) {
			if (clientMessageId && saveErr && saveErr.code === 11000) {
				const dup = await findSavedByClientId();
				if (dup) {
					if (String(dup.receiver?._id ?? dup.receiver) !== String(receiverId)) {
						return res.status(409).json({ message: "Duplicate message ID." });
					}
					return res.json(forReader(dup));
				}
			}
			throw saveErr;
		}
		
		const populatedMsg = forReader(await Message.findById(msg._id).populate("sender", "_id name profilePic").populate("receiver", "_id name profilePic"));

		// Emit socket event
		const io = req.app.get("io");
		if (io) {
			io.to(receiverId).emit("privateMessage", populatedMsg);
			io.to(senderId).emit("privateMessage", populatedMsg);
		}

		res.json(populatedMsg);

		// Web Push Notification in the background so the response never waits on push delivery
		if (!msg.isFlagged) {
			sendMessagePushNotification({
				receiverId,
				senderId,
				senderName: populatedMsg?.sender?.name || "Someone",
				content,
			}).catch((err) => {
				console.error("Background Push Notification Error:", err);
			});
		}
	} catch (error) {
		next(error);
	}
});

// POST: report message
router.post("/report/:msgId", authMiddleware, async (req, res, next) => {
	try {
		if (!mongoose.isValidObjectId(req.params.msgId)) {
			return res.status(400).json({ message: "Invalid message ID format." });
		}

		const msg = await Message.findById(req.params.msgId);
		if (!msg) return res.status(404).json({ message: "Message not found" });
		
		if (![msg.sender, msg.receiver].map(String).includes(String(req.user.id))) {
			return res.status(403).json({ message: "You can only report messages from your own chats." });
		}
		msg.isFlagged = true;
		msg.flagReason = "Reported by user";
		await msg.save();
		
		res.json({ message: "Message reported successfully" });
	} catch (error) {
		next(error);
	}
});

// PUT: mark all messages from a friend as read
router.put("/read/:userId/:friendId", authMiddleware, async (req, res, next) => {
	try {
		const { userId, friendId } = req.params;

		if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(friendId)) {
			return res.status(400).json({ message: "Invalid user ID format." });
		}

		const currentUserId = (req.user.id || req.user.userId).toString();
		if (currentUserId !== userId) {
			return res.status(403).json({ message: "Unauthorized to update read status for another user." });
		}

		const result = await Message.updateMany(
			{ sender: friendId, receiver: userId, read: false },
			{ $set: { read: true } }
		);
		if (result.modifiedCount > 0) {
			const io = req.app.get("io");
			if (io) io.to(friendId).emit("messagesRead", { readerId: userId });
		}
		res.json({ message: "Messages marked as read" });
	} catch (error) {
		next(error);
	}
});

module.exports = router;
