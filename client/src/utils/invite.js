// The invite code a visitor arrived with, kept for a week so signing up later still counts.
const KEY = "inviteCode";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export const saveInviteCode = (code) => {
	try {
		localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
	} catch {
		/* storage off: the invite just won't count */
	}
};

export const pendingInviteCode = () => {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) || "null");
		return saved && Date.now() - saved.at < KEEP_MS ? saved.code : null;
	} catch {
		return null;
	}
};

export const clearInviteCode = () => {
	try {
		localStorage.removeItem(KEY);
	} catch {
		/* storage off: nothing was saved */
	}
};

export const inviteLink = (code) => `${window.location.origin}/join/${code}`;
