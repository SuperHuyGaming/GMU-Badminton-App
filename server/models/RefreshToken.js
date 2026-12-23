const mongoose = require("mongoose");

const refreshTokenSchema = new mongoose.Schema({
	token: { type: String, required: true, unique: true },
	user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
	expiryDate: { type: Date, required: true },
});

// Signing out everywhere, changing the password and deleting the account look sessions up by member.
refreshTokenSchema.index({ user: 1 });

const DAY_MS = 24 * 60 * 60 * 1000;
// How long a sign-in lasts after the app was last used.
const SESSION_MS = 30 * DAY_MS;

refreshTokenSchema.statics.createToken = async function (user) {
	let _token = require("crypto").randomBytes(40).toString("hex");

	let _object = new this({
		token: _token,
		user: user._id,
		expiryDate: new Date(Date.now() + SESSION_MS),
	});

	let refreshToken = await _object.save();

	return refreshToken.token;
};

// The app was used, so the time starts again. Once a day is enough. It never brings back a session that was
// signed out meanwhile, and a problem here must not sign anyone out.
refreshTokenSchema.statics.extend = async function (session) {
	if (session.expiryDate?.getTime() - Date.now() > SESSION_MS - DAY_MS) return;
	try {
		await this.updateOne({ _id: session._id }, { $set: { expiryDate: new Date(Date.now() + SESSION_MS) } });
	} catch (err) {
		console.error("Could not extend a session:", err?.message || err);
	}
};

refreshTokenSchema.statics.verifyExpiration = (token) => {
	return token.expiryDate.getTime() < new Date().getTime();
};

module.exports = mongoose.model("RefreshToken", refreshTokenSchema);
