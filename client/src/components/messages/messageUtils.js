// client/src/components/messages/messageUtils.js
import { idOf, isTempMessage, mergeMessage } from "../../utils/chatState";
import { previewText } from "../chat/chatFormat";

export const getSenderId = (msg) => idOf(msg?.sender) || "";

export const isImageUrl = (url) => {
	if (typeof url !== "string") return false;
	const trimmed = url.trim();
	if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return false;
	return (
		trimmed.includes("cloudinary.com") ||
		trimmed.includes("res.cloudinary.com") ||
		/\.(jpeg|jpg|gif|png|webp|svg)($|\?)/i.test(trimmed)
	);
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
	if (last && typeof last === "object" && isImageUrl(last.content)) {
		const mine = selfId && String(idOf(last.sender)) === String(selfId);
		return mine ? "You: Sent a photo" : "Sent a photo";
	}
	return previewText(chat, selfId);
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
