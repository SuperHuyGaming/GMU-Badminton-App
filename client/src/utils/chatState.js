// client/src/utils/chatState.js
// Shared helpers for the two chat surfaces (Messages page + FloatingChatDock) and the
// global unread-messages badge (useNotifications).

// --- Which conversations are currently on screen ---------------------------------
// A message that arrives in a conversation the user is looking at is read immediately,
// so it must not bump the unread badge. Each visible chat surface registers the partner id
// it is showing; useNotifications checks this before incrementing.
const visibleChats = new Map(); // partnerId -> number of surfaces showing it

export const markChatVisible = (partnerId) => {
	if (!partnerId) return () => {};
	const id = String(partnerId);
	visibleChats.set(id, (visibleChats.get(id) || 0) + 1);
	return () => {
		const n = (visibleChats.get(id) || 0) - 1;
		if (n <= 0) visibleChats.delete(id);
		else visibleChats.set(id, n);
	};
};

export const isChatVisible = (partnerId) => Boolean(partnerId) && visibleChats.has(String(partnerId));

// --- "A conversation was read" broadcast -------------------------------------------
// useNotifications (navbar badge) and FloatingChatDock (launcher badge) listen for this.
export const CHAT_READ_EVENT = "chatRead";
// Pass { optimistic: true } before the server has marked the conversation read: listeners then
// only clear their local count for that partner and skip re-fetching (which would still see it unread).
export const notifyChatRead = (partnerId, { optimistic = false } = {}) => {
	window.dispatchEvent(new CustomEvent(CHAT_READ_EVENT, {
		detail: { partnerId: partnerId ? String(partnerId) : null, optimistic },
	}));
};

// --- Message list merging ------------------------------------------------------------
export const idOf = (ref) => {
	if (ref == null) return undefined;
	if (typeof ref === "object") return ref._id != null ? String(ref._id) : (ref.id != null ? String(ref.id) : undefined);
	return String(ref);
};

export const isTempMessage = (m) => typeof m?._id === "string" && m._id.startsWith("temp-");

export const makeClientMessageId = () => {
	if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
		return crypto.randomUUID();
	}
	return `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

/**
 * Chat text as it was typed: the server's filter stores < and > as &lt; and &gt;. Only for text React or the
 * clipboard shows as plain text, never for HTML. Look for links after this, not before, so that a link
 * goes to exactly the address shown.
 */
export const chatText = (text) =>
	typeof text === "string" ? text.replace(/&(lt|gt);/g, (_, name) => (name === "lt" ? "<" : ">")) : text;

/**
 * Whether my bubble that is still sending (or failed) is this saved message. Their ids decide when both have
 * one, so the same words sent twice stay two messages. Without them: still sending, with the same text.
 * `within` limits how far apart (ms) those two may be.
 */
export const isCopyOf = (temp, saved, selfId, within = Infinity) => {
	if (!selfId || idOf(saved?.sender) !== String(selfId)) return false;
	if (temp.clientMessageId && saved.clientMessageId) return temp.clientMessageId === saved.clientMessageId;
	if (temp.status !== "sending" || chatText(temp.content) !== chatText(saved.content)) return false;
	const sentAt = (m) => new Date(m.timestamp || m.createdAt || 0).getTime();
	return within === Infinity || Math.abs(sentAt(saved) - sentAt(temp)) < within;
};

/** How far apart a bubble and a loaded message with the same words may be and still be the same one. */
export const COPY_WINDOW_MS = 60000;

/**
 * Merge a server message (from the socket echo or the POST response) into a message list.
 * - already present (same _id): the list is returned unchanged (dropping any redundant temp copy)
 * - sent by me and an optimistic copy exists: that copy is replaced (by tempId when known,
 *   otherwise the oldest one isCopyOf accepts)
 * - otherwise it is appended
 */
export const mergeMessage = (list, msg, { selfId, tempId } = {}) => {
	if (!msg) return list;
	const msgId = idOf(msg);
	if (msgId && list.some((m) => idOf(m) === msgId)) {
		// Real copy already in the list; drop the now-redundant optimistic copy if any.
		const isRedundant = (m) =>
			(tempId && m._id === tempId) ||
			(isTempMessage(m) && Boolean(m.clientMessageId) && m.clientMessageId === msg.clientMessageId);
		return list.some(isRedundant) ? list.filter((m) => !isRedundant(m)) : list;
	}
	let idx = -1;
	if (tempId) idx = list.findIndex((m) => m._id === tempId);
	if (idx < 0) idx = list.findIndex((m) => isTempMessage(m) && isCopyOf(m, msg, selfId));
	if (idx >= 0) {
		const next = list.slice();
		next[idx] = msg;
		return next;
	}
	return [...list, msg];
};
