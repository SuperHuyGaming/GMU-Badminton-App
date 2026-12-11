const mongoose = require("mongoose");
const { encrypt, decrypt } = require("../utils/encryption");

// One message in a group chat. "system" messages are the small notes like "Bob left".
// Content is encrypted at rest, like one-to-one messages.
const groupMessageSchema = new mongoose.Schema({
	group: { type: mongoose.Schema.Types.ObjectId, ref: "GroupChat", required: true },
	sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
	kind: { type: String, enum: ["text", "photo", "system"], default: "text" },
	content: { type: String, default: "" },
	photoUrl: { type: String, default: "" },
	timestamp: { type: Date, default: Date.now },
	isFlagged: { type: Boolean, default: false },
	flagReason: { type: String, default: "" },
	toxicityScore: { type: Number, default: 0 },
	isDeletedByAdmin: { type: Boolean, default: false },
});

groupMessageSchema.index({ group: 1, timestamp: -1 });
groupMessageSchema.index({ isFlagged: 1, timestamp: -1 });

groupMessageSchema.pre("save", function () {
	if (this.isModified("content") && this.content && !this.content.startsWith("ENC:")) {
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
