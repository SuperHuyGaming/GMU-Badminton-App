const BADGES = {
    FIRST_WIN: { id: "first_win", name: "First Blood", description: "Won your first match!" },
    STREAK_3: { id: "streak_3", name: "On Fire", description: "Won 3 matches in a row." },
    STREAK_5: { id: "streak_5", name: "Unstoppable", description: "Won 5 matches in a row!" },
    MATCHES_10: { id: "matches_10", name: "Regular", description: "Played 10 matches total." },
    MATCHES_50: { id: "matches_50", name: "Veteran", description: "Played 50 matches total." },
};

/**
 * Counts one match for a player: their totals, streak and any badge that earns. The caller saves the user.
 * @param {Object} user - The player's account, changed in place
 * @param {boolean} isWinner - Whether their team won
 * @returns {Array<Object>} the badges they just earned
 */
function recordResult(user, isWinner) {
    user.stats.totalMatches += 1;
    if (isWinner) {
        user.stats.winStreak += 1;
        user.stats.highestWinStreak = Math.max(user.stats.highestWinStreak, user.stats.winStreak);
    } else {
        user.stats.winStreak = 0; // Reset streak on loss
    }

    const earned = [
        [BADGES.FIRST_WIN, isWinner],
        [BADGES.STREAK_3, user.stats.winStreak >= 3],
        [BADGES.STREAK_5, user.stats.winStreak >= 5],
        [BADGES.MATCHES_10, user.stats.totalMatches >= 10],
        [BADGES.MATCHES_50, user.stats.totalMatches >= 50],
    ]
        .filter(([badge, condition]) => condition && !user.badges.includes(badge.id))
        .map(([badge]) => badge);
    for (const badge of earned) user.badges.push(badge.id);
    return earned;
}

module.exports = { recordResult, BADGES };
