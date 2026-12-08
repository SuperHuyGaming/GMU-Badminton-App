// Shared by the admin lists: page numbers, search text and dates from the query string.
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_PAGE = 10000;

const whole = (value, fallback, max) => {
	const n = Number.parseInt(value, 10);
	return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
};

const readPage = (query = {}) => {
	const page = whole(query.page, 1, MAX_PAGE);
	const limit = whole(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
	return { page, limit, skip: (page - 1) * limit };
};

// A case-insensitive "contains" match, or null when there is nothing to search for. Anything that
// isn't plain text (?q[$ne]=) is ignored, and special characters are matched literally.
const readSearch = (value) => {
	const text = typeof value === "string" ? value.trim().slice(0, 100) : "";
	return text ? { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } : null;
};

const readDate = (value) => {
	if (typeof value !== "string" || !value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
};

module.exports = { readPage, readSearch, readDate };
