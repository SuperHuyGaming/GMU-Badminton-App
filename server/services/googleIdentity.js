// server/services/googleIdentity.js
// Checks a Google ID token with Google's own library: signature (Google's published keys), expiry,
// issuer, and that it was issued for THIS environment's client id. The browser's claims are never
// trusted on their own.
const { OAuth2Client } = require("google-auth-library");

const client = new OAuth2Client();

async function verifyGoogleCredential(credential, clientId) {
	// Without an audience the library would accept tokens issued for ANY Google app.
	if (typeof clientId !== "string" || !clientId.trim()) {
		throw new Error("Google client id is required");
	}
	const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
	const p = ticket.getPayload() || {};
	if (!p.sub || !p.email) throw new Error("Google token has no account id or email");
	return {
		sub: String(p.sub),
		email: String(p.email),
		emailVerified: p.email_verified === true || p.email_verified === "true",
		name: p.name || "",
		givenName: p.given_name || "",
		familyName: p.family_name || "",
		picture: p.picture || "",
		issuedAt: Number(p.iat) || 0,
	};
}

module.exports = { verifyGoogleCredential };
