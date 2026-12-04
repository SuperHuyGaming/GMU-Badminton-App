import { useEffect, useState } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function usePrefersReducedMotion() {
	const [prefersReduced, setPrefersReduced] = useState(() => {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
			return false;
		}
		return window.matchMedia(REDUCED_MOTION_QUERY).matches;
	});

	useEffect(() => {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
			return undefined;
		}
		const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
		const handleChange = (event) => setPrefersReduced(event.matches);

		if (typeof mediaQuery.addEventListener === "function") {
			mediaQuery.addEventListener("change", handleChange);
			return () => mediaQuery.removeEventListener("change", handleChange);
		}
		if (typeof mediaQuery.addListener === "function") {
			mediaQuery.addListener(handleChange);
			return () => mediaQuery.removeListener(handleChange);
		}
		return undefined;
	}, []);

	return prefersReduced;
}
