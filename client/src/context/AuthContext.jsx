// client/src/context/AuthContext.jsx
import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import apiFetch from "../utils/api";
import { leavePush, syncPush } from "../utils/pushSession";
import { atMost } from "../utils/pushUtils";
import { clear as clearChatCache } from "../utils/chatCache";
import socket from "../utils/socket";
import { toast } from "react-hot-toast";

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext(null);

// How long signing out waits for a server that may be asleep. The request goes on without us.
const SIGN_OUT_LIMIT_MS = 4000;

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
		localStorage.setItem("accessToken", accessToken);
		localStorage.setItem("refreshToken", refreshToken);
		localStorage.setItem("user", JSON.stringify(userData));
		fetchedAccountUserRef.current = null;
		setAccountState(null);
		setUser(userData);
		setToastMessage(customMessage || `Welcome back, ${userData.name}!`);
	}, [setToastMessage]);

	const logout = React.useCallback(async (options) => {
		const accountDeleted = options?.accountDeleted === true;
		await leavePush(userId, { accountDeleted });
		const refreshToken = localStorage.getItem("refreshToken");
		// A deleted account has no session left to end on the server.
		if (refreshToken && !accountDeleted) {
			await atMost(SIGN_OUT_LIMIT_MS, apiFetch("/api/auth/logout", {
				method: "POST",
				body: JSON.stringify({ refreshToken }),
				keepalive: true,
			}).catch(console.error));
		}
		if (userId) {
			try {
				sessionStorage.removeItem(`emailVerificationBannerDismissed:${userId}`);
			} catch {
				// Ignore storage access errors
			}
		}
		clearChatCache();
		localStorage.removeItem("accessToken");
		localStorage.removeItem("refreshToken");
		localStorage.removeItem("user");
		fetchedAccountUserRef.current = null;
		setAccountState(null);
		setUser(null);
		localStorage.setItem("justLoggedOut", accountDeleted ? "deleted" : "true");
		window.location.href = "/";
	}, [userId]);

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
			setUser(null);
			// The server still sends this connection the old account's messages. A new one starts in nobody's
			// room, and the server takes the old account off the online list.
			socket.disconnect().connect();
			if (nextId) window.location.href = "/";
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, [userId]);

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
