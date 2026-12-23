// client/src/components/messages/useConversation.js
import { useState, useEffect, useRef, useCallback } from "react";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import chatCache from "../../utils/chatCache";
import { COPY_WINDOW_MS, idOf, isCopyOf, makeClientMessageId, markChatVisible, mergeMessage, notifyChatRead } from "../../utils/chatState";
import { mergeServerAndLiveMessages, prependOlderMessages } from "./messageUtils";
import { compressImage } from "../../utils/imageUtils";
import { PHOTO_MAX_BYTES, PHOTO_TOO_BIG, PHOTO_TYPES } from "./photoRules";
import useReconnect from "../../hooks/useReconnect";

// Messages still sending or failed, per conversation, so leaving a chat never loses one.
const outbox = new Map(); // conversation key -> Map<tempId, message>
chatCache.subscribe?.((event) => {
	if (event?.type === "clear") outbox.clear();
});
const putInOutbox = (key, msg) => {
	if (!outbox.has(key)) outbox.set(key, new Map());
	outbox.get(key).set(msg._id, msg);
};
const updateInOutbox = (key, tempId, patch) => {
	const msg = outbox.get(key)?.get(tempId);
	if (msg) putInOutbox(key, { ...msg, ...patch });
};
const pruneOutboxForMessages = (key, serverMessages, selfId) => {
	const bucket = outbox.get(key);
	if (!bucket || bucket.size === 0 || !Array.isArray(serverMessages) || serverMessages.length === 0) return;
	for (const [tempId, entry] of bucket.entries()) {
		if (serverMessages.some((m) => isCopyOf(entry, m, selfId, COPY_WINDOW_MS))) bucket.delete(tempId);
	}
	if (bucket.size === 0) outbox.delete(key);
};

const makeKey = (selfId, partnerId) => (selfId && partnerId ? `${selfId}:${partnerId}` : "");

const buildInitialState = (selfId, partnerId) => {
	const key = makeKey(selfId, partnerId);
	if (!key) {
		return {
			key: "",
			messages: [],
			hasMore: false,
			hasCache: false,
			hasLoaded: false,
			isLoading: false,
			isLoadingMore: false,
			page: 1,
			error: null,
		};
	}
	const cached = chatCache.getThread(selfId, partnerId);
	const cachedMsgs = cached ? cached.messages : [];
	const deliveredClientIds = new Set(
		cachedMsgs.filter((m) => idOf(m.sender) === String(selfId) && m.clientMessageId).map((m) => m.clientMessageId)
	);
	const pendingOutbox = Array.from(outbox.get(key)?.values() || []).filter(
		(m) => !(m.clientMessageId && deliveredClientIds.has(m.clientMessageId))
	);
	return {
		key,
		messages: [...cachedMsgs, ...pendingOutbox],
		hasMore: cached ? Boolean(cached.hasMore) : false,
		hasCache: Boolean(cached),
		hasLoaded: false,
		isLoading: !cached,
		isLoadingMore: false,
		page: 1,
		error: null,
	};
};

export function useConversation({ user, activeChat, onOptimisticRead, onMessageCommitted }) {
	const selfId = String(idOf(user) || "");
	const partnerId = String(idOf(activeChat) || "");
	const currentKey = makeKey(selfId, partnerId);

	const [threadState, setThreadState] = useState(() => buildInitialState(selfId, partnerId));
	const [isUploadingImage, setIsUploadingImage] = useState(false);
	const [refreshNonce, setRefreshNonce] = useState(0);

	const requestIdRef = useRef(0);
	const inFlightSocketMsgsRef = useRef([]);
	const isFetchingRef = useRef(false);
	const activeKeyRef = useRef(currentKey);
	const activeChatRef = useRef(activeChat);
	const typingTimeoutRef = useRef(null);
	const typingPartnerRef = useRef("");
	const onOptimisticReadRef = useRef(onOptimisticRead);
	const onMessageCommittedRef = useRef(onMessageCommitted);

	useEffect(() => {
		activeKeyRef.current = currentKey;
		activeChatRef.current = activeChat;
	}, [currentKey, activeChat]);

	useEffect(() => {
		onOptimisticReadRef.current = onOptimisticRead;
		onMessageCommittedRef.current = onMessageCommitted;
	}, [onOptimisticRead, onMessageCommitted]);

	// Synchronously derive the active thread state so switching from chat A to chat B
	// never renders chat A's messages even for a single frame.
	const effective = threadState.key === currentKey
		? threadState
		: buildInitialState(selfId, partnerId);

	// Register this conversation as visible so unread badges do not bump while reading it.
	useEffect(() => markChatVisible(partnerId), [partnerId]);

	// Clean up typing indicator when leaving or switching conversations.
	useEffect(() => {
		return () => {
			if (typingTimeoutRef.current) {
				clearTimeout(typingTimeoutRef.current);
				typingTimeoutRef.current = null;
			}
			if (typingPartnerRef.current) {
				socket.emit("stopTyping", typingPartnerRef.current);
				typingPartnerRef.current = "";
			}
		};
	}, [partnerId]);

	// Fetch page 1 for the active conversation behind any cached messages.
	useEffect(() => {
		if (!selfId || !partnerId) {
			isFetchingRef.current = false;
			inFlightSocketMsgsRef.current = [];
			return undefined;
		}

		let cancelled = false;
		const reqId = requestIdRef.current + 1;
		requestIdRef.current = reqId;
		const key = makeKey(selfId, partnerId);
		inFlightSocketMsgsRef.current = [];
		isFetchingRef.current = true;

		onOptimisticReadRef.current?.(partnerId);
		chatCache.applyRead(selfId, partnerId, { by: "self" });
		notifyChatRead(partnerId, { optimistic: true });

		const fetchInitial = async () => {
			try {
				const res = await apiFetch(`/api/messages/${selfId}/${partnerId}?page=1&limit=50`);
				if (cancelled || requestIdRef.current !== reqId) return;
				if (!res || res.ok === false) {
					throw new Error("Could not load messages.");
				}
				const data = await res.json();
				if (cancelled || requestIdRef.current !== reqId) return;

				const serverMessages = Array.isArray(data)
					? data
					: (Array.isArray(data?.messages) ? data.messages : []);
				const serverHasMore = Boolean(data?.hasMore);
				const liveDuringFetch = inFlightSocketMsgsRef.current.slice();
				isFetchingRef.current = false;
				inFlightSocketMsgsRef.current = [];
				pruneOutboxForMessages(key, [...serverMessages, ...liveDuringFetch], selfId);

				setThreadState((prev) => {
					const base = prev.key === key ? prev : buildInitialState(selfId, partnerId);
					const merged = mergeServerAndLiveMessages(
						serverMessages,
						liveDuringFetch,
						base.messages,
						selfId
					);
					chatCache.setThread(selfId, partnerId, merged, { hasMore: serverHasMore });
					return {
						key,
						messages: merged,
						hasMore: serverHasMore,
						hasCache: true,
						hasLoaded: true,
						isLoading: false,
						isLoadingMore: false,
						page: 1,
						error: null,
					};
				});

				chatCache.applyRead(selfId, partnerId, { by: "self" });
				notifyChatRead(partnerId);
			} catch (err) {
				if (cancelled || requestIdRef.current !== reqId) return;
				isFetchingRef.current = false;
				inFlightSocketMsgsRef.current = [];
				console.error("Error loading conversation:", err);

				// Keep any cached content when a background refresh fails.
				setThreadState((prev) => {
					const base = prev.key === key ? prev : buildInitialState(selfId, partnerId);
					return {
						...base,
						key,
						isLoading: false,
						isLoadingMore: false,
						error: "Could not load messages.",
					};
				});
			}
		};

		fetchInitial();

		return () => {
			cancelled = true;
		};
	}, [selfId, partnerId, refreshNonce]);

	// Messages sent while the connection was down never arrive live: load the newest page again.
	useReconnect(() => setRefreshNonce((n) => n + 1));

	const receiveSocketMessage = useCallback((msg) => {
		if (!msg || !selfId || !partnerId) return;
		const key = makeKey(selfId, partnerId);
		if (activeKeyRef.current !== key) return;

		if (isFetchingRef.current) {
			inFlightSocketMsgsRef.current.push(msg);
		}
		pruneOutboxForMessages(key, [msg], selfId);

		setThreadState((prev) => {
			const base = prev.key === key ? prev : buildInitialState(selfId, partnerId);
			const nextMessages = mergeMessage(base.messages, msg, { selfId });
			if (nextMessages === base.messages) return prev.key === key ? prev : base;
			return {
				...base,
				key,
				messages: nextMessages,
			};
		});
		chatCache.applyMessage(selfId, msg, { isActive: true });
	}, [selfId, partnerId]);

	const receiveMessagesRead = useCallback((readerId) => {
		if (!readerId || !selfId || !partnerId) return;
		const key = makeKey(selfId, partnerId);
		if (String(readerId) !== partnerId) return;

		setThreadState((prev) => {
			const base = prev.key === key ? prev : buildInitialState(selfId, partnerId);
			let changed = false;
			const nextMessages = base.messages.map((m) => {
				if (m.read) return m;
				if (idOf(m.receiver) === String(readerId)) {
					changed = true;
					return { ...m, read: true };
				}
				return m;
			});
			if (!changed) return prev.key === key ? prev : base;
			return { ...base, key, messages: nextMessages };
		});
		chatCache.applyRead(selfId, readerId, { by: "partner" });
	}, [selfId, partnerId]);

	const loadOlder = useCallback(async () => {
		if (!selfId || !partnerId || !effective.hasMore || effective.isLoadingMore) {
			return false;
		}
		// Saved messages are fewer than a page, so load the newest page before any older one.
		if (!effective.hasLoaded) {
			if (!isFetchingRef.current) setRefreshNonce((n) => n + 1);
			return false;
		}
		const key = makeKey(selfId, partnerId);
		const reqId = requestIdRef.current;
		const nextPage = effective.page + 1;

		setThreadState((prev) => {
			const base = prev.key === key ? prev : buildInitialState(selfId, partnerId);
			return { ...base, key, isLoadingMore: true };
		});

		try {
			const res = await apiFetch(`/api/messages/${selfId}/${partnerId}?page=${nextPage}&limit=50`);
			if (requestIdRef.current !== reqId || activeKeyRef.current !== key) return false;
			if (!res || res.ok === false) {
				throw new Error("Could not load older messages.");
			}
			const data = await res.json();
			if (requestIdRef.current !== reqId || activeKeyRef.current !== key) return false;

			const older = Array.isArray(data)
				? data
				: (Array.isArray(data?.messages) ? data.messages : []);

			setThreadState((prev) => {
				if (prev.key !== key) return prev;
				return {
					...prev,
					messages: prependOlderMessages(prev.messages, older),
					hasMore: Boolean(data?.hasMore),
					page: nextPage,
					isLoadingMore: false,
				};
			});
			return true;
		} catch (err) {
			console.error("Error loading older messages", err);
			if (requestIdRef.current === reqId && activeKeyRef.current === key) {
				setThreadState((prev) => (prev.key === key ? { ...prev, isLoadingMore: false } : prev));
			}
			return false;
		}
	}, [selfId, partnerId, effective.hasMore, effective.hasLoaded, effective.isLoadingMore, effective.page]);

	const postMessage = useCallback(async (text, tempId, targetPartnerId, targetKey, clientMessageId) => {
		try {
			const res = await apiFetch("/api/messages", {
				method: "POST",
				body: JSON.stringify({
					senderId: selfId,
					receiverId: targetPartnerId,
					content: text,
					...(clientMessageId && { clientMessageId }),
				}),
			});
			if (res && res.ok === false) {
				throw new Error("Failed to send message");
			}
			const saved = res && typeof res.json === "function" ? await res.json().catch(() => null) : null;
			outbox.get(targetKey)?.delete(tempId);
			if (saved && saved._id) {
				chatCache.applyMessage(selfId, saved, { isActive: activeKeyRef.current === targetKey });
				onMessageCommittedRef.current?.(saved, targetPartnerId);
				setThreadState((prev) => {
					if (prev.key !== targetKey) return prev;
					return { ...prev, messages: mergeMessage(prev.messages, saved, { selfId, tempId }) };
				});
			} else {
				setThreadState((prev) => {
					if (prev.key !== targetKey) return prev;
					return {
						...prev,
						messages: prev.messages.map((m) =>
							m._id === tempId ? { ...m, status: undefined } : m
						),
					};
				});
			}
			return true;
		} catch (error) {
			console.error("Error sending message:", error);
			// Keep the bubble in the thread with failed status so the user can tap to retry.
			updateInOutbox(targetKey, tempId, { status: "failed" });
			setThreadState((prev) => {
				if (prev.key !== targetKey) return prev;
				return {
					...prev,
					messages: prev.messages.map((m) =>
						m._id === tempId ? { ...m, status: "failed" } : m
					),
				};
			});
			return false;
		}
	}, [selfId]);

	const sendTo = useCallback(async (currentPartner, rawText, isPhoto = false) => {
		const text = typeof rawText === "string" ? rawText.trim() : "";
		const targetPartnerId = String(idOf(currentPartner) || "");
		if (!text || !selfId || !targetPartnerId || currentPartner?.unavailable) {
			return false;
		}

		socket.emit("stopTyping", targetPartnerId);
		if (typingTimeoutRef.current) {
			clearTimeout(typingTimeoutRef.current);
			typingTimeoutRef.current = null;
		}
		typingPartnerRef.current = "";

		const targetKey = makeKey(selfId, targetPartnerId);
		const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		const clientMessageId = makeClientMessageId();
		const tempMsg = {
			_id: tempId,
			clientMessageId,
			sender: { ...user, _id: selfId },
			receiver: currentPartner,
			content: text,
			isPhoto,
			timestamp: new Date().toISOString(),
			read: false,
			status: "sending",
		};

		if (activeKeyRef.current === targetKey) {
			const fresh = buildInitialState(selfId, targetPartnerId);
			setThreadState((prev) => {
				const base = prev.key === targetKey ? prev : fresh;
				return { ...base, key: targetKey, messages: [...base.messages, tempMsg] };
			});
		}
		putInOutbox(targetKey, tempMsg);

		return postMessage(text, tempId, targetPartnerId, targetKey, clientMessageId);
	}, [selfId, user, postMessage]);

	const sendMessage = useCallback((rawText) => sendTo(activeChatRef.current, rawText), [sendTo]);

	const retryMessage = useCallback(async (failedMsg) => {
		if (!failedMsg || failedMsg.status !== "failed") return false;
		const currentPartner = activeChatRef.current;
		const targetPartnerId = String(idOf(currentPartner) || "");
		if (!selfId || !targetPartnerId || currentPartner?.unavailable) return false;

		const targetKey = makeKey(selfId, targetPartnerId);
		const tempId = failedMsg._id;
		const clientMessageId = failedMsg.clientMessageId || makeClientMessageId();
		updateInOutbox(targetKey, tempId, { status: "sending", clientMessageId });

		setThreadState((prev) => {
			if (prev.key !== targetKey) return prev;
			return {
				...prev,
				messages: prev.messages.map((m) =>
					m._id === tempId
						? { ...m, clientMessageId, status: "sending", timestamp: new Date().toISOString() }
						: m
				),
			};
		});

		return postMessage(failedMsg.content, tempId, targetPartnerId, targetKey, clientMessageId);
	}, [selfId, postMessage]);

	const uploadAndSendImage = useCallback(async (picked) => {
		// The photo goes to this person even if another chat is open when the upload ends.
		const target = activeChatRef.current;
		if (!picked || !target || target.unavailable) return false;

		if (!PHOTO_TYPES.includes(picked.type)) {
			alert("Please select a valid image file (PNG, JPG, WebP, GIF).");
			return false;
		}

		setIsUploadingImage(true);
		try {
			const file = await compressImage(picked);
			if (file.size > PHOTO_MAX_BYTES) {
				alert(PHOTO_TOO_BIG);
				return false;
			}
			const formData = new FormData();
			formData.append("image", file);
			formData.append("type", "postAttachment");

			const res = await apiFetch("/api/upload/image", {
				method: "POST",
				body: formData,
			});

			const data = await res.json();
			if (res.ok && data?.imageUrl) {
				return await sendTo(target, data.imageUrl, true);
			}
			alert(data?.message || "Failed to upload image.");
			return false;
		} catch (err) {
			console.error("Image upload failed:", err);
			// apiFetch throws on a refused upload, with the server's reason as the message.
			alert(err?.status ? err.message : "Network error occurred while uploading image.");
			return false;
		} finally {
			setIsUploadingImage(false);
		}
	}, [sendTo]);

	const emitTyping = useCallback(() => {
		if (!partnerId) return;
		socket.emit("typing", partnerId);
		typingPartnerRef.current = partnerId;
		if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
		typingTimeoutRef.current = setTimeout(() => {
			socket.emit("stopTyping", partnerId);
			typingPartnerRef.current = "";
			typingTimeoutRef.current = null;
		}, 2000);
	}, [partnerId]);

	const retryLoad = useCallback(() => {
		if (!selfId || !partnerId) return;
		const key = makeKey(selfId, partnerId);
		setThreadState((prev) => {
			const base = prev.key === key ? prev : buildInitialState(selfId, partnerId);
			return {
				...base,
				key,
				isLoading: !base.hasCache,
				error: null,
			};
		});
		setRefreshNonce((n) => n + 1);
	}, [selfId, partnerId]);

	return {
		messages: effective.messages,
		hasMore: effective.hasMore,
		hasCache: effective.hasCache,
		hasLoaded: effective.hasLoaded,
		isLoading: effective.isLoading,
		isLoadingMore: effective.isLoadingMore,
		error: effective.error,
		isUploadingImage,
		sendMessage,
		retryMessage,
		uploadAndSendImage,
		loadOlder,
		retryLoad,
		emitTyping,
		receiveSocketMessage,
		receiveMessagesRead,
	};
}

export default useConversation;
