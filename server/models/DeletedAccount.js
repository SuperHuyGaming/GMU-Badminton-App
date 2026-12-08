// Remembers, for two hours, that an account was deleted. A Google sign-in stays valid for about an
// hour, so without this one from before the deletion could create the account again. Only a keyed
// hash is kept, never the email or Google id.
const mongoose = require("mongoose");

const deletedAccountSchema = new mongoose.Schema({
	keyHash: { type: String, required: true, unique: true },
	deletedAt: { type: Date, required: true },
});

deletedAccountSchema.index({ deletedAt: 1 }, { expireAfterSeconds: 2 * 60 * 60 });

module.exports = mongoose.model("DeletedAccount", deletedAccountSchema);
