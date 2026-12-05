// server/services/googleAccounts.js
// Finds, links or creates the member for a verified Google profile.
//
// Account takeover guard: anyone can sign up with someone else's email address (sign-up does not
// prove the mailbox). If such an UNCONFIRMED account is linked to the real owner's Google sign-in,
// whoever made it would still know its password. So before linking an unconfirmed account we
// remove its password and sign it out everywhere; Google has just proven who owns the email.
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");

class GoogleAccountConflict extends Error {}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function findByEmailAnyCase(email) {
	const matches = await User.find({ email: new RegExp(`^${escapeRegex(email)}$`, "i") });
	if (!matches || matches.length === 0) return null;
	if (matches.length === 1) return matches[0];
	// Older accounts may differ only in capitals: use the exact match, never guess.
	const exact = matches.find((u) => u.email === email);
	if (exact) return exact;
	throw new GoogleAccountConflict("Several accounts use this email with different capitals");
}

async function linkExisting(user, profile) {
	if (user.googleId && user.googleId !== profile.sub) {
		throw new GoogleAccountConflict("Account is linked to a different Google account");
	}
	user.googleId = profile.sub;
	if (!user.profilePic && profile.picture) user.profilePic = profile.picture;
	if (!user.emailVerified) {
		user.password = undefined;
		user.emailVerified = true;
		user.emailVerifiedAt = new Date();
		user.credentialsChangedAt = new Date();
		await user.save();
		await RefreshToken.deleteMany({ user: user._id });
		return user;
	}
	await user.save();
	return user;
}

async function createFromProfile(profile, email) {
	const name = profile.name || [profile.givenName, profile.familyName].filter(Boolean).join(" ") || email.split("@")[0];
	const user = new User({
		name,
		firstName: profile.givenName || undefined,
		lastName: profile.familyName || undefined,
		internalId: `UID-${Math.floor(10000 + Math.random() * 90000)}`,
		email,
		googleId: profile.sub,
		emailVerified: true,
		emailVerifiedAt: new Date(),
		profilePic: profile.picture || "",
		onboardingComplete: false,
	});
	await user.save();
	return user;
}

async function findOrLinkGoogleUser(profile) {
	if (!profile || !profile.emailVerified) {
		throw new Error("Google email is not verified");
	}

	const linked = await User.findOne({ googleId: profile.sub });
	if (linked) return { user: linked, isNewUser: false };

	const email = String(profile.email).trim().toLowerCase();
	const existing = await findByEmailAnyCase(email);
	if (existing) return { user: await linkExisting(existing, profile), isNewUser: false };

	try {
		return { user: await createFromProfile(profile, email), isNewUser: true };
	} catch (err) {
		// Two first sign-ins at once: the other request created it; use that account.
		if (err && err.code === 11000) {
			const winner = await User.findOne({ googleId: profile.sub });
			if (winner) return { user: winner, isNewUser: false };
		}
		throw err;
	}
}

module.exports = { findOrLinkGoogleUser, GoogleAccountConflict };
