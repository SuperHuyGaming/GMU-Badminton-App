// server/services/googleAccounts.js
// Finds, links or creates the member for a verified Google profile.
//
// Account takeover guard: anyone can sign up with someone else's email address (sign-up does not
// prove the mailbox). If such an UNCONFIRMED account is linked to the real owner's Google sign-in,
// whoever made it would still know its password. So before linking an unconfirmed account we
// remove its password, sign it out everywhere and stamp credentialsChangedAt (older access tokens
// can then no longer set a password); Google has just proven who owns the email.
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");

class GoogleAccountConflict extends Error {}
class GoogleEmailAmbiguous extends Error {}
class GoogleEmailUnverified extends Error {}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The account for an email in any capitals. A confirmed account always wins over unconfirmed
// look-alikes (one of those could be a squatter's); among equals the exact spelling wins; anything
// still ambiguous is refused rather than guessed.
async function findByEmailAnyCase(email, preloaded) {
	const matches = preloaded || (await User.find({ email: new RegExp(`^${escapeRegex(email)}$`, "i") }));
	if (!matches || matches.length === 0) return null;

	const confirmed = matches.filter((u) => u.emailVerified);
	const pool = confirmed.length > 0 ? confirmed : matches;
	if (pool.length === 1) return pool[0];
	const exact = pool.find((u) => u.email === email);
	if (exact) return exact;
	throw new GoogleEmailAmbiguous("Several accounts use this email with different capitals");
}

async function linkExisting(user, profile) {
	if (user.googleId && user.googleId !== profile.sub) {
		throw new GoogleAccountConflict("Account is linked to a different Google account");
	}
	user.googleId = profile.sub;
	if (!user.profilePic && profile.picture) user.profilePic = profile.picture;

	if (user.emailVerified) {
		await user.save();
		return { user, passwordCleared: false };
	}

	const hadPassword = Boolean(user.password);
	user.password = undefined;
	user.emailVerified = true;
	user.emailVerifiedAt = new Date();
	user.credentialsChangedAt = new Date();
	// Sign out before AND after saving: if anything fails in between, no old session survives.
	await RefreshToken.deleteMany({ user: user._id });
	await user.save();
	await RefreshToken.deleteMany({ user: user._id });
	return { user, passwordCleared: hadPassword };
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
		throw new GoogleEmailUnverified("Google email is not verified");
	}

	const linked = await User.findOne({ googleId: profile.sub });
	if (linked) return { user: linked, isNewUser: false, passwordCleared: false };

	const email = String(profile.email).trim().toLowerCase();
	const existing = await findByEmailAnyCase(email);
	if (existing) return { ...(await linkExisting(existing, profile)), isNewUser: false };

	try {
		return { user: await createFromProfile(profile, email), isNewUser: true, passwordCleared: false };
	} catch (err) {
		if (err && err.code === 11000) {
			// Two first sign-ins at once: the other request created it; use that account.
			const winner = await User.findOne({ googleId: profile.sub });
			if (winner) return { user: winner, isNewUser: false, passwordCleared: false };
			// Someone signed up with this email meanwhile: link to it instead.
			const raced = await findByEmailAnyCase(email);
			if (raced) return { ...(await linkExisting(raced, profile)), isNewUser: false };
		}
		throw err;
	}
}

module.exports = {
	findOrLinkGoogleUser,
	findByEmailAnyCase,
	GoogleAccountConflict,
	GoogleEmailAmbiguous,
	GoogleEmailUnverified,
};
