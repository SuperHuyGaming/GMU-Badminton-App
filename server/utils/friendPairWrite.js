// server/utils/friendPairWrite.js
// Every friend change touches two user documents. This writes them so that:
// - the first write can be a "claim": its filter only matches if the state is still what the
//   route checked (e.g. the request is still pending). If someone else changed it a moment
//   ago (cancel vs accept at the same instant), nothing is written and the route answers
//   cleanly instead of making two people friends after a confirmed cancel;
// - without a transaction, a failed second write undoes the first, so the two users never
//   disagree (a one-way friendship would leak FRIENDS_ONLY posts);
// - inside a transaction, the session is passed through and rollback is the transaction's job.

class FriendStateChangedError extends Error {
	constructor(message = "That changed a moment ago. Please refresh and try again.", status = 409) {
		super(message);
		this.name = "FriendStateChangedError";
		this.status = status;
	}
}

// Two transactions updating the same user at once: MongoDB aborts one with a write conflict.
const isWriteConflict = (err) =>
	Boolean(
		err &&
			(err.code === 112 ||
				err.codeName === "WriteConflict" ||
				(typeof err.hasErrorLabel === "function" && err.hasErrorLabel("TransientTransactionError")))
	);

const updateOne = (User, filter, update, session) =>
	session ? User.updateOne(filter, update, { session }) : User.updateOne(filter, update);

/**
 * @param {import("mongoose").Model} User
 * @param {{
 *   first: { filter: object, update: object, undo?: object, claim?: boolean, lostMessage?: string, lostStatus?: number },
 *   second: { filter: object, update: object },
 *   session?: import("mongoose").ClientSession,
 * }} plan
 */
async function writeFriendPair(User, { first, second, session }) {
	const firstResult = await updateOne(User, first.filter, first.update, session);
	// A result without matchedCount (test doubles) counts as done, not as a lost claim.
	if (first.claim && firstResult && firstResult.matchedCount === 0) {
		throw new FriendStateChangedError(first.lostMessage, first.lostStatus);
	}

	try {
		await updateOne(User, second.filter, second.update, session);
	} catch (err) {
		if (!session && first.undo) {
			try {
				await User.updateOne({ _id: first.filter._id }, first.undo);
			} catch (undoErr) {
				console.error("[friends] could not undo a half-finished friend change; the two users may disagree", {
					firstUser: String(first.filter._id),
					secondUser: String(second.filter._id),
					error: undoErr?.message || String(undoErr),
				});
			}
		}
		throw err;
	}
}

module.exports = { writeFriendPair, FriendStateChangedError, isWriteConflict };
