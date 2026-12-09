// server/models/PlayDay.js
// One member's plan for one Fairfax calendar day: going to the gym, or already there.
const mongoose = require("mongoose");

const playDaySchema = new mongoose.Schema({
	user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
	day: { type: String, required: true }, // YYYY-MM-DD in America/New_York
	status: { type: String, enum: ["going", "here", "off"], required: true }, // "off": cancelled (kept so friends are alerted once a day)
	eta: { type: String, maxlength: 20, default: "" }, // rough time, e.g. "~7 PM"
	hereAt: { type: Date }, // when they said "Here now"
	crowd: { type: String, enum: ["quiet", "normal", "packed"] },
	crowdAt: { type: Date },
	createdAt: { type: Date, default: Date.now },
});

playDaySchema.index({ user: 1, day: 1 }, { unique: true });
playDaySchema.index({ day: 1 });
// Old days are of no use: let MongoDB drop them after a week.
playDaySchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

module.exports = mongoose.model("PlayDay", playDaySchema);
