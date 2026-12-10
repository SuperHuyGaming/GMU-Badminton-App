// client/src/hooks/useBackToClose.js
// A full-screen view on a phone (details, photo viewer) adds a history entry when it opens, so the
// phone's back swipe or the browser's Back closes it instead of leaving the page. Closing it with
// its own button removes that entry again, so the history stays tidy.
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export default function useBackToClose(active, onClose, key = "detail") {
	const navigate = useNavigate();
	const location = useLocation();
	const onTop = location.state?.backToClose === key;
	const pushed = useRef(false);
	const closeRef = useRef(onClose);

	useEffect(() => {
		closeRef.current = onClose;
	}, [onClose]);

	useEffect(() => {
		if (active && onTop) {
			pushed.current = true;
		} else if (active && pushed.current) {
			// Our entry is gone while the view is still open: the person went back.
			pushed.current = false;
			closeRef.current?.();
		} else if (active) {
			const { pathname, search, hash } = location;
			navigate({ pathname, search, hash }, { state: { ...location.state, backToClose: key } });
		} else if (onTop) {
			// Closed with its own button: drop the entry we added.
			pushed.current = false;
			navigate(-1);
		}
	}, [active, onTop, key, navigate, location]);
}
