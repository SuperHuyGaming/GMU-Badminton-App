// What a confirmed match changes: the players' ratings, stats and badges.
const mongoose = require("mongoose");
const Match = require("../models/Match");
const User = require("../models/User");
const { applyInactivityDecay, updatePlayerGlicko2 } = require("../utils/glicko2");
const { recordResult } = require("./gamification");

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * Sets the new rating of everyone in the match and returns what each gained or lost.
 * A side plays as one: its average against the other side's decides how much of a surprise the result was,
 * for both teammates alike. Each then moves from their own rating, and further the less we know about them.
 */
function rateMatch(type, winners, losers, now = new Date()) {
	if (!winners.length || !losers.length) return []; // everyone on a side deleted their account
	const kind = type === "singles" ? "singles" : "doubles";
	const side = (users) => {
		const players = users.map((user) => {
			const { rating, rd, volatility, lastMatchDate } = user.glicko[kind];
			return { user, own: applyInactivityDecay({ rating, rd, volatility, lastMatchDate }, now) };
		});
		return {
			players,
			rating: mean(players.map((p) => p.own.rating)),
			rd: Math.sqrt(mean(players.map((p) => p.own.rd ** 2)) / players.length),
		};
	};
	const won = side(winners);
	const lost = side(losers);

	const move = (team, others, score) =>
		team.players.map(({ user, own }) => {
			const next = updatePlayerGlicko2({ ...own, rating: team.rating }, [{ rating: others.rating, rd: others.rd, score }]);
			const rating = Math.round(own.rating + next.rating - team.rating);
			Object.assign(user.glicko[kind], { rating, rd: next.rd, volatility: next.volatility, lastMatchDate: now });
			return { userId: user._id, change: rating - own.rating };
		});
	return [...move(won, lost, 1), ...move(lost, won, 0)];
}

/**
 * Confirms a pending match and applies it, all in one database transaction: either everything is saved or
 * nothing, and two answers to one match at the same moment can't both count. Returns the match and any new
 * badges, or null if it was already confirmed or disputed.
 */
async function confirmMatch(matchId) {
	let done = null;
	// Runs again from the start if another write got in between, so everything is read inside.
	await mongoose.connection.transaction(async (session) => {
		done = null;
		const match = await Match.findOneAndUpdate({ _id: matchId, status: "pending" }, { $set: { status: "confirmed" } }, { returnDocument: "after", session });
		if (!match) return;
		const players = await User.find({ _id: { $in: [...match.team1, ...match.team2] } }, null, { session });
		const on = (team) => players.filter((p) => team.some((id) => id.equals(p._id)));
		const [winners, losers] = match.winner === "team1" ? [on(match.team1), on(match.team2)] : [on(match.team2), on(match.team1)];

		match.eloChanges = rateMatch(match.type, winners, losers);
		const badges = [];
		for (const user of [...winners, ...losers]) {
			for (const badge of recordResult(user, winners.includes(user))) badges.push({ userId: String(user._id), badge });
			await user.save({ session });
		}
		await match.save({ session });
		done = { match, badges };
	});
	return done;
}

module.exports = { rateMatch, confirmMatch };
