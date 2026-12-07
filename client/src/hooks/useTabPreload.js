// client/src/hooks/useTabPreload.js
// Preloads the main tab chunks on idle after sign-in and keeps the chat cache warm app-wide.
import { useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useServerStatus } from "../context/ServerStatusContext";
import socket from "../utils/socket";
import { attachChatCacheSocket, prefetchChats } from "../utils/chatCache";

export const loadDashboard = () => import("../pages/Dashboard");
export const loadForum = () => import("../pages/Forum");
export const loadCommunityDirectory = () => import("../pages/CommunityDirectory");
export const loadTournaments = () => import("../pages/Tournaments");
export const loadMessages = () => import("../pages/Messages");

export const TAB_LOADERS = [
	loadDashboard,
	loadForum,
	loadCommunityDirectory,
	loadTournaments,
	loadMessages,
];

const scheduleIdle = (fn) => {
	if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
		const id = window.requestIdleCallback(fn, { timeout: 2000 });
		return () => window.cancelIdleCallback?.(id);
	}
	const id = setTimeout(fn, 250);
	return () => clearTimeout(id);
};

export function useTabPreload() {
	const { user } = useAuth();
	const { ready: serverReady } = useServerStatus();
	const userId = user?.id || user?._id || null;

	// Preload tab code on idle after sign-in so switching tabs shows no spinner.
	useEffect(() => {
		if (!userId) return undefined;
		return scheduleIdle(() => {
			TAB_LOADERS.forEach((load) => {
				try {
					Promise.resolve(load()).catch(() => {});
				} catch {
					// Ignore preload failures; React.lazy handles navigation load.
				}
			});
		});
	}, [userId]);

	// Keep the chat cache in sync with live socket events across every route.
	useEffect(() => {
		if (!userId) return undefined;
		return attachChatCacheSocket(userId, socket);
	}, [userId]);

	// Once signed in and the server is awake, prefetch inbox + top 5 threads on idle.
	useEffect(() => {
		if (!userId || !serverReady) return undefined;
		let hasToken;
		try {
			hasToken = Boolean(localStorage.getItem("accessToken") || localStorage.getItem("token"));
		} catch {
			hasToken = false;
		}
		if (!hasToken) return undefined;

		const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
		const cancelIdle = scheduleIdle(() => {
			prefetchChats(userId, { signal: controller?.signal }).catch(() => {});
		});

		return () => {
			cancelIdle();
			controller?.abort();
		};
	}, [userId, serverReady]);
}

export default useTabPreload;
