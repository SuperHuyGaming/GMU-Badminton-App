// Tournament days are saved as midnight UTC, with no time of day. Here, a day is over once it has
// ended in Fairfax: 24 hours, plus at most 5 for the time difference.
const HOUR = 60 * 60 * 1000;

// Tournaments dated before this are over.
const overBefore = (now = Date.now()) => new Date(now - 29 * HOUR);

const isDayOnly = (date) => new Date(date).getTime() % (24 * HOUR) === 0;

// Saturday and Sunday in Fairfax, as tournament days are saved: this weekend's until Sunday is over there.
const thisWeekend = (now = new Date()) => {
	const today = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)}T00:00:00Z`);
	const day = today.getUTCDay();
	const saturday = new Date(today.getTime() + (day === 0 ? -1 : 6 - day) * 24 * HOUR);
	return { saturday, monday: new Date(saturday.getTime() + 48 * HOUR) };
};

module.exports = { overBefore, isDayOnly, thisWeekend };
