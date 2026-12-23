import { clearPostCommentsCache } from "../components/postCommentsCache";

const USER_LOCAL_STORAGE_KEYS = [
	"onboardingComplete",
	"navbarRecentSearches",
	"matchmaking_recent_searches",
];

const USER_SESSION_STORAGE_KEYS = [
	"mbc_community_post_draft",
	"mbc_feedback_draft_v1",
];

const API_CACHE_NAMES = [
	"feed-cache",
	"user-profile-cache",
	"api-cache",
	"tournaments-cache",
	"courts-cache",
];

export function clearUserStorage(userId = null) {
	try {
		USER_LOCAL_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
	} catch {
		// Ignore storage access errors
	}
	try {
		USER_SESSION_STORAGE_KEYS.forEach((key) => sessionStorage.removeItem(key));
		if (userId) {
			sessionStorage.removeItem(`emailVerificationBannerDismissed:${userId}`);
		}
		if (typeof sessionStorage.length === "number" && typeof sessionStorage.key === "function") {
			for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
				const key = sessionStorage.key(i);
				if (key && key.startsWith("emailVerificationBannerDismissed:")) {
					sessionStorage.removeItem(key);
				}
			}
		}
	} catch {
		// Ignore storage access errors
	}
}

export function clearApiCaches() {
	let cacheStorage;
	try {
		cacheStorage = typeof caches !== "undefined" ? caches : null;
	} catch {
		return Promise.resolve();
	}
	if (!cacheStorage || typeof cacheStorage.delete !== "function") {
		return Promise.resolve();
	}
	return Promise.allSettled(
		API_CACHE_NAMES.map((name) =>
			Promise.resolve().then(() => cacheStorage.delete(name))
		)
	);
}

export function clearUserSessionData({ userId = null, queryClient = null } = {}) {
	clearPostCommentsCache();
	clearUserStorage(userId);
	if (queryClient && typeof queryClient.clear === "function") {
		queryClient.clear();
	}
	return clearApiCaches();
}
