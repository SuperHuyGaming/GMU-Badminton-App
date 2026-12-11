const mongoose = require("mongoose");

// One entry each time an admin opens a private chat: who, whose chat, when and why. It is also that
// admin's pass to read the chat until it expires. Entries are kept; nothing in the app edits them.
const chatAccessSchema = new mongoose.Schema({
	admin: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
	// Kept as written, so the log still names an admin whose account is later deleted.
	adminName: { type: String, required: true },
	people: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], required: true },
	// Set when the chat is a group: the pass then opens only that group. People are its members then.
	group: { type: mongoose.Schema.Types.ObjectId, ref: "GroupChat", default: null },
	reason: { type: String, required: true, maxlength: 300 },
	openedAt: { type: Date, default: Date.now },
	expiresAt: { type: Date, required: true },
});

chatAccessSchema.index({ openedAt: -1, _id: -1 });

module.exports = mongoose.model("ChatAccess", chatAccessSchema);
