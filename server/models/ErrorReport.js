// server/models/ErrorReport.js
// Privacy-minimal automatic crash reports grouped by fingerprint.
// Stores no IP address, email, name, auth token, or request body.
const mongoose = require("mongoose");

const NINETY_DAYS_SECONDS = 90 * 24 * 60 * 60;

const errorReportSchema = new mongoose.Schema(
	{
		fingerprint: {
			type: String,
			required: true,
			unique: true,
		},
		message: {
			type: String,
			required: true,
			maxlength: 300,
		},
		stack: {
			type: String,
			default: "",
			maxlength: 4000,
		},
		page: {
			type: String,
			default: "",
			maxlength: 300,
		},
		source: {
			type: String,
			enum: ["render", "window", "promise"],
			default: "window",
		},
		count: {
			type: Number,
			required: true,
			default: 1,
			min: 1,
		},
		status: {
			type: String,
			enum: ["open", "resolved"],
			default: "open",
		},
		firstSeen: {
			type: Date,
			required: true,
			default: Date.now,
		},
		lastSeen: {
			type: Date,
			required: true,
			default: Date.now,
		},
	},
	{ versionKey: false }
);

errorReportSchema.index({ status: 1, lastSeen: -1 });
errorReportSchema.index({ lastSeen: 1 }, { expireAfterSeconds: NINETY_DAYS_SECONDS });

module.exports = mongoose.model("ErrorReport", errorReportSchema);
