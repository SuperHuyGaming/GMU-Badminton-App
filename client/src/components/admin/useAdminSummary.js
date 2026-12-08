import { useEffect, useState } from "react";
import apiFetch from "../../utils/api";
import { ADMIN_CHANGED_EVENT } from "./adminActions";

const REFRESH_MS = 30000;

// The side menu and the open page show the same numbers, so they share one copy. It is kept while the
// app is open, so moving between sections doesn't blank it.
let state = { summary: null, failed: false };
let newest = 0;
let loading = false;
let timer;
const listeners = new Set();

const refresh = async () => {
	const request = ++newest;
	loading = true;
	let next;
	try {
		const res = await apiFetch("/api/admin/summary");
		if (!res.ok) throw new Error("summary failed");
		next = { summary: await res.json(), failed: false };
	} catch {
		next = { ...state, failed: true };
	}
	// A slow old answer must not replace a newer one.
	if (request !== newest) return;
	loading = false;
	state = next;
	listeners.forEach((listener) => listener(state));
};

const refreshIfSeen = () => {
	if (!document.hidden) refresh();
};

export default function useAdminSummary() {
	const [shown, setShown] = useState(state);

	useEffect(() => {
		listeners.add(setShown);
		if (listeners.size === 1) {
			// Some sections act on their own (tournaments, spam check), so also look again now and then.
			timer = setInterval(refreshIfSeen, REFRESH_MS);
			window.addEventListener(ADMIN_CHANGED_EVENT, refresh);
		}
		if (!loading) refresh();
		return () => {
			listeners.delete(setShown);
			if (listeners.size === 0) {
				clearInterval(timer);
				window.removeEventListener(ADMIN_CHANGED_EVENT, refresh);
			}
		};
	}, []);

	return { ...shown, refresh };
}
