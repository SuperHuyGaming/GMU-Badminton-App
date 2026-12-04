// server/utils/siteUrl.js
// The site address used in emailed links: the first FRONTEND_URL entry (staging and local set their
// own), else the production site.
const PRODUCTION_SITE_URL = "https://gmubadmintonschedule.bentruong.dev";

const getSiteUrl = () =>
	(process.env.FRONTEND_URL || PRODUCTION_SITE_URL)
		.split(",")
		.map((s) => s.trim().replace(/\/+$/, ""))
		.filter(Boolean)[0] || PRODUCTION_SITE_URL;

module.exports = { getSiteUrl, PRODUCTION_SITE_URL };
