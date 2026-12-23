// client/src/context/AuthContext.jsx
import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import apiFetch from "../utils/api";
import { forgetPushChoice, syncPush } from "../utils/pushSession";
import { atMost, endLeftoverSubscription, subscriptionOwner } from "../utils/pushUtils";
import { clear as clearChatCache } from "../utils/chatCache";
import { clearUserSessionData } from "../utils/sessionCleanup";
import { SESSION_ENDED_EVENT } from "../utils/sessionEvents";
import socket from "../utils/socket";
import { toast } from "react-hot-toast";

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext(null);

// How long signing out may hold the page for a server that may be asleep. The request goes on without us.
const SIGN_OUT_LIMIT_MS = 2000;

const readSavedUserId = () => {
	try {
		const saved = JSON.parse(localStorage.getItem("user"));
		return saved?.id || saved?._id || null;
	} catch {
		return null;
	}
};

export const AuthProvider = ({ children }) => {
	const [user, setUser] = useState(() => {
		try {
			const saved = localStorage.getItem("user");
			return saved ? JSON.parse(saved) : null;
		} catch {
			return null;
		}
	});
	const [accountState, setAccountState] = useState(null);
	const fetchedAccountUserRef = useRef(null);
	const queryClient = useContext(QueryClientContext);

	const userId = user?.id || user?._id || null;

	const setToastMessage = React.useCallback((msg) => {
		if (msg) toast.success(msg, {
			style: {
				borderRadius: '10px',
				background: '#333',
				color: '#fff',
			},
		});
	}, []);

	useEffect(() => {
		const justLoggedOut = localStorage.getItem("justLoggedOut");
		if (justLoggedOut) {
			setToastMessage(
				justLoggedOut === "deleted" ? "Your account has been deleted." : "You have been successfully logged out."
			);
			localStorage.removeItem("justLoggedOut");
		}
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// This browser's notifications belong to whoever is signed in.
	useEffect(() => {
		syncPush(userId);
	}, [userId]);

	// Load /api/auth/account once per signed-in session (not on every page navigation).
	useEffect(() => {
		if (!userId) {
			fetchedAccountUserRef.current = null;
			return;
		}
		if (fetchedAccountUserRef.current === userId) return;
		fetchedAccountUserRef.current = userId;

		let active = true;
		apiFetch("/api/auth/account")
			.then((res) => (res && res.ok ? res.json() : null))
			.then((data) => {
				if (active && data) {
					setAccountState({ userId, ...data });
				}
			})
			.catch(() => {});

		return () => {
			active = false;
			// Let the next run fetch again (React StrictMode runs effects twice in development; without
			// this the second run would skip the fetch and the first one's result is discarded).
			fetchedAccountUserRef.current = null;
		};
	}, [userId]);

	const refreshAccount = React.useCallback(async () => {
		if (!userId) return null;
		try {
			const res = await apiFetch("/api/auth/account");
			if (!res || !res.ok) return null;
			const data = await res.json();
			if (data) {
				setAccountState({ userId, ...data });
			}
			return data;
		} catch {
			return null;
		}
	}, [userId]);

	const updateAccount = React.useCallback((patch) => {
		if (!userId || !patch) return;
		setAccountState((prev) => ({
			...(prev && prev.userId === userId ? prev : {}),
			userId,
			...patch,
		}));
	}, [userId]);

	const login = React.useCallback((userData, accessToken, refreshToken, customMessage = null) => {
		const nextUserId = userData?.id || userData?._id || null;
		const savedUserId = readSavedUserId();
		const stateDiffers = Boolean(userId && String(userId) !== String(nextUserId));
		const savedDiffers = Boolean(savedUserId && String(savedUserId) !== String(nextUserId));
		if (stateDiffers || savedDiffers) {
			clearChatCache();
			clearUserSessionData({ userId: savedDiffers ? savedUserId : userId, queryClient });
		}
		if (stateDiffers) socket.disconnect().connect();
		localStorage.setItem("accessToken", accessToken);
		localStorage.setItem("refreshToken", refreshToken);
		localStorage.setItem("user", JSON.stringify(userData));
		fetchedAccountUserRef.current = null;
		setAccountState(null);
		setUser(userData);
		setToastMessage(customMessage || `Welcome back, ${userData.name}!`);
	}, [userId, queryClient, setToastMessage]);

	const logout = React.useCallback(async (options) => {
		const accountDeleted = options?.accountDeleted === true;
		const refreshToken = localStorage.getItem("refreshToken");
		const { endpoint: pushEndpoint } = subscriptionOwner();
		// A deleted account has no session left to end on the server. This one request ends the session and
		// takes this browser off the account's notifications; the refresh token proves whose they are.
		const telling = refreshToken && !accountDeleted
			? apiFetch("/api/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken, pushEndpoint }), keepalive: true })
			: null;
		// Signed out from here on, in every tab, even if this page is closed or reloaded now.
		if (accountDeleted) forgetPushChoice(userId);
		clearChatCache();
		const clearingCaches = clearUserSessionData({ userId, queryClient });
		localStorage.removeItem("accessToken");
		localStorage.removeItem("refreshToken");
		localStorage.removeItem("user");
		localStorage.removeItem("token"); // from older versions of the app
		fetchedAccountUserRef.current = null;
		setAccountState(null);
		setUser(null);
		try {
			localStorage.setItem("justLoggedOut", accountDeleted ? "deleted" : "true");
		} catch {
			// Only the goodbye message is lost.
		}
		await atMost(SIGN_OUT_LIMIT_MS, Promise.allSettled([telling, endLeftoverSubscription(), clearingCaches]));
		window.location.href = "/";
	}, [userId, queryClient]);

	// The session ended on a page that stays open. api.js cleared what was saved; this clears what is in memory.
	useEffect(() => {
		const onEnded = () => {
			clearUserSessionData({ userId, queryClient });
			fetchedAccountUserRef.current = null;
			setAccountState(null);
			setUser(null);
			socket.disconnect().connect();
		};
		window.addEventListener(SESSION_ENDED_EVENT, onEnded);
		return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
	}, [userId, queryClient]);

	// Follow a sign-out or account switch made in another tab.
	useEffect(() => {
		const onStorage = (event) => {
			if (!userId || (event.key !== null && event.key !== "user")) return;
			let nextId = null;
			try {
				const next = JSON.parse(localStorage.getItem("user"));
				nextId = next?.id || next?._id || null;
			} catch {
				// Treat unreadable data as signed out
			}
			if (String(nextId) === String(userId)) return;
			clearChatCache();
			clearUserSessionData({ userId, queryClient });
			fetchedAccountUserRef.current = null;
			setAccountState(null);
			setUser(null);
			// The server still sends this connection the old account's messages. A new one starts in nobody's
			// room, and the server takes the old account off the online list.
			socket.disconnect().connect();
			if (nextId) window.location.href = "/";
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, [userId, queryClient]);

	const updateUser = React.useCallback((updatedUser) => {
		localStorage.setItem("user", JSON.stringify(updatedUser));
		setUser(updatedUser);
	}, []);

	const account = userId && accountState?.userId === userId ? accountState : null;

	const contextValue = React.useMemo(() => ({
		user,
		setUser,
		account,
		refreshAccount,
		updateAccount,
		login,
		logout,
		updateUser,
		toastMessage: null,
		setToastMessage,
	}), [user, account, refreshAccount, updateAccount, setToastMessage, login, logout, updateUser]);

	return (
		<AuthContext.Provider value={contextValue}>
			{children}
		</AuthContext.Provider>
	);
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
	const context = useContext(AuthContext);
	if (!context) {
		throw new Error("useAuth must be used within an AuthProvider");
	}
	return context;
};
