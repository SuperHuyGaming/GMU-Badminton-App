// server/services/googleAccounts.js
// Finds, links or creates the member for a verified Google profile.
//
// Signing IN never creates an account: a Google account with no member account gets
// GoogleNoAccount (with the Google name and email, to fill in the sign-up form). Only an explicit
// sign-up, with the names and skill level the person confirmed, creates one. So a deleted account
// stays deleted until its owner signs up again on purpose.
//
// Account takeover guard: anyone can sign up with someone else's email address (sign-up does not
// prove the mailbox). If such an UNCONFIRMED account is linked to the real owner's Google sign-in,
// whoever made it would still know its password. So before linking an unconfirmed account we
// remove its password, sign it out everywhere and stamp credentialsChangedAt (older access tokens
// can then no longer set a password); Google has just proven who owns the email.
const User = require("../models/User");
const RefreshToken = require("../models/RefreshToken");
const { saveNewMember } = require("./memberNumbers");
const { signedInBeforeDeletion } = require("./deletedAccounts");

class GoogleAccountConflict extends Error {}
class GoogleEmailAmbiguous extends Error {}
class GoogleEmailUnverified extends Error {}
class GoogleSignInTooOld extends Error {}
class GoogleNoAccount extends Error {
	constructor(profile) {
		super("No account for this Google account");
		this.profile = profile;
	}
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const anyCase = (email) => new RegExp(`^${escapeRegex(email)}$`, "i");

// The account for an email in any capitals. A confirmed account always wins over unconfirmed
// look-alikes (one of those could be a squatter's); among equals the exact spelling wins; anything
// still ambiguous is refused rather than guessed.
async function findByEmailAnyCase(email, preloaded) {
	const matches = preloaded || (await User.find({ email: anyCase(email) }));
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
	user.pushSubscriptions = [];
	// Sign out before AND after saving: if anything fails in between, no old session survives.
	await RefreshToken.deleteMany({ user: user._id });
	await user.save();
	await RefreshToken.deleteMany({ user: user._id });
	return { user, passwordCleared: hadPassword };
}

async function createFromProfile(profile, email, signup = {}) {
	const clean = (v) => (typeof v === "string" ? v.trim() : "");
	const signupFirst = clean(signup.firstName);
	const signupLast = clean(signup.lastName);
	const firstName = signupFirst || profile.givenName || undefined;
	const lastName = signupLast || profile.familyName || undefined;
	const name =
		(signupFirst && signupLast ? `${signupFirst} ${signupLast}` : "") ||
		profile.name ||
		[profile.givenName, profile.familyName].filter(Boolean).join(" ") ||
		email.split("@")[0];
	const user = new User({
		name,
		firstName,
		lastName,
		...(signup.skillLevel ? { skillLevel: signup.skillLevel } : {}),
		email,
		googleId: profile.sub,
		emailVerified: true,
		emailVerifiedAt: new Date(),
		profilePic: profile.picture || "",
		onboardingComplete: false,
	});
	await saveNewMember(user);
	return user;
}

async function findOrLinkGoogleUser(profile, { signup = null } = {}) {
	if (!profile || !profile.emailVerified) {
		throw new GoogleEmailUnverified("Google email is not verified");
	}

	const linked = await User.findOne({ googleId: profile.sub });
	if (linked) return { user: linked, isNewUser: false, passwordCleared: false };

	const email = String(profile.email).trim().toLowerCase();
	const existing = await findByEmailAnyCase(email);
	if (existing) return { ...(await linkExisting(existing, profile)), isNewUser: false };

	if (!signup) {
		throw new GoogleNoAccount({ email, firstName: profile.givenName || "", lastName: profile.familyName || "" });
	}

	if (await signedInBeforeDeletion(profile)) {
		throw new GoogleSignInTooOld("Google sign-in is from before the account was deleted");
	}

	try {
		return { user: await createFromProfile(profile, email, signup), isNewUser: true, passwordCleared: false };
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
	anyCase,
	findOrLinkGoogleUser,
	findByEmailAnyCase,
	GoogleAccountConflict,
	GoogleEmailAmbiguous,
	GoogleEmailUnverified,
	GoogleNoAccount,
	GoogleSignInTooOld,
};
