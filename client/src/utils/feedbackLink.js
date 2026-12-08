// The report form opens in its own tab; `from` tells it which page the visitor was on. Only the path
// is passed, never the query string, which can hold reset or sign-in tokens.
export const FEEDBACK_PATH = "/feedback";

export const feedbackHref = (pathname) => `${FEEDBACK_PATH}?from=${encodeURIComponent(pathname || "/")}`;

export const readFromPage = (search) => {
	const from = (new URLSearchParams(search).get("from") || "").split(/[?#]/)[0];
	return /^\/(?!\/)/.test(from) ? from.slice(0, 500) : FEEDBACK_PATH;
};
