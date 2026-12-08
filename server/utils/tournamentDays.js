// Tournament days are saved as midnight UTC, with no time of day. Here, a day is over once it has
// ended in Fairfax: 24 hours, plus at most 5 for the time difference.
const HOUR = 60 * 60 * 1000;

// Tournaments dated before this are over.
const overBefore = (now = Date.now()) => new Date(now - 29 * HOUR);

const isDayOnly = (date) => new Date(date).getTime() % (24 * HOUR) === 0;

module.exports = { overBefore, isDayOnly };
