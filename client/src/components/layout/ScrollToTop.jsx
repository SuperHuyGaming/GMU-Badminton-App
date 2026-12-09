// client/src/components/layout/ScrollToTop.jsx
// A newly opened page starts at the top, so its title and back button are the first thing you see.
// Going back (browser back, swipe or the back arrow) is left alone so you return to where you were.
import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

export default function ScrollToTop() {
	const { pathname, hash } = useLocation();
	const navigationType = useNavigationType();

	useLayoutEffect(() => {
		if (navigationType === "POP" || hash) return;
		window.scrollTo(0, 0);
	}, [pathname, hash, navigationType]);

	return null;
}
