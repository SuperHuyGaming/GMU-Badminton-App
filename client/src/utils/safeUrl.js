const SAFE_RASTER_DATA_URL_RE = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;

export function toSafeHttpUrl(rawUrl) {
	if (typeof rawUrl !== "string") return null;
	const trimmed = rawUrl.trim();
	if (!trimmed) return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "http:" || parsed.protocol === "https:") {
			return parsed.href;
		}
	} catch {
		// Invalid URL
	}
	return null;
}

export function toSafeDownloadUrl(rawUrl) {
	if (typeof rawUrl !== "string") return null;
	const trimmed = rawUrl.trim();
	if (!trimmed) return null;
	// Browsers read a backslash as a slash.
	if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !/[\s\\]/.test(trimmed)) {
		return trimmed;
	}
	return toSafeHttpUrl(trimmed);
}

export function toSafeImageSrc(rawUrl) {
	const safeDownload = toSafeDownloadUrl(rawUrl);
	if (safeDownload) return safeDownload;
	if (typeof rawUrl === "string") {
		const trimmed = rawUrl.trim();
		if (SAFE_RASTER_DATA_URL_RE.test(trimmed)) {
			return trimmed;
		}
	}
	return null;
}
