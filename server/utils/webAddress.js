// People often leave out "https://" when they type a link ("forms.gle/abc"). Without it a browser reads the
// link as a page of our own site. Anything that doesn't look like a web address is left as typed.
const BARE_ADDRESS = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;
const SAFE_FLYER_DATA_URL = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;

const withHttps = (link) => (BARE_ADDRESS.test(link) ? `https://${link}` : link);

const toSafeHttpUrl = (link) => {
	if (typeof link !== "string") return "";
	const normalized = withHttps(link.trim());
	if (!normalized) return "";
	try {
		const parsed = new URL(normalized);
		return parsed.protocol === "http:" || parsed.protocol === "https:" ? normalized : "";
	} catch {
		return "";
	}
};

// Flyer uploads in the admin review dialog are read as raster base64 data URLs.
const toSafeFlyerUrl = (link) => {
	if (typeof link !== "string") return "";
	const trimmed = link.trim();
	if (!trimmed) return "";
	if (SAFE_FLYER_DATA_URL.test(trimmed)) return trimmed;
	return toSafeHttpUrl(trimmed);
};

module.exports = { withHttps, toSafeHttpUrl, toSafeFlyerUrl };
