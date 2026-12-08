import { useCallback, useEffect, useState } from "react";
import apiFetch from "../../utils/api";

export const PAGE_SIZE = 25;

// Loads one page of an admin list. `params` are its filters; changing one goes back to page 1.
// Rows are only ever shown for the filters and page they were loaded with: a slow old answer is
// dropped, and after a failure the previous rows are not left standing under the new filters.
export default function useAdminList(endpoint, params = {}) {
	const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
	const [place, setPlace] = useState({ query, page: 1 });
	const [version, setVersion] = useState(0);
	const [data, setData] = useState(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	if (place.query !== query) setPlace({ query, page: 1 });
	const page = place.query === query ? place.page : 1;
	const url = `${endpoint}?page=${page}&limit=${PAGE_SIZE}${query ? `&${query}` : ""}`;

	useEffect(() => {
		let current = true;
		const load = async () => {
			setLoading(true);
			setError("");
			try {
				const res = await apiFetch(url);
				if (!res.ok) throw new Error("load failed");
				const body = await res.json();
				if (!Array.isArray(body?.items)) throw new Error("unexpected answer");
				if (!current) return;
				// Removing the last row of the last page leaves it empty: step back to a page that exists.
				const lastPage = Math.max(1, Math.ceil(body.total / PAGE_SIZE));
				if (page > lastPage) {
					setPlace({ query, page: lastPage });
					return;
				}
				setData({ ...body, url });
			} catch {
				if (current) setError("Could not load this list.");
			} finally {
				if (current) setLoading(false);
			}
		};
		load();
		return () => {
			current = false;
		};
	}, [url, query, page, version]);

	const reload = useCallback(() => setVersion((v) => v + 1), []);
	const setPage = useCallback((next) => setPlace({ query, page: next }), [query]);
	const stale = Boolean(data) && data.url !== url;
	const shown = data && !(stale && error) ? data : null;
	return { items: shown?.items || [], total: shown?.total || 0, loaded: Boolean(shown), stale, page, setPage, loading, error, reload };
}
