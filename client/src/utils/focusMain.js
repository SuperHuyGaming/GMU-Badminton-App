import { useEffect, useRef } from "react";

// Puts the keyboard at the start of the page's content, for when what had the focus is gone.
export const focusMain = () => {
	const main = document.getElementById("main-content");
	if (!main) return;
	if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
	main.style.outline = "none";
	main.focus({ preventScroll: true });
};

// Deciding on a row removes it, and the button that had the focus with it. Dialogs fade out first, so this waits.
const AFTER_DIALOG = 400;

export function useFocusAfterRemoval(count) {
	const before = useRef(count);
	useEffect(() => {
		const fewer = count < before.current;
		before.current = count;
		if (!fewer) return undefined;
		const timer = setTimeout(() => {
			if (!document.activeElement || document.activeElement === document.body) focusMain();
		}, AFTER_DIALOG);
		return () => clearTimeout(timer);
	}, [count]);
}
