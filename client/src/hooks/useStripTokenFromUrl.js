import { useEffect } from "react";

// One-time links (/reset-password?token=…, /verify-email?token=…) should not leave their token in
// the address bar, the browser history or a Referer header. The page reads the token through the
// router first; this then rewrites only the visible address, keeping the router's own state.
export function useStripTokenFromUrl() {
	useEffect(() => {
		const url = new URL(window.location.href);
		if (!url.searchParams.has("token")) return;
		url.searchParams.delete("token");
		window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
	}, []);
}
