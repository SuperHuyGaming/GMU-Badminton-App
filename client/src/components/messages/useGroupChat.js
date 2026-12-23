// client/src/components/messages/useGroupChat.js
// One open group chat: loads the group and its messages, sends, marks read, and follows live
// updates (new messages and who has read them). Kept apart from the one-to-one hook on purpose.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import useReconnect from "../../hooks/useReconnect";
import { markChatVisible } from "../../utils/chatState";
import { chatText } from "./messageUtils";
import { compressImage } from "../../utils/imageUtils";
import { PHOTO_MAX_BYTES, PHOTO_TOO_BIG, PHOTO_TYPES } from "./photoRules";

const refused = async (res, fallback) => {
	const body = await res.json().catch(() => ({}));
	return Object.assign(new Error(body?.message || fallback), { status: res.status });
};

// Failed requests carry their status. 403/404 mean I'm not in the group (or it's gone), so trying
// again can't help.
const isGone = (err) => err?.status === 403 || err?.status === 404;

const addOnce = (list, message) => (list.some((m) => m._id === message._id) ? list : [...list, message]);
const byTime = (a, b) => new Date(a.timestamp) - new Date(b.timestamp);
// Join two lists of messages without repeats, oldest first.
const mergeAll = (a, b) => b.reduce(addOnce, a).slice().sort(byTime);

const at = (m) => new Date(m.timestamp).getTime();
const MAX_CATCH_UP_PAGES = 10;
// While messages pour in, the group hears that I've read them at most this often.
const READ_GAP_MS = 3000;
let tempCount = 0;

async function loadPage(groupId, query = "") {
	const res = await apiFetch(`/api/groups/${groupId}/messages${query}`);
	if (!res.ok) throw await refused(res, "Couldn't load messages.");
	const page = await res.json();
	return { messages: page.messages || [], readBy: page.readBy || [], hasMore: Boolean(page.hasMore) };
}

// The newest messages. With some already on screen (coming back after a lost connection), goes back to
// the oldest of them: nothing in between is skipped, and what an admin removed meanwhile is gone.
async function loadNewest(groupId, oldestShown, stopped) {
	if (!oldestShown) return loadPage(groupId);
	const page = await loadPage(groupId, "?limit=100");
	for (let n = 1; n < MAX_CATCH_UP_PAGES && !stopped() && page.hasMore && page.messages.length && at(page.messages[0]) > at(oldestShown); n += 1) {
		const before = await loadPage(groupId, `?limit=100&before=${page.messages[0]._id}`);
		page.messages = [...before.messages, ...page.messages];
		page.hasMore = before.hasMore;
	}
	// Leave out anything older than what was on screen, so the place I'm reading at doesn't move.
	const from = page.messages.findIndex((m) => at(m) >= at(oldestShown));
	if (from > 0) return { ...page, messages: page.messages.slice(from), hasMore: true };
	return page;
}

export default function useGroupChat(groupId, selfId) {
	const selfIdRef = useRef(selfId);
	useEffect(() => {
		selfIdRef.current = selfId;
	}, [selfId]);
	const [loadingOlder, setLoadingOlder] = useState(false);
	const [state, setState] = useState({ groupId, group: null, messages: [], readBy: [], hasMore: false, error: "", gone: false, loading: true });
	// My messages on their way ("sending") or not sent ("failed"), shown under the rest until they are.
	const [outbox, setOutbox] = useState([]);
	// A photo uploads on its own, so typing stays possible meanwhile.
	const [uploadingPhoto, setUploadingPhoto] = useState(false);
	// Set when I'm taken out of this group, so a load already on its way can't reopen it.
	const removedFrom = useRef(null);
	const [reloadKey, setReloadKey] = useState(0);
	// A different group means a fresh start, without an extra render pass through an effect.
	const view = state.groupId === groupId ? state : { groupId, group: null, messages: [], readBy: [], hasMore: false, error: "", gone: false, loading: true };

	const shownRef = useRef([]);
	useEffect(() => {
		shownRef.current = view.messages;
	}, [view.messages]);

	// A chat left open in a background tab hasn't been seen yet: it counts as read once I'm back.
	const readWhenBack = useRef(false);
	const lastRead = useRef(0);
	const readTimer = useRef(null);
	const sendRead = useCallback(() => {
		clearTimeout(readTimer.current);
		readTimer.current = null;
		readWhenBack.current = false;
		lastRead.current = Date.now();
		apiFetch(`/api/groups/${groupId}/read`, { method: "PUT" }).catch(() => {});
	}, [groupId]);
	// At once, or together with the messages that follow within a few seconds.
	const markRead = useCallback(() => {
		const wait = lastRead.current + READ_GAP_MS - Date.now();
		if (document.visibilityState === "hidden") readWhenBack.current = true;
		else if (wait <= 0) sendRead();
		else readTimer.current ||= setTimeout(sendRead, wait);
	}, [sendRead]);

	// I'm not in the group any more: the chat closes up and nothing more arrives.
	const closeUp = useCallback(
		(error) => {
			removedFrom.current = groupId;
			setOutbox([]);
			setState((s) => (s.groupId === groupId ? { ...s, group: null, messages: [], readBy: [], hasMore: false, gone: true, loading: false, error } : s));
		},
		[groupId],
	);
	// Says what went wrong, unless the chat has closed meanwhile (then it already says why).
	const showError = useCallback((error) => setState((s) => (s.groupId === groupId && !s.gone ? { ...s, error } : s)), [groupId]);

	useEffect(() => {
		let cancelled = false;
		const shown = shownRef.current;
		(async () => {
			try {
				const [groupRes, page] = await Promise.all([apiFetch(`/api/groups/${groupId}`), loadNewest(groupId, shown[0], () => cancelled)]);
				if (!groupRes.ok) throw await refused(groupRes, "Couldn't open this group.");
				const group = await groupRes.json();
				if (cancelled || removedFrom.current === groupId) return;
				const before = new Set(shown.map((m) => m._id));
				setState((s) => {
					// Keep any message that arrived, or earlier ones I asked for, while this was loading.
					const arrived = (s.groupId === groupId ? s.messages : []).filter((m) => !before.has(m._id));
					const messages = mergeAll(page.messages, arrived);
					const hasMore = messages[0]?._id === page.messages[0]?._id ? page.hasMore : s.hasMore;
					return { groupId, group, ...page, messages, hasMore, error: "", gone: false, loading: false };
				});
				markRead();
			} catch (err) {
				if (!cancelled && removedFrom.current !== groupId) {
					// Removed while offline: close the chat up, as the live event would have.
					const closed = isGone(err) ? { group: null, messages: [], readBy: [], hasMore: false } : {};
					setState((s) => ({ ...s, ...closed, groupId, loading: false, gone: isGone(err), error: err.message || "Couldn't open this group." }));
				}
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [groupId, markRead, reloadKey]);

	useEffect(() => {
		const onMessage = (message) => {
			if (String(message?.group) !== String(groupId) || removedFrom.current === groupId) return;
			setState((s) => (s.groupId === groupId ? { ...s, messages: mergeAll(s.messages, [message]) } : s));
			if (String(message.sender?._id ?? message.sender ?? "") === String(selfIdRef.current)) {
				// Sending already counts as reading on the server. This may get here before the reply does.
				setOutbox((list) => {
					const same = list.find((m) => m.status === "sending" && m.content === chatText(message.content));
					return same ? list.filter((m) => m !== same) : list;
				});
			} else if (String(message.actor || "") !== String(selfIdRef.current)) markRead();
		};
		const onRead = ({ group, user, lastReadAt } = {}) => {
			if (String(group) !== String(groupId)) return;
			setState((s) => {
				if (s.groupId !== groupId) return s;
				const others = s.readBy.filter((r) => String(r.user) !== String(user));
				return { ...s, readBy: [...others, { user: String(user), lastReadAt }] };
			});
		};
		const onUpdated = (group) => {
			if (String(group?._id) !== String(groupId)) return;
			if (removedFrom.current === groupId) {
				// Added back: open the group again, with only what I may see from my new join.
				const back = (group.members || []).some((m) => String(m.user?._id ?? m.user) === String(selfIdRef.current));
				if (back) {
					removedFrom.current = null;
					setState((s) => ({ ...s, groupId, loading: true, error: "" }));
					setReloadKey((k) => k + 1);
				}
				return;
			}
			setState((s) => (s.groupId === groupId ? { ...s, group: { ...s.group, ...group } } : s));
		};
		// An admin censored a message: it disappears for everyone.
		const onRemoved = ({ group, _id } = {}) => {
			if (String(group) !== String(groupId)) return;
			setState((s) => (s.groupId === groupId ? { ...s, messages: s.messages.filter((m) => m._id !== _id) } : s));
		};
		const onLeft = ({ group } = {}) => {
			if (String(group) === String(groupId)) closeUp("You're no longer in this group.");
		};
		socket.on("groupMessage", onMessage);
		socket.on("groupRead", onRead);
		socket.on("groupUpdated", onUpdated);
		socket.on("groupMessageRemoved", onRemoved);
		socket.on("groupRemoved", onLeft);
		return () => {
			socket.off("groupMessage", onMessage);
			socket.off("groupRead", onRead);
			socket.off("groupUpdated", onUpdated);
			socket.off("groupMessageRemoved", onRemoved);
			socket.off("groupRemoved", onLeft);
		};
	}, [groupId, markRead, closeUp]);

	// The server skips phone notifications for a group I have on screen (server/services/openGroups.js).
	const sayIfOpen = useCallback(() => {
		socket.emit(document.visibilityState === "hidden" ? "groupClosed" : "groupOpened", groupId);
	}, [groupId]);
	useEffect(() => {
		// While it's on screen, new messages here don't add to the unread counts (useGroups.js).
		let notVisible = () => {};
		const onVisibility = () => {
			notVisible();
			notVisible = document.visibilityState === "hidden" ? () => {} : markChatVisible(`group:${groupId}`);
			sayIfOpen();
			// Back again with something new, or gone within seconds of seeing it.
			if (readTimer.current || (readWhenBack.current && document.visibilityState !== "hidden")) sendRead();
		};
		onVisibility();
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			document.removeEventListener("visibilitychange", onVisibility);
			notVisible();
			if (readTimer.current) sendRead();
			lastRead.current = 0;
			readWhenBack.current = false;
			socket.emit("groupClosed", groupId);
		};
	}, [groupId, sayIfOpen, sendRead]);

	// Messages sent while the connection was down never arrive live: load the newest page again.
	useReconnect(() => {
		sayIfOpen();
		setReloadKey((k) => k + 1);
	});

	const post = useCallback(
		async (body, tempId) => {
			try {
				const res = await apiFetch(`/api/groups/${groupId}/messages`, { method: "POST", body: JSON.stringify(body) });
				if (!res.ok) throw await refused(res, "That didn't send. Please try again.");
				const saved = await res.json();
				if (removedFrom.current === groupId) return;
				setState((s) => (s.groupId === groupId ? { ...s, messages: mergeAll(s.messages, [{ ...saved, tempId }]), error: "" } : s));
				if (tempId) setOutbox((list) => list.filter((m) => m._id !== tempId));
			} catch (err) {
				if (isGone(err)) closeUp(err.message);
				throw err;
			}
		},
		[groupId, closeUp],
	);

	// Same rules and upload route as photos in one-to-one chats (useConversation.js).
	const sendPhoto = useCallback(
		async (picked) => {
			if (!picked) return false;
			const fail = (message) => {
				showError(message);
				return false;
			};
			if (!PHOTO_TYPES.includes(picked.type)) return fail("Please pick an image file (PNG, JPG, WebP or GIF).");
			setUploadingPhoto(true);
			try {
				const file = await compressImage(picked);
				if (file.size > PHOTO_MAX_BYTES) return fail(PHOTO_TOO_BIG);
				const form = new FormData();
				form.append("image", file);
				form.append("type", "postAttachment");
				const up = await apiFetch("/api/upload/image", { method: "POST", body: form });
				if (!up.ok) throw await refused(up, "The photo didn't upload. Please try again.");
				const { imageUrl } = await up.json();
				if (!imageUrl) throw new Error("The photo didn't upload. Please try again.");
				await post({ photoUrl: imageUrl });
				return true;
			} catch (err) {
				return fail(err.message || "The photo didn't upload. Please try again.");
			} finally {
				setUploadingPhoto(false);
			}
		},
		[post, showError],
	);

	// The bubble shows at once. If it doesn't send it stays, to tap and try again.
	const deliver = useCallback(
		async (message) => {
			setOutbox((list) => [...list.filter((m) => m._id !== message._id), { ...message, status: "sending" }]);
			try {
				await post({ content: message.content }, message._id);
			} catch (err) {
				setOutbox((list) => list.map((m) => (m._id === message._id ? { ...m, status: "failed" } : m)));
				if (err.status) showError(err.message); // offline needs no more than the bubble's own note
			}
		},
		[post, showError],
	);
	const send = useCallback(
		(text) => {
			const content = text.trim();
			if (content) deliver({ _id: `temp-${++tempCount}`, group: groupId, sender: { _id: selfId }, kind: "text", content, timestamp: new Date().toISOString() });
		},
		[deliver, groupId, selfId],
	);

	const loadOlder = useCallback(async () => {
		const oldest = view.messages[0];
		if (!oldest || !view.hasMore || loadingOlder) return;
		setLoadingOlder(true);
		try {
			const res = await apiFetch(`/api/groups/${groupId}/messages?before=${oldest._id}`);
			if (!res.ok) throw await refused(res, "Couldn't load earlier messages.");
			const page = await res.json();
			if (removedFrom.current === groupId) return;
			setState((s) => (s.groupId === groupId ? { ...s, messages: mergeAll(s.messages, page.messages || []), hasMore: Boolean(page.hasMore) } : s));
		} catch (err) {
			if (isGone(err)) closeUp(err.message);
			else showError(err.message);
		} finally {
			setLoadingOlder(false);
		}
	}, [groupId, view.messages, view.hasMore, loadingOlder, closeUp, showError]);

	// Try the first load again (after it failed, for example offline).
	const retry = useCallback(() => {
		if (removedFrom.current === groupId) return;
		setState((s) => ({ ...s, groupId, loading: true, error: "" }));
		setReloadKey((k) => k + 1);
	}, [groupId]);

	// A change I made in settings, as the server saved it.
	const applyGroup = useCallback((group) => setState((s) => (s.groupId === groupId && s.group ? { ...s, group: { ...s.group, ...group } } : s)), [groupId]);

	const messages = useMemo(() => {
		const mine = outbox.filter((m) => m.group === groupId);
		return mine.length ? [...view.messages, ...mine] : view.messages;
	}, [view.messages, outbox, groupId]);
	return { ...view, messages, applyGroup, send, retryMessage: deliver, sendPhoto, uploadingPhoto, loadOlder, loadingOlder, retry };
}
