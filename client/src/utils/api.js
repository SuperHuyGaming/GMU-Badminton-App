import { clear as clearChatCache } from "./chatCache";
import { atMost, dropLeftoverSubscription } from "./pushUtils";

let API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
if (API_URL && !API_URL.startsWith("http")) {
    API_URL = "https://" + API_URL;
}

let isRefreshing = false;
let refreshQueue = [];

const processQueue = (error, token = null) => {
	refreshQueue.forEach(prom => {
		if (error) {
			prom.reject(error);
		} else {
			prom.resolve(token);
		}
	});
	refreshQueue = [];
};

// The session is over, so this browser must stop showing that account's notifications before the page changes.
const toSignIn = async () => {
	await atMost(1500, dropLeftoverSubscription());
	window.location.href = "/auth";
};

const apiFetch = async (endpoint, options = {}) => {
	let token = localStorage.getItem("accessToken");

	const headers = {
		"Content-Type": "application/json",
		...options.headers,
	};

	// Remove Content-Type so browser can set boundary for FormData
	if (options.body instanceof FormData) {
		delete headers["Content-Type"];
	}

	if (token) {
		headers["Authorization"] = `Bearer ${token}`;
	}

	let response;
	try {
		response = await fetch(`${API_URL}${endpoint}`, {
			...options,
			headers,
		});
	} catch (error) {
		console.warn("Network error during apiFetch:", error);
		// Return a mock failed response so the app doesn't crash
		return { ok: false, status: 0, json: async () => ({ message: "Network offline" }) };
	}

	if (response.status === 401) {
		const refreshToken = localStorage.getItem("refreshToken");
		if (refreshToken) {
			if (isRefreshing) {
				return new Promise(function(resolve, reject) {
					refreshQueue.push({ resolve, reject });
				})
				.then(newToken => {
					headers["Authorization"] = `Bearer ${newToken}`;
					return fetch(`${API_URL}${endpoint}`, {
						...options,
						headers,
					});
				})
				.catch(() => {
					return response;
				});
			}

			isRefreshing = true;

			let refreshResponse;
			try {
				refreshResponse = await fetch(`${API_URL}/api/auth/refreshtoken`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ refreshToken }),
					// Not the caller's signal: cancelling one request must not lose the new refresh token.
					...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(60000) } : {}),
				});
			} catch (error) {
				// Without this reset, one dropped connection left every later request waiting forever.
				console.warn("Network error during token refresh:", error);
				isRefreshing = false;
				processQueue(error);
				return { ok: false, status: 0, json: async () => ({ message: "Network offline" }) };
			}

			if (refreshResponse.ok) {
				const data = await refreshResponse.json();
				localStorage.setItem("accessToken", data.accessToken);
				localStorage.setItem("refreshToken", data.refreshToken);

				headers["Authorization"] = `Bearer ${data.accessToken}`;
				
				isRefreshing = false;
				processQueue(null, data.accessToken);
				
				response = await fetch(`${API_URL}${endpoint}`, {
					...options,
					headers,
				});
			} else if (refreshResponse.status === 401 || refreshResponse.status === 403) {
				clearChatCache();
				localStorage.removeItem("accessToken");
				localStorage.removeItem("refreshToken");
				localStorage.removeItem("user");
				localStorage.removeItem("token");
				
				isRefreshing = false;
				processQueue(new Error("Failed to refresh token"));
				
				await toSignIn();
				throw new Error("Session expired, please log in again.");
			} else {
				// Transient 5xx (e.g. server waking up): keep the session intact.
				isRefreshing = false;
				processQueue(new Error(`Refresh failed with status ${refreshResponse.status}`));
				response = refreshResponse;
			}
		} else {
			// If we got 401 and there's no refreshToken at all (e.g., legacy token user), log them out immediately
			clearChatCache();
			localStorage.removeItem("accessToken");
			localStorage.removeItem("refreshToken");
			localStorage.removeItem("user");
			localStorage.removeItem("token"); // clear legacy token too
			await toSignIn();
			throw new Error("Session expired, please log in again.");
		}
	}

	// Throw error for non-ok responses to make it easier to handle
	if (!response.ok && response.status !== 401) {
		const errorData = await response.json().catch(() => ({}));
		const err = new Error(errorData.message || `Request failed with status ${response.status}`);
		err.status = response.status;
		err.data = errorData;
		throw err;
	}

	return response;
};

export default apiFetch;
