import { useCallback, useEffect, useState } from "react";
import apiFetch from "../../utils/api";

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
	}, [refresh]);

	return { summary, failed, refresh };
}
