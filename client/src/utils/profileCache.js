// Shared helpers to keep cached ['profile', id] entries consistent after friend and bookmark changes.

const toServerFriendshipStatus = (status) => {
	if (status === "pending") return "request_sent";
	return status || "none";
};

const entryId = (entry) => String(entry?._id || entry?.id || entry || "");

const hasId = (list, id) => Array.isArray(list) && list.some((entry) => entryId(entry) === id);

const withoutId = (list, id) => (Array.isArray(list) ? list.filter((entry) => entryId(entry) !== id) : list);

const withId = (list, id) => {
	if (!Array.isArray(list)) return list;
	return hasId(list, id) ? list : [...list, id];
};

export function syncFriendProfileCache(queryClient, { targetUserId, currentUserId, status }) {
	if (!queryClient) return;
	const tid = targetUserId ? String(targetUserId) : "";
	const cid = currentUserId ? String(currentUserId) : "";
	const serverStatus = toServerFriendshipStatus(status);

	if (tid) {
		queryClient.setQueryData(["profile", tid], (prev) => {
			if (!prev) return prev;
			const next = { ...prev, friendshipStatus: serverStatus };
			if (cid) {
				if (serverStatus === "friends") {
					next.friends = withId(prev.friends, cid);
					next.friendRequests = withoutId(prev.friendRequests, cid);
					next.sentFriendRequests = withoutId(prev.sentFriendRequests, cid);
				} else if (serverStatus === "request_sent") {
					next.friends = withoutId(prev.friends, cid);
					next.friendRequests = withId(prev.friendRequests, cid);
					next.sentFriendRequests = withoutId(prev.sentFriendRequests, cid);
				} else if (serverStatus === "request_received") {
					next.friends = withoutId(prev.friends, cid);
					next.friendRequests = withoutId(prev.friendRequests, cid);
					next.sentFriendRequests = withId(prev.sentFriendRequests, cid);
				} else {
					next.friends = withoutId(prev.friends, cid);
					next.friendRequests = withoutId(prev.friendRequests, cid);
					next.sentFriendRequests = withoutId(prev.sentFriendRequests, cid);
				}
			}
			return next;
		});
		queryClient.invalidateQueries({ queryKey: ["profile", tid], refetchType: "none" });
	}

	if (cid && cid !== tid) {
		const patchSelf = (prev) => {
			if (!prev || !tid) return prev;
			const next = { ...prev };
			if (serverStatus === "friends") {
				next.friends = withId(prev.friends, tid);
				next.friendRequests = withoutId(prev.friendRequests, tid);
				next.sentFriendRequests = withoutId(prev.sentFriendRequests, tid);
			} else if (serverStatus === "request_sent") {
				next.friends = withoutId(prev.friends, tid);
				next.friendRequests = withoutId(prev.friendRequests, tid);
				next.sentFriendRequests = withId(prev.sentFriendRequests, tid);
			} else if (serverStatus === "request_received") {
				next.friends = withoutId(prev.friends, tid);
				next.friendRequests = withId(prev.friendRequests, tid);
				next.sentFriendRequests = withoutId(prev.sentFriendRequests, tid);
			} else {
				next.friends = withoutId(prev.friends, tid);
				next.friendRequests = withoutId(prev.friendRequests, tid);
				next.sentFriendRequests = withoutId(prev.sentFriendRequests, tid);
			}
			return next;
		};
		queryClient.setQueryData(["profile", cid], patchSelf);
		queryClient.setQueryData(["profile", "self", cid], patchSelf);
		queryClient.invalidateQueries({ queryKey: ["profile", cid], refetchType: "none" });
		queryClient.invalidateQueries({ queryKey: ["profile", "self", cid], refetchType: "none" });
	}
}

export function syncBookmarkProfileCache(queryClient, { currentUserId, postId, saved }) {
	if (!queryClient || !currentUserId || !postId) return;
	const cid = String(currentUserId);
	const pid = String(postId);
	const updateList = (list) => {
		const filtered = Array.isArray(list) ? withoutId(list, pid) : [];
		return saved ? [...filtered, pid] : filtered;
	};
	const patchBookmarks = (prev) => {
		if (!prev) return prev;
		return {
			...prev,
			bookmarkedPosts: updateList(prev.bookmarkedPosts),
			savedPosts: updateList(prev.savedPosts),
		};
	};
	queryClient.setQueryData(["profile", cid], patchBookmarks);
	queryClient.setQueryData(["profile", "self", cid], patchBookmarks);
	queryClient.invalidateQueries({ queryKey: ["profile", cid], refetchType: "none" });
	queryClient.invalidateQueries({ queryKey: ["profile", "self", cid], refetchType: "none" });
}
