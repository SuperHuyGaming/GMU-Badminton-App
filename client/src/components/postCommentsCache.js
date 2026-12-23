// In-memory cache for fetched post comments so feed re-renders do not discard them.
export const postCommentsMemoryCache = new Map();

export const clearPostCommentsCache = () => {
	postCommentsMemoryCache.clear();
};
