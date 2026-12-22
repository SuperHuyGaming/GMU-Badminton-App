// client/src/components/messages/messageUtils.js
import { idOf, isTempMessage, mergeMessage } from "../../utils/chatState";

const ATTACHMENT_EXT_RE = /\.(mp4|mov|webm|m4v|avi|mkv|ogv|mp3|wav|m4a|ogg|aac|flac|pdf|doc|docx|xls|xlsx|ppt|pptx|csv|txt|zip|rar|7z|tar|gz|ics|rtf)$/i;
const URL_IN_TEXT_RE = /https?:\/\/[^\s<>]+/gi;
const TRAILING_PUNCT_RE = /[.,!?;:]+$/;

/**
 * Chat text as it was typed: the server's filter stores < and > as &lt; and &gt;. Only for text React or the
 * clipboard shows as plain text, never for HTML. Look for links after this, not before, so that a link
 * goes to exactly the address shown.
 */
export const chatText = (text) =>
	typeof text === "string" ? text.replace(/&(lt|gt);/g, (_, name) => (name === "lt" ? "<" : ">")) : text;

export const getSenderId = (msg) => idOf(msg?.sender) || "";

export const parseSingleUrl = (value) => {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed || /\s/.test(trimmed)) return null;
	if (!/^https?:\/\//i.test(trimmed)) return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
		if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
};

export const isAttachmentUrl = (value) => {
	const parsed = parseSingleUrl(value);
	if (!parsed) return false;
	const host = parsed.hostname.toLowerCase();
	const pathname = parsed.pathname;
	if (ATTACHMENT_EXT_RE.test(pathname)) return true;
	if (
		(host === "cloudinary.com" || host.endsWith(".cloudinary.com")) &&
		/\/(video|raw)\/upload\//i.test(pathname)
	) {
		return true;
	}
	return false;
};

/** Whether text looks like the address of an uploaded photo. Good for a label; to show a picture, ask isPhotoMessage. */
export const isImageUrl = (url) => {
	const parsed = parseSingleUrl(url);
	return Boolean(parsed) && parsed.hostname === "res.cloudinary.com" && /^\/[^/]+\/image\/upload\//.test(parsed.pathname) && !isAttachmentUrl(url);
};

/**
 * Whether to show a message as a picture. Loading a picture tells whoever hosts it who opened the chat, so
 * the server marks the ones we host: `isPhoto` in a one-to-one chat, `kind` in a group. Others stay links.
 */
export const isPhotoMessage = (message) => {
	if (!message || message.isDeletedByAdmin) return false;
	return (message.kind ? message.kind === "photo" : message.isPhoto === true) && isImageUrl(message.content);
};

const trimUrlTrailingPunctuation = (raw) => {
	let url = raw;
	while (url.length > 0) {
		if (TRAILING_PUNCT_RE.test(url)) {
			url = url.replace(TRAILING_PUNCT_RE, "");
			continue;
		}
		const last = url[url.length - 1];
		if (last === ")" || last === "]" || last === "}") {
			const open = last === ")" ? "(" : (last === "]" ? "[" : "{");
			const openCount = (url.match(new RegExp(`\\${open}`, "g")) || []).length;
			const closeCount = (url.match(new RegExp(`\\${last}`, "g")) || []).length;
			if (closeCount > openCount) {
				url = url.slice(0, -1);
				continue;
			}
		}
		break;
	}
	return url;
};

export const splitTextWithLinks = (text) => {
	if (typeof text !== "string" || !text) return [];
	if (!/https?:\/\//i.test(text)) {
		return [{ type: "text", value: text }];
	}
	const parts = [];
	let lastIndex = 0;
	const regex = new RegExp(URL_IN_TEXT_RE.source, "gi");
	let match;
	while ((match = regex.exec(text)) !== null) {
		const candidate = trimUrlTrailingPunctuation(match[0]);
		const parsed = parseSingleUrl(candidate);
		if (!parsed) continue;
		const start = match.index;
		if (start > lastIndex) {
			parts.push({ type: "text", value: text.slice(lastIndex, start) });
		}
		parts.push({ type: "link", value: candidate, href: parsed.href });
		lastIndex = start + candidate.length;
		regex.lastIndex = lastIndex;
	}
	if (lastIndex < text.length) {
		parts.push({ type: "text", value: text.slice(lastIndex) });
	}
	return parts.length > 0 ? parts : [{ type: "text", value: text }];
};

export const formatMessagePreview = (messageOrContent, { isMine = false, emptyText = "" } = {}) => {
	if (!messageOrContent) return emptyText;
	const isObj = typeof messageOrContent === "object";
	if (isObj && messageOrContent.isDeletedByAdmin) {
		return isMine ? "You: Message removed" : "Message removed";
	}
	const raw = chatText(isObj ? messageOrContent.content : messageOrContent);
	if (typeof raw !== "string") return emptyText;
	const trimmed = raw.trim();
	if (!trimmed) return emptyText;

	if (isImageUrl(trimmed)) {
		return isMine ? "You sent a photo" : "Sent a photo";
	}
	if (isAttachmentUrl(trimmed)) {
		return isMine ? "You sent an attachment" : "Sent an attachment";
	}
	if (parseSingleUrl(trimmed)) {
		return isMine ? "You sent a link" : "Sent a link";
	}
	return isMine ? `You: ${raw}` : raw;
};

export const formatTime = (dateString) => {
	if (!dateString) return "";
	const date = new Date(dateString);
	if (Number.isNaN(date.getTime())) return "";
	const now = new Date();
	const isToday = now.toDateString() === date.toDateString();
	if (isToday) return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
	const isThisYear = now.getFullYear() === date.getFullYear();
	if (isThisYear) {
		return date.toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
	}
	return date.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const formatLastActive = (dateString) => {
	if (!dateString) return "Offline";
	const date = new Date(dateString);
	if (Number.isNaN(date.getTime())) return "Offline";
	const diffInSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
	if (diffInSeconds < 60) return "Active just now";
	if (diffInSeconds < 3600) return `Active ${Math.floor(diffInSeconds / 60)}m ago`;
	if (diffInSeconds < 86400) return `Active ${Math.floor(diffInSeconds / 3600)}h ago`;
	if (diffInSeconds < 604800) return `Active ${Math.floor(diffInSeconds / 86400)}d ago`;
	return `Active on ${date.toLocaleDateString()}`;
};

export const formatRelativeTime = (dateString) => {
	if (!dateString) return "";
	const date = new Date(dateString);
	if (Number.isNaN(date.getTime())) return "";
	const now = new Date();
	const diffInSec = Math.floor((now.getTime() - date.getTime()) / 1000);

	if (diffInSec < 60) return "now";
	if (diffInSec < 3600) return `${Math.floor(diffInSec / 60)}m`;
	if (diffInSec < 86400 && now.toDateString() === date.toDateString()) {
		return `${Math.floor(diffInSec / 3600)}h`;
	}

	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	if (yesterday.toDateString() === date.toDateString()) {
		return "Yesterday";
	}

	if (now.getFullYear() === date.getFullYear()) {
		return date.toLocaleDateString([], { month: "short", day: "numeric" });
	}

	return date.toLocaleDateString([], { month: "short", day: "numeric", year: "2-digit" });
};

export const formatInboxPreview = (chat, selfId) => {
	const last = chat?.lastMessage;
	if (!last) return "No messages yet";
	if (typeof last === "string") {
		return formatMessagePreview(last, { isMine: false, emptyText: "No messages yet" });
	}
	const mine = Boolean(selfId && String(idOf(last.sender)) === String(selfId));
	return formatMessagePreview(last, { isMine: mine, emptyText: "No messages yet" });
};

export const mergeServerAndLiveMessages = (serverMessages, liveMessages, existingMessages, selfId) => {
	const deduped = [];
	const seenIds = new Set();
	for (const m of Array.isArray(serverMessages) ? serverMessages : []) {
		const mid = idOf(m);
		if (mid && seenIds.has(mid)) continue;
		if (mid) seenIds.add(mid);
		deduped.push(m);
	}

	let merged = deduped;
	for (const live of Array.isArray(liveMessages) ? liveMessages : []) {
		merged = mergeMessage(merged, live, { selfId });
	}

	// Preserve any in-flight optimistic ("sending") or failed temp bubbles not yet confirmed by the server.
	for (const existing of Array.isArray(existingMessages) ? existingMessages : []) {
		if (!isTempMessage(existing)) continue;
		if (existing.status !== "sending" && existing.status !== "failed") continue;
		const alreadyInList = merged.some((m) => m._id === existing._id);
		if (alreadyInList) continue;
		const matchedByContent =
			existing.status === "sending" &&
			merged.some(
				(m) =>
					!isTempMessage(m) &&
					getSenderId(m) === String(selfId) &&
					m.content === existing.content &&
					Math.abs(new Date(m.timestamp || m.createdAt || 0) - new Date(existing.timestamp || 0)) < 60000
			);
		if (!matchedByContent) {
			merged = [...merged, existing];
		}
	}

	return merged;
};

export const prependOlderMessages = (currentMessages, olderMessages) => {
	const existingIds = new Set(currentMessages.map((m) => idOf(m)).filter(Boolean));
	const freshOlder = [];
	const seenOlder = new Set();
	for (const m of Array.isArray(olderMessages) ? olderMessages : []) {
		const mid = idOf(m);
		if (mid && (existingIds.has(mid) || seenOlder.has(mid))) continue;
		if (mid) seenOlder.add(mid);
		freshOlder.push(m);
	}
	return [...freshOlder, ...currentMessages];
};

export const applyMessageToInboxList = (list, msg, { selfId, activePartnerId }) => {
	if (!msg || !msg.sender || !msg.receiver) return list;
	const isMine = idOf(msg.sender) === String(selfId);
	const otherUser = isMine ? msg.receiver : msg.sender;
	const otherId = idOf(otherUser);
	if (!otherId) return list;

	const prev = Array.isArray(list) ? list : [];
	const existingIndex = prev.findIndex((c) => idOf(c.friend) === otherId);
	const existing = existingIndex >= 0 ? prev[existingIndex] : null;
	if (existing && idOf(existing.lastMessage) === idOf(msg)) return prev;
	// A late copy of an older message must not replace a newer one.
	if (existing?.lastMessage && new Date(msg.timestamp) < new Date(existing.lastMessage.timestamp)) return prev;

	const isActive = Boolean(activePartnerId) && String(activePartnerId) === String(otherId);
	const nextFriend = existing?.friend
		? {
			...existing.friend,
			...(typeof otherUser === "object" && otherUser?.name ? { name: otherUser.name } : {}),
			...(typeof otherUser === "object" && otherUser?.profilePic ? { profilePic: otherUser.profilePic } : {}),
		}
		: (typeof otherUser === "object" ? otherUser : { _id: otherId });

	const updatedRow = {
		friend: nextFriend,
		lastMessage: msg,
		unreadCount: isActive ? 0 : (existing?.unreadCount || 0) + (isMine ? 0 : 1),
	};

	const next = prev.slice();
	if (existingIndex >= 0) {
		next.splice(existingIndex, 1);
	}
	next.unshift(updatedRow);
	return next;
};
