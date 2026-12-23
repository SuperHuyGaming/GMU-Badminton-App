const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
	sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
	receiver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
	content: { type: String, required: true },
	clientMessageId: { type: String, trim: true, maxlength: 64 },
	read: { type: Boolean, default: false },
	timestamp: { type: Date, default: Date.now },
	isFlagged: { type: Boolean, default: false },
	flagReason: { type: String, default: "" },
	toxicityScore: { type: Number, default: 0 },
	isDeletedByAdmin: { type: Boolean, default: false }
});

// Create compound indexes for faster message retrieval and sorting
messageSchema.index({ sender: 1, receiver: 1, timestamp: -1 });
messageSchema.index({ receiver: 1, sender: 1, timestamp: -1 });
messageSchema.index({ sender: 1, timestamp: -1 });
messageSchema.index({ receiver: 1, timestamp: -1 });
messageSchema.index({ timestamp: -1 });
messageSchema.index({ isFlagged: 1, timestamp: -1 });
messageSchema.index(
	{ sender: 1, clientMessageId: 1 },
	{ unique: true, partialFilterExpression: { clientMessageId: { $type: "string" } } }
);

const { encrypt, decrypt } = require("../utils/encryption");

// Encrypt before saving
messageSchema.pre('save', function () {
    // Text a person typed can start with "ENC:" too, so how it looks doesn't say if it is encrypted.
    // The only text already encrypted here is our own, left by a save that failed and is tried again.
    if (this.isModified('content') && this.content && this.content !== this.$locals.encrypted) {
        this.content = encrypt(this.content);
        this.$locals.encrypted = this.content;
    }
});

// Puts the readable text on a loaded message. That is no edit, so saving the message for another reason
// (a report, a removal) leaves the stored text as it was. Lean results are plain objects.
const showText = (doc) => {
    if (!doc || !doc.content || !doc.content.startsWith('ENC:')) return;
    doc.content = decrypt(doc.content);
    if (typeof doc.unmarkModified === 'function') doc.unmarkModified('content');
};

// Decrypt when retrieving multiple messages
messageSchema.post('find', function (docs) {
    if (docs) docs.forEach(showText);
});

// Decrypt when retrieving a single message
messageSchema.post('findOne', showText);

// Decrypt when updating and retrieving a message
messageSchema.post('findOneAndUpdate', showText);

module.exports = mongoose.model("Message", messageSchema);
