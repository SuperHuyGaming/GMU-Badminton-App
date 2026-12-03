// server/models/Notification.js
const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
	targetUserId: { type: String, required: true },
	message: { type: String, required: true },
	link: { type: String, required: true },
	read: { type: Boolean, default: false },
	time: { type: Date, default: Date.now },
	// Optional: what kind of event this is and who caused it, so it can be found again
	// (e.g. to take back a friend-request notification when the request is cancelled).
	type: { type: String },
	actorId: { type: String },
});

notificationSchema.index({ targetUserId: 1, time: -1 });
notificationSchema.index({ targetUserId: 1, read: 1 });
notificationSchema.index({ targetUserId: 1, type: 1, actorId: 1 });

module.exports = mongoose.model("Notification", notificationSchema);
