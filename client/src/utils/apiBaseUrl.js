export function normalizeApiBaseUrl(rawUrl) {
	let url = typeof rawUrl === "string" ? rawUrl.trim().replace(/\/+$/, "") : "";
	if (url && !url.startsWith("/") && !/^https?:\/\//i.test(url)) {
		url = `https://${url}`;
	}
	return url;
}

export function getApiBaseUrl() {
	return normalizeApiBaseUrl(import.meta.env.VITE_API_URL);
}
