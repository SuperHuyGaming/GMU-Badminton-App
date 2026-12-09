// client/src/utils/errorReporter.js
// Automatic browser crash reporting. Sends privacy-scrubbed reports with plain fetch
// (never apiFetch, so reporting can never trigger auth redirects or error loops).

const VALID_SOURCES = new Set(["render", "window", "promise"]);
const MAX_REPORTS_PER_PAGE = 5;

const NOISE_MESSAGE_RE =
	/ResizeObserver loop|^Script error\.?$|\bAbortError\b|signal is aborted|The user aborted a request|ChunkLoadError|Loading (?:CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;
const EXTENSION_URL_RE =
	/(?:chrome|moz|safari|safari-web|ms-browser)-extension:\/\/|webkit-masked-url:\/\//i;
const ABS_URL_SECRET_RE = /(https?:\/\/[^\s?#)'"<>]+)[?#][^\s)'"<>]*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}=*/g;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

let enabledOverride = null;
let sentCount = 0;
let isReporting = false;
let installed = false;
const seenKeys = new Set();

function scrubClientText(text, maxLen) {
	if (!text) return "";
	return text
		.replace(ABS_URL_SECRET_RE, "$1")
		.replace(JWT_RE, "[redacted]")
		.replace(EMAIL_RE, "[redacted]")
		.slice(0, maxLen)
		.trim();
}

function isIgnoredNoise({ error, message, stack, filename }) {
	if (error?.name === "AbortError" || error?.name === "ChunkLoadError" || error?.code === 20) {
		return true;
	}
	if (NOISE_MESSAGE_RE.test(message)) return true;
	if (EXTENSION_URL_RE.test(message) || EXTENSION_URL_RE.test(stack) || EXTENSION_URL_RE.test(filename || "")) {
		return true;
	}
	return false;
}

function isEnabled() {
	if (enabledOverride !== null) return enabledOverride;
	return Boolean(import.meta.env?.PROD) && import.meta.env?.MODE !== "test";
}

function getApiUrl() {
	let apiUrl = (import.meta.env?.VITE_API_URL || "").replace(/\/+$/, "");
	if (apiUrl && !apiUrl.startsWith("http")) {
		apiUrl = "https://" + apiUrl;
	}
	return apiUrl;
}

function getPagePath() {
	try {
		return typeof window !== "undefined" && window.location ? window.location.pathname || "/" : "";
	} catch {
		return "";
	}
}

function firstFrame(stack) {
	if (!stack) return "";
	const lines = stack
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	if (lines.length === 0) return "";
	return lines.find((line) => /^at\s+/i.test(line) || /@\S+/.test(line)) || lines[0];
}

export function reportError({ error, source = "window", filename = "" } = {}) {
	if (isReporting) return;
	isReporting = true;
	try {
		if (!isEnabled()) return;
		if (sentCount >= MAX_REPORTS_PER_PAGE) return;
		if (typeof fetch !== "function") return;

		const rawMessage = typeof error === "string"
			? error.trim()
			: typeof error?.message === "string"
				? error.message.trim()
				: "";
		if (!rawMessage) return;

		const rawStack = typeof error?.stack === "string" ? error.stack : "";
		if (isIgnoredNoise({ error, message: rawMessage, stack: rawStack, filename })) return;

		const message = scrubClientText(rawMessage.slice(0, 2000), 300);
		if (!message) return;
		const stack = scrubClientText(rawStack.slice(0, 16000), 4000);
		const page = getPagePath().split(/[?#]/)[0].slice(0, 300);
		const normalizedSource = VALID_SOURCES.has(source) ? source : "window";

		const key = `${message}\n${firstFrame(stack)}\n${page}`;
		if (seenKeys.has(key)) return;
		seenKeys.add(key);
		sentCount += 1;

		const result = fetch(`${getApiUrl()}/api/error-reports`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				message,
				stack,
				page,
				source: normalizedSource,
			}),
			keepalive: true,
		});
		if (result && typeof result.catch === "function") {
			result.catch(() => {});
		}
	} catch {
		// Never throw from error reporting.
	} finally {
		isReporting = false;
	}
}

function handleWindowError(event) {
	try {
		if (!event) return;
		const error = event.error || (typeof event.message === "string" ? event.message : null);
		reportError({ error, source: "window", filename: typeof event.filename === "string" ? event.filename : "" });
	} catch {
		// Never throw from global error handler.
	}
}

function handleUnhandledRejection(event) {
	try {
		if (!event) return;
		reportError({ error: event.reason, source: "promise" });
	} catch {
		// Never throw from rejection handler.
	}
}

export function installErrorReporter() {
	try {
		if (installed || typeof window === "undefined") return;
		window.addEventListener("error", handleWindowError);
		window.addEventListener("unhandledrejection", handleUnhandledRejection);
		installed = true;
	} catch {
		// Never throw during installation.
	}
}

export function resetErrorReporter({ enabled = null } = {}) {
	enabledOverride = enabled;
	sentCount = 0;
	isReporting = false;
	seenKeys.clear();
	if (installed && typeof window !== "undefined") {
		window.removeEventListener("error", handleWindowError);
		window.removeEventListener("unhandledrejection", handleUnhandledRejection);
		installed = false;
	}
}
