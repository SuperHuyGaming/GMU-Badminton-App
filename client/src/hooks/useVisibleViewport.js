// client/src/hooks/useVisibleViewport.js
// The part of the screen the phone keyboard leaves free. A full-screen chat is placed in exactly that
// part, so its composer sits on top of the keyboard instead of behind it.
import { useEffect, useState } from "react";

function measure() {
	if (typeof window === "undefined") return { height: null, offsetTop: 0, isKeyboardOpen: false };
	const vv = window.visualViewport;
	if (!vv) return { height: window.innerHeight, offsetTop: 0, isKeyboardOpen: false };
	const height = Math.round(vv.height);
	return {
		height,
		offsetTop: Math.max(0, Math.round(vv.offsetTop || 0)),
		isKeyboardOpen: window.innerHeight - height > 100,
	};
}

export default function useVisibleViewport(enabled = true) {
	const [viewport, setViewport] = useState(measure);

	useEffect(() => {
		if (!enabled) return undefined;
		const update = () =>
			setViewport((prev) => {
				const next = measure();
				const same = prev.height === next.height && prev.offsetTop === next.offsetTop && prev.isKeyboardOpen === next.isKeyboardOpen;
				return same ? prev : next;
			});
		const target = window.visualViewport || window;
		target.addEventListener("resize", update);
		target.addEventListener("scroll", update);
		update();
		return () => {
			target.removeEventListener("resize", update);
			target.removeEventListener("scroll", update);
		};
	}, [enabled]);

	return viewport;
}
