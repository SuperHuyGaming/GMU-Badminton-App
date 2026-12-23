import { clear as clearChatCache } from "./chatCache";
import { atMost, endLeftoverSubscription } from "./pushUtils";
import { clearUserSessionData, clearUserStorage } from "./sessionCleanup";
import { SESSION_ENDED_EVENT } from "./sessionEvents";

const FORCED_SIGN_OUT_LIMIT_MS = 2000;
// Pages for people who aren't signed in, some with a one-time link that leaving would lose. An old session that
// ends there is only forgotten.
const SIGNED_OUT_PAGES = ["/auth", "/forgot-password", "/reset-password", "/verify-email"];

const safeGetItem = (key) => {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
};

const safeSetItem = (key, value) => {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Ignore storage access errors
	}
};

const readSavedUserId = () => {
	try {
		const saved = JSON.parse(localStorage.getItem("user"));
		return saved?.id || saved?._id || null;
	} catch {
		return null;
	}
};

const clearAuthStorage = () => {
	try {
		localStorage.removeItem("accessToken");
		localStorage.removeItem("refreshToken");
		localStorage.removeItem("user");
		localStorage.removeItem("token");
	} catch {
		// Ignore storage access errors
	}
};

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

// The session is over, so clear this account's data and stop its notifications before moving to sign-in.
const forceSignOut = async (afterStorageCleared) => {
	const previousUserId = readSavedUserId();
	clearChatCache();
	const clearingCaches = clearUserSessionData({ userId: previousUserId });
	clearAuthStorage();
	if (typeof afterStorageCleared === "function") afterStorageCleared();
	await atMost(
		FORCED_SIGN_OUT_LIMIT_MS,
		Promise.allSettled([endLeftoverSubscription(), clearingCaches]),
	);
	// The page was still open while we waited, and may have saved a draft again.
	clearUserStorage(previousUserId);
	if (SIGNED_OUT_PAGES.includes(window.location.pathname)) window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
	else window.location.href = "/auth";
};

// Which sign-in this browser is on. The refresh token stays the same until someone signs out.
const currentSession = () => safeGetItem("refreshToken") || safeGetItem("accessToken");

const apiFetch = async (endpoint, options = {}) => {
	let token = safeGetItem("accessToken");
	const session = currentSession();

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

	// If someone signed out or in meanwhile, in any tab, this answer is about a session that is gone. It must
	// not renew, end or be repeated on the new one, so the caller just gets the refusal.
	if (response.status === 401 && currentSession() === session) {
		const refreshToken = safeGetItem("refreshToken");
		if (refreshToken) {
			if (isRefreshing) {
				let newToken;
				try {
					newToken = await new Promise((resolve, reject) => {
						refreshQueue.push({ resolve, reject });
					});
				} catch {
					return response;
				}
				headers["Authorization"] = `Bearer ${newToken}`;
				try {
					response = await fetch(`${API_URL}${endpoint}`, {
						...options,
						headers,
					});
				} catch (error) {
					console.warn("Network error during apiFetch retry:", error);
					return { ok: false, status: 0, json: async () => ({ message: "Network offline" }) };
				}
			} else {
				isRefreshing = true;
				let queueSettled = false;
				const finishRefresh = (err, newToken = null) => {
					if (queueSettled) return;
					queueSettled = true;
					isRefreshing = false;
					processQueue(err, newToken);
				};

				let refreshedToken = null;
				try {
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
						finishRefresh(error);
						return { ok: false, status: 0, json: async () => ({ message: "Network offline" }) };
					}

					let data = null;
					if (refreshResponse.ok) {
						try {
							data = await refreshResponse.json();
						} catch (error) {
							console.warn("Invalid JSON during token refresh:", error);
							finishRefresh(error);
							throw error;
						}
					}

					if (currentSession() !== session) {
						finishRefresh(new Error("Session changed"));
						return response;
					}

					if (data && typeof data.accessToken === "string" && data.accessToken) {
						safeSetItem("accessToken", data.accessToken);
						if (typeof data.refreshToken === "string" && data.refreshToken) {
							safeSetItem("refreshToken", data.refreshToken);
						}
						refreshedToken = data.accessToken;
						finishRefresh(null, data.accessToken);
					} else if (refreshResponse.ok) {
						const err = new Error("Invalid refresh response");
						finishRefresh(err);
						throw err;
					} else if (refreshResponse.status === 401 || refreshResponse.status === 403) {
						await forceSignOut(() => finishRefresh(new Error("Failed to refresh token")));
						throw new Error("Session expired, please log in again.");
					} else {
						// Transient 5xx (e.g. server waking up): keep the session intact.
						finishRefresh(new Error(`Refresh failed with status ${refreshResponse.status}`));
						response = refreshResponse;
					}
				} finally {
					finishRefresh(new Error("Token refresh failed"));
				}

				if (refreshedToken) {
					headers["Authorization"] = `Bearer ${refreshedToken}`;
					try {
						response = await fetch(`${API_URL}${endpoint}`, {
							...options,
							headers,
						});
					} catch (error) {
						console.warn("Network error during apiFetch retry:", error);
						return { ok: false, status: 0, json: async () => ({ message: "Network offline" }) };
					}
				}
			}
		} else {
			// If we got 401 and there's no refreshToken at all (e.g., legacy token user), log them out immediately
			await forceSignOut();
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
