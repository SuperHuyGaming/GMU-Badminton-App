// server/models/AuthToken.js
// One-time links for password reset and email verification. Only the SHA-256 hash of the token is
// stored; the raw token exists only in the emailed link.
const mongoose = require("mongoose");

const authTokenSchema = new mongoose.Schema(
	{
		userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
		type: { type: String, enum: ["reset", "verify"], required: true },
		tokenHash: { type: String, required: true, unique: true },
		expiresAt: { type: Date, required: true },
		usedAt: { type: Date, default: null },
	},
	{ timestamps: true }
);

// MongoDB removes a token an hour after it expires; the extra hour keeps it countable for the
// "3 emails per hour" limit.
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 60 });
authTokenSchema.index({ userId: 1, type: 1, createdAt: -1 });

module.exports = mongoose.model("AuthToken", authTokenSchema);
