const mongoose = require("mongoose");
const { encrypt, decrypt } = require("../utils/encryption");

// One message in a group chat. "system" messages are the small notes like "Bob left".
// Content is encrypted at rest, like one-to-one messages.
const groupMessageSchema = new mongoose.Schema({
	group: { type: mongoose.Schema.Types.ObjectId, ref: "GroupChat", required: true },
	sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
	// On a system note: who did the thing ("Huy renamed the group"). It isn't unread for them.
	actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
	kind: { type: String, enum: ["text", "photo", "system"], default: "text" },
	content: { type: String, default: "" },
	photoUrl: { type: String, default: "" },
	clientMessageId: { type: String, trim: true, maxlength: 64 },
	timestamp: { type: Date, default: Date.now },
	isFlagged: { type: Boolean, default: false },
	flagReason: { type: String, default: "" },
	toxicityScore: { type: Number, default: 0 },
	isDeletedByAdmin: { type: Boolean, default: false },
	// Members who reported this message, once each. Kept after an admin dismisses the flag, so the
	// same member can't push it back into the queue.
	reports: {
		type: [
			{
				by: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
				reason: { type: String, default: "", maxlength: 300 },
				at: { type: Date, default: Date.now },
				_id: false,
			},
		],
		default: [],
	},
});

// The same order the pages are read in, so the database doesn't have to load and sort a whole chat.
groupMessageSchema.index({ group: 1, timestamp: -1, _id: -1 });
groupMessageSchema.index({ isFlagged: 1, timestamp: -1, _id: -1 });
groupMessageSchema.index(
	{ sender: 1, clientMessageId: 1 },
	{ unique: true, partialFilterExpression: { clientMessageId: { $type: "string" } } }
);

groupMessageSchema.pre("save", function () {
	// Content is always readable text here (the hooks below decrypt whatever is loaded or saved), so even
	// a message someone starts with "ENC:" gets encrypted.
	if (this.isModified("content") && this.content) {
		this.content = encrypt(this.content);
	}
});

const decryptDoc = (doc) => {
	if (doc && typeof doc.content === "string" && doc.content.startsWith("ENC:")) doc.content = decrypt(doc.content);
};
groupMessageSchema.post("find", (docs) => docs?.forEach(decryptDoc));
groupMessageSchema.post("findOne", decryptDoc);
groupMessageSchema.post("findOneAndUpdate", decryptDoc);
groupMessageSchema.post("save", decryptDoc);

module.exports = mongoose.model("GroupMessage", groupMessageSchema);
