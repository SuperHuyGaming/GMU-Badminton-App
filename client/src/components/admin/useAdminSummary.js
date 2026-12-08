import { useCallback, useEffect, useState } from "react";
import apiFetch from "../../utils/api";
import { ADMIN_CHANGED_EVENT } from "./adminActions";

const REFRESH_MS = 30000;

// The last numbers are kept while the app is open, so moving between sections doesn't blank them.
let lastSummary = null;

export default function useAdminSummary() {
	const [summary, setSummary] = useState(lastSummary);
	const [failed, setFailed] = useState(false);

	const refresh = useCallback(async () => {
		try {
			const res = await apiFetch("/api/admin/summary");
			if (!res.ok) throw new Error("summary failed");
			lastSummary = await res.json();
			setSummary(lastSummary);
			setFailed(false);
		} catch {
			setFailed(true);
		}
	}, []);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		refresh();
		// Some sections act on their own (tournaments, spam check), so also look again now and then.
		const timer = setInterval(() => {
			if (!document.hidden) refresh();
		}, REFRESH_MS);
		window.addEventListener(ADMIN_CHANGED_EVENT, refresh);
		return () => {
			clearInterval(timer);
			window.removeEventListener(ADMIN_CHANGED_EVENT, refresh);
		};
	}, [refresh]);

	return { summary, failed, refresh };
}
