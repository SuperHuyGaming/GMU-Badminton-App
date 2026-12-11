const mongoose = require("mongoose");

// A group chat: friends talking together. The creator is the admin. Each member keeps their own
// join time (they only see messages from then on), last-read time and mute switch.
const memberSchema = new mongoose.Schema(
	{
		user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
		joinedAt: { type: Date, default: Date.now },
		lastReadAt: { type: Date, default: Date.now },
		muted: { type: Boolean, default: false },
		// When this member last got a phone notification from the group (at most one per 5 minutes).
		lastPushAt: { type: Date, default: null },
	},
	{ _id: false },
);

const groupChatSchema = new mongoose.Schema({
	name: { type: String, default: "", maxlength: 50, trim: true },
	members: { type: [memberSchema], default: [] },
	admin: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
	createdAt: { type: Date, default: Date.now },
	lastActivityAt: { type: Date, default: Date.now },
});

groupChatSchema.index({ "members.user": 1, lastActivityAt: -1 });

module.exports = mongoose.model("GroupChat", groupChatSchema);
