// client/src/utils/goBack.js
// One rule for "back", like a phone app: return to the page you came from, or,
// when this page was opened straight from a link, go up to its parent page.
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

// The parent page for screens that sit under a main tab. Main tabs return null: they get no back button.
export function backFallback(pathname = "") {
	const parts = pathname.split("/").filter(Boolean);
	const [first] = parts;
	if (first === "post") return "/community";
	if (first === "profile" || first === "search" || first === "about" || first === "privacy") return "/";
	if (first === "admin" && parts.length === 2) return "/admin";
	if (first === "admin" && parts.length >= 3) return `/admin/${parts[1]}`;
	return null;
}

export function useGoBack(fallback) {
	const navigate = useNavigate();
	const location = useLocation();
	return useCallback(() => {
		// The router numbers this visit's pages from 0 and keeps the number when a page is replaced
		// (sign-in redirects, the parent-page jump below), so 0 means nothing in the app to go back to.
		const idx = window.history.state?.idx;
		const canGoBack = typeof idx === "number" ? idx > 0 : location.key !== "default";
		if (canGoBack) navigate(-1);
		else navigate(fallback || backFallback(location.pathname) || "/", { replace: true });
	}, [navigate, location.key, location.pathname, fallback]);
}
