const { recordResult, BADGES } = require("../services/gamification");

describe("Gamification Service", () => {
    let user;

    beforeEach(() => {
        user = { stats: { totalMatches: 0, winStreak: 0, highestWinStreak: 0 }, badges: [] };
    });

    it("should increment totalMatches and winStreak for a winner", () => {
        recordResult(user, true);

        expect(user.stats.totalMatches).toBe(1);
        expect(user.stats.winStreak).toBe(1);
        expect(user.stats.highestWinStreak).toBe(1);
    });

    it("should reset winStreak but increment totalMatches for a loser", () => {
        user.stats.winStreak = 3; // They were on a streak
        user.stats.highestWinStreak = 3;

        recordResult(user, false);

        expect(user.stats.totalMatches).toBe(1);
        expect(user.stats.winStreak).toBe(0); // Reset
        expect(user.stats.highestWinStreak).toBe(3); // Unchanged
    });

    it("should award FIRST_WIN badge on first win", () => {
        const earned = recordResult(user, true);

        expect(user.badges).toContain(BADGES.FIRST_WIN.id);
        expect(earned).toContain(BADGES.FIRST_WIN);
    });

    it("should award STREAK_3 badge when win streak hits 3", () => {
        user.stats.winStreak = 2; // About to win the 3rd

        const earned = recordResult(user, true);

        expect(user.stats.winStreak).toBe(3);
        expect(user.badges).toContain(BADGES.STREAK_3.id);
        expect(earned).toContain(BADGES.STREAK_3);
    });

    it("should award MATCHES_10 badge on 10th match, win or lose", () => {
        user.stats.totalMatches = 9;

        const earned = recordResult(user, false); // Loses 10th match

        expect(user.stats.totalMatches).toBe(10);
        expect(user.badges).toContain(BADGES.MATCHES_10.id);
        expect(earned).toContain(BADGES.MATCHES_10);
    });

    it("should not award the same badge twice", () => {
        user.badges = [BADGES.FIRST_WIN.id]; // Already has first win

        const earned = recordResult(user, true); // Wins again

        expect(earned).toEqual([]);
        expect(user.badges.length).toBe(1); // Still only 1 badge
    });
});
