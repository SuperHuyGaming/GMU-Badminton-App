// See models/DeletedAccount.js.
const crypto = require("crypto");
const DeletedAccount = require("../models/DeletedAccount");
const { JWT_SECRET } = require("../config/jwtSecret");

const hash = (text) => crypto.createHmac("sha256", JWT_SECRET).update(`deleted-account:${text}`).digest("hex");

const keysFor = ({ googleId, email }) => [
	...(googleId ? [hash(`google:${googleId}`)] : []),
	...(email ? [hash(`email:${String(email).trim().toLowerCase()}`)] : []),
];

async function rememberDeletedAccount(user) {
	const deletedAt = new Date();
	for (const keyHash of keysFor(user)) {
		await DeletedAccount.updateOne({ keyHash }, { $set: { deletedAt } }, { upsert: true });
	}
}

// True when this Google sign-in happened before its account was deleted (iat is whole seconds).
async function signedInBeforeDeletion({ sub, email, issuedAt }) {
	const records = await DeletedAccount.find({ keyHash: { $in: keysFor({ googleId: sub, email }) } }).lean();
	return records.some((r) => !(issuedAt * 1000 > new Date(r.deletedAt).getTime()));
}

module.exports = { rememberDeletedAccount, signedInBeforeDeletion };
