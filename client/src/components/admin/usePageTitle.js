import { useEffect } from "react";

// The browser tab's title while this page is open, so several admin tabs can be told apart.
export default function usePageTitle(title) {
	useEffect(() => {
		if (!title) return undefined;
		const before = document.title;
		document.title = title;
		return () => {
			document.title = before;
		};
	}, [title]);
}
