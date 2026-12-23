// The id the app gives each chat message it sends, so that sending it again after a lost reply doesn't post it
// twice. Older versions of the app send none.
module.exports = (raw) => {
	if (raw === undefined) return { ok: true, value: undefined };
	if (typeof raw !== "string") return { ok: false };
	const value = raw.trim();
	if (!value || raw.length > 64) return { ok: false };
	return { ok: true, value };
};
