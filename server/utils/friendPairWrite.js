// server/utils/friendPairWrite.js
// Every friend change touches two user documents. This writes them so that:
// - the first write can be a "claim": its filter only matches if the state is still what the
//   route checked (e.g. the request is still pending). If someone else changed it a moment
//   ago (cancel vs accept at the same instant), nothing is written and the route answers
//   cleanly instead of making two people friends after a confirmed cancel;
// - the second write can require a match too (the other user must still exist / still be in
//   the expected state);
// - without a transaction, a failed second write undoes the first, but only if the first one
//   actually changed something, so an undo never invents state that did not exist;
// - inside a transaction, the session is passed through and rollback is the transaction's job.

class FriendStateChangedError extends Error {
	constructor(message = "That changed a moment ago. Please refresh and try again.", status = 409) {
		super(message);
		this.name = "FriendStateChangedError";
		this.status = status;
	}
}

// The second write failed and so did the undo: the two users may now disagree. Deliberately not
// a write conflict, so callers never retry on top of a half-applied change.
class HalfFinishedFriendChangeError extends Error {
	constructor(cause) {
		super("A friend change stopped halfway and could not be undone.");
		this.name = "HalfFinishedFriendChangeError";
		this.cause = cause;
	}
}

// Two transactions updating the same user at once: MongoDB aborts one with a write conflict.
const isWriteConflict = (err) =>
	Boolean(
		err &&
			!(err instanceof HalfFinishedFriendChangeError) &&
			(err.code === 112 ||
				err.codeName === "WriteConflict" ||
				(typeof err.hasErrorLabel === "function" && err.hasErrorLabel("TransientTransactionError")))
	);

const updateOne = (User, filter, update, session) =>
	session ? User.updateOne(filter, update, { session }) : User.updateOne(filter, update);

// A result without counts (test doubles) counts as "matched and changed".
const matchedNothing = (result) => Boolean(result) && result.matchedCount === 0;
const changedNothing = (result) => Boolean(result) && result.modifiedCount === 0;

/**
 * @param {import("mongoose").Model} User
 * @param {{
 *   first: { filter: object, update: object, undo?: object, claim?: boolean, lostMessage?: string, lostStatus?: number },
 *   second: { filter: object, update: object, requireMatch?: boolean, lostMessage?: string, lostStatus?: number },
 *   session?: import("mongoose").ClientSession,
 * }} plan
 */
async function writeFriendPair(User, { first, second, session }) {
	const firstResult = await updateOne(User, first.filter, first.update, session);
	if (first.claim && matchedNothing(firstResult)) {
		throw new FriendStateChangedError(first.lostMessage, first.lostStatus);
	}

	try {
		const secondResult = await updateOne(User, second.filter, second.update, session);
		if (second.requireMatch && matchedNothing(secondResult)) {
			throw new FriendStateChangedError(second.lostMessage, second.lostStatus);
		}
	} catch (err) {
		if (!session && first.undo && !changedNothing(firstResult)) {
			try {
				await User.updateOne({ _id: first.filter._id }, first.undo);
			} catch (undoErr) {
				console.error("[friends] could not undo a half-finished friend change; the two users may disagree", {
					firstUser: String(first.filter._id),
					secondUser: String(second.filter._id),
					error: undoErr?.message || String(undoErr),
				});
				throw new HalfFinishedFriendChangeError(err);
			}
		}
		throw err;
	}
}

module.exports = { writeFriendPair, FriendStateChangedError, HalfFinishedFriendChangeError, isWriteConflict };
