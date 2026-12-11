// client/src/hooks/useBackToClose.js
// A full-screen view on a phone (details, photo viewer) adds a history entry when it opens, so the
// phone's back swipe or the browser's Back closes it instead of leaving the page. Closing it with
// its own button removes that entry again, so the history stays tidy.
import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export default function useBackToClose(active, onClose, key = "detail") {
	const navigate = useNavigate();
	const location = useLocation();
	const onTop = location.state?.backToClose === key;
	// Views still open underneath a view on top of them (a viewer opened from a full-screen sheet).
	const present = onTop || (location.state?.backToCloseBelow || []).includes(key);
	const pushed = useRef(false);
	// The entry we last pushed from: dev StrictMode runs the effect twice before the push lands.
	const pushedFrom = useRef(null);
	const closeRef = useRef(onClose);

	useEffect(() => {
		closeRef.current = onClose;
	}, [onClose]);

	useEffect(() => {
		if (active && present) {
			pushed.current = true;
			pushedFrom.current = null;
		} else if (active && pushed.current) {
			// Our entry is gone while the view is still open: the person went back.
			pushed.current = false;
			closeRef.current?.();
		} else if (active) {
			if (pushedFrom.current === location.key) return;
			pushedFrom.current = location.key;
			const { pathname, search, hash } = location;
			const below = location.state?.backToCloseBelow || [];
			const under = location.state?.backToClose ? [...below, location.state.backToClose] : below;
			navigate({ pathname, search, hash }, { state: { ...location.state, backToClose: key, backToCloseBelow: under } });
		} else if (onTop) {
			// Closed with its own button: drop the entry we added.
			pushed.current = false;
			navigate(-1);
		}
	}, [active, onTop, present, key, navigate, location]);

	// For a view that disappears when closed: going back removes its entry, then the effect above closes it.
	return useCallback(() => (active && onTop ? navigate(-1) : closeRef.current?.()), [active, onTop, navigate]);
}
