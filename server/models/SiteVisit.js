// server/models/SiteVisit.js
// Privacy-minimal visit records: only a SHA-256 hash of a random browser UUID
// plus firstSeen and lastSeen timestamps. No IP, user agent, or user ID is stored.
const mongoose = require("mongoose");

const siteVisitSchema = new mongoose.Schema(
	{
		visitorHash: {
			type: String,
			required: true,
			unique: true,
		},
		firstSeen: {
			type: Date,
			required: true,
			default: Date.now,
			index: true,
		},
		lastSeen: {
			type: Date,
			required: true,
			default: Date.now,
			index: true,
		},
	},
	{ versionKey: false }
);

module.exports = mongoose.model("SiteVisit", siteVisitSchema);
