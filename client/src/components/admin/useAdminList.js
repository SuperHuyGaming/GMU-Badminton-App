import { useCallback, useEffect, useRef, useState } from "react";
import apiFetch from "../../utils/api";

export const PAGE_SIZE = 25;

// Loads one page of an admin list. `params` are its filters; changing one goes back to page 1.
// A slow old answer never replaces a newer one, and a failure is never shown as an empty list.
export default function useAdminList(endpoint, params = {}) {
	const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
	const [place, setPlace] = useState({ query, page: 1 });
	const page = place.query === query ? place.page : 1;
	const [data, setData] = useState(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const latest = useRef(0);

	const reload = useCallback(async () => {
		const ticket = ++latest.current;
		setLoading(true);
		try {
			const res = await apiFetch(`${endpoint}?page=${page}&limit=${PAGE_SIZE}${query ? `&${query}` : ""}`);
			if (!res.ok) throw new Error("load failed");
			const body = await res.json();
			if (!Array.isArray(body?.items)) throw new Error("unexpected answer");
			if (ticket !== latest.current) return;
			// Removing the last row of the last page leaves it empty: step back to the page that exists.
			const lastPage = Math.max(1, Math.ceil(body.total / PAGE_SIZE));
			if (page > lastPage) {
				setPlace({ query, page: lastPage });
				return;
			}
			setData(body);
			setError("");
		} catch {
			if (ticket !== latest.current) return;
			setError("Could not load this list.");
		} finally {
			if (ticket === latest.current) setLoading(false);
		}
	}, [endpoint, page, query]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		reload();
		const tickets = latest;
		return () => {
			tickets.current += 1;
		};
	}, [reload]);

	const setPage = useCallback((next) => setPlace({ query, page: next }), [query]);
	return { items: data?.items || [], total: data?.total || 0, loaded: Boolean(data), page, setPage, loading, error, reload };
}
