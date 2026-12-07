// client/src/components/VisitTracker.jsx
import { useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";

const PRODUCTION_HOST = "gmubadmintonschedule.bentruong.dev";
const VISITOR_ID_KEY = "mbc-visitor-id";
const NO_COUNT_KEY = "mbc-no-count";
const HUMAN_VISIBLE_MS = 5000;
const HEARTBEAT_MS = 30000;
const HUMAN_EVENTS = ["pointerdown", "touchstart", "keydown", "scroll", "wheel"];
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getApiBaseUrl() {
	let url = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
	if (url && !url.startsWith("http")) {
		url = "https://" + url;
	}
	return url;
}

function generateUuidV4() {
	if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
		return crypto.randomUUID();
	}
	if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
		const bytes = new Uint8Array(16);
		crypto.getRandomValues(bytes);
		bytes[6] = (bytes[6] & 0x0f) | 0x40;
		bytes[8] = (bytes[8] & 0x3f) | 0x80;
		const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
		return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
	}
	return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
		const r = (Math.random() * 16) | 0;
		const v = ch === "x" ? r : (r & 0x3) | 0x8;
		return v.toString(16);
	});
}

function readAccessToken() {
	try {
		return window.localStorage.getItem("accessToken") || null;
	} catch {
		return null;
	}
}

function isExpired(token) {
	try {
		const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
		return JSON.parse(atob(payload)).exp * 1000 <= Date.now();
	} catch {
		return false;
	}
}

function isOptedOutInStorage() {
	try {
		return window.localStorage.getItem(NO_COUNT_KEY) === "1";
	} catch {
		return false;
	}
}

function sendVisitPing(visitor, token) {
	const headers = { "Content-Type": "application/json" };
	if (token) {
		headers.Authorization = `Bearer ${token}`;
	}
	try {
		const result = fetch(`${getApiBaseUrl()}/api/visits`, {
			method: "POST",
			headers,
			body: JSON.stringify({ visitor }),
			keepalive: true,
		});
		if (result && typeof result.catch === "function") {
			result.catch(() => {});
		}
	} catch {
		// Ignore fetch errors
	}
}

export default function VisitTracker() {
	const { user, loading: authLoading } = useAuth();
	const memoryVisitorIdRef = useRef(null);
	const optedOutRef = useRef(false);

	const isAdmin = user?.role === "admin";

	useEffect(() => {
		if (authLoading) return undefined;
		if (typeof window === "undefined" || window.location.hostname !== PRODUCTION_HOST) {
			return undefined;
		}
		if (typeof navigator !== "undefined" && navigator.webdriver === true) {
			return undefined;
		}
		if (optedOutRef.current || isOptedOutInStorage()) {
			optedOutRef.current = true;
			return undefined;
		}

		const getVisitorId = () => {
			try {
				const existing = window.localStorage.getItem(VISITOR_ID_KEY);
				if (existing && UUID_V4_RE.test(existing)) {
					memoryVisitorIdRef.current = existing;
					return existing;
				}
				const next = memoryVisitorIdRef.current || generateUuidV4();
				window.localStorage.setItem(VISITOR_ID_KEY, next);
				memoryVisitorIdRef.current = next;
				return next;
			} catch {
				if (!memoryVisitorIdRef.current) {
					memoryVisitorIdRef.current = generateUuidV4();
				}
				return memoryVisitorIdRef.current;
			}
		};

		if (isAdmin) {
			// The server only recognises an admin by a live token, so wait for a refresh if it expired.
			let retryTimer = null;
			const excludeAdmin = () => {
				const token = readAccessToken();
				if (token && isExpired(token)) {
					retryTimer = setTimeout(excludeAdmin, 5000);
					return;
				}
				optedOutRef.current = true;
				const visitor = getVisitorId();
				try {
					window.localStorage.setItem(NO_COUNT_KEY, "1");
				} catch {
					// Ignore storage errors
				}
				if (token) sendVisitPing(visitor, token);
			};
			excludeAdmin();
			return () => clearTimeout(retryTimer);
		}

		let stopped = false;
		let hasHumanSignal = false;
		let visibleSatisfied = false;
		let qualified = false;
		let accumulatedVisibleMs = 0;
		let visibleSince = null;
		let lastPingAt = 0;
		let visibleTimer = null;
		let resumeTimer = null;
		let heartbeatTimer = null;

		const clearTimers = () => {
			if (visibleTimer !== null) {
				clearTimeout(visibleTimer);
				visibleTimer = null;
			}
			if (resumeTimer !== null) {
				clearTimeout(resumeTimer);
				resumeTimer = null;
			}
			if (heartbeatTimer !== null) {
				clearInterval(heartbeatTimer);
				heartbeatTimer = null;
			}
		};

		const pingNow = () => {
			if (stopped || document.visibilityState !== "visible") return;
			lastPingAt = Date.now();
			sendVisitPing(getVisitorId(), readAccessToken());
		};

		const startHeartbeat = () => {
			if (stopped || document.visibilityState !== "visible") return;
			if (heartbeatTimer !== null) return;
			heartbeatTimer = setInterval(() => {
				if (stopped || document.visibilityState !== "visible") {
					clearTimers();
					return;
				}
				pingNow();
			}, HEARTBEAT_MS);
		};

		const maybeQualifyAndPing = () => {
			if (stopped || qualified) return;
			if (!hasHumanSignal || !visibleSatisfied) return;
			if (document.visibilityState !== "visible") return;
			qualified = true;
			pingNow();
			startHeartbeat();
		};

		const scheduleVisibleCheck = () => {
			if (stopped || visibleSatisfied || document.visibilityState !== "visible") return;
			visibleSince = Date.now();
			const remaining = Math.max(0, HUMAN_VISIBLE_MS - accumulatedVisibleMs);
			if (visibleTimer !== null) clearTimeout(visibleTimer);
			visibleTimer = setTimeout(() => {
				visibleTimer = null;
				if (stopped || document.visibilityState !== "visible") return;
				accumulatedVisibleMs = HUMAN_VISIBLE_MS;
				visibleSince = null;
				visibleSatisfied = true;
				maybeQualifyAndPing();
			}, remaining);
		};

		const removeHumanListeners = () => {
			for (const evt of HUMAN_EVENTS) {
				window.removeEventListener(evt, handleHumanEvent, true);
			}
		};

		function handleHumanEvent(event) {
			if (stopped || !event || event.isTrusted !== true) return;
			hasHumanSignal = true;
			removeHumanListeners();
			maybeQualifyAndPing();
		}

		const handleVisibilityChange = () => {
			if (stopped) return;
			if (document.visibilityState === "visible") {
				if (!qualified) {
					if (!visibleSatisfied) {
						scheduleVisibleCheck();
					} else {
						maybeQualifyAndPing();
					}
				} else {
					const elapsed = Date.now() - lastPingAt;
					if (elapsed >= HEARTBEAT_MS) {
						pingNow();
						startHeartbeat();
					} else {
						if (resumeTimer !== null) clearTimeout(resumeTimer);
						resumeTimer = setTimeout(() => {
							resumeTimer = null;
							if (stopped || document.visibilityState !== "visible") return;
							pingNow();
							startHeartbeat();
						}, HEARTBEAT_MS - elapsed);
					}
				}
			} else {
				if (!visibleSatisfied && visibleSince !== null) {
					accumulatedVisibleMs += Date.now() - visibleSince;
					visibleSince = null;
				}
				clearTimers();
			}
		};

		for (const evt of HUMAN_EVENTS) {
			window.addEventListener(evt, handleHumanEvent, { passive: true, capture: true });
		}
		document.addEventListener("visibilitychange", handleVisibilityChange);

		if (document.visibilityState === "visible") {
			scheduleVisibleCheck();
		}

		return () => {
			stopped = true;
			clearTimers();
			removeHumanListeners();
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	}, [authLoading, isAdmin]);

	return null;
}
