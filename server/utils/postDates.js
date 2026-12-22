// Dates in tournament posts and web pages, which often leave out the year.

const DAY = 24 * 60 * 60 * 1000;

const currentYear = () => new Date().getUTCFullYear();

// "Nov 14" with no year is the next one. If it passed in the last three months it is an old post,
// so the past date is returned and the caller drops it.
function dateWithoutYear(monthDay) {
    const since = Date.now() - 90 * DAY;
    const firstYear = new Date(since).getUTCFullYear();
    const dates = [firstYear, firstYear + 1].map((year) => new Date(`${monthDay}, ${year} UTC`));
    return dates.find((date) => date.getTime() >= since) || null;
}

// True when the text names a year that is over. A season such as "2026-27" lasts into its second year.
function namesPastYear(text) {
    const years = String(text || "").matchAll(/\b(20[1-9]\d)\b(?:\s*[-–/]\s*(?:20)?(\d{2})\b)?/g);
    return [...years].some(([, first, second]) => {
        const isSeason = Number(second) === (Number(first) + 1) % 100;
        return Number(first) + (isSeason ? 1 : 0) < currentYear();
    });
}

module.exports = { currentYear, dateWithoutYear, namesPastYear };
