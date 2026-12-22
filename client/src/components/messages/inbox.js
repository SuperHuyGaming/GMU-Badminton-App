// client/src/components/messages/inbox.js
// One inbox for one-to-one chats and group chats: each becomes the same kind of item, so the
// desktop list and the phone inbox render rows without caring which kind it is.
import { previewText } from "../chat/chatFormat";
import { chatText } from "./messageUtils";

const idOf = (x) => String(x?._id ?? x ?? "");
const firstName = (person) => (person?.name || "").trim().split(/\s+/)[0] || "Someone";
const timeOf = (value) => {
	const t = new Date(value || 0).getTime();
	return Number.isNaN(t) ? 0 : t;
};

const others = (group, selfId) => (group.members || []).map((m) => m.user).filter((u) => u && idOf(u) !== String(selfId));

/** A group's name, or its other members' first names when it has none. */
export function groupTitle(group, selfId) {
	if (group?.name?.trim()) return group.name.trim();
	const names = others(group, selfId).map(firstName);
	if (names.length === 0) return "Group";
	if (names.length === 1) return names[0];
	if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
	return `${names.slice(0, 3).join(", ")} and ${names.length - 3} others`;
}

function groupPreview(group, selfId) {
	const msg = group.lastMessage;
	if (!msg) return "Group created";
	if (msg.kind === "system") return msg.content;
	const body = msg.kind === "photo" ? "Photo" : chatText(msg.content);
	if (!msg.sender) return `Unavailable user: ${body}`;
	const who = idOf(msg.sender) === String(selfId) ? "You" : firstName(msg.sender);
	return `${who}: ${body}`;
}

/**
 * Turns the one-to-one chat list and the group list into one list, newest activity first.
 * Each item: { kind, id, key, title, people, preview, lastAt, unread, muted, source }.
 */
export function toInboxItems({ directChats = [], groups = [], selfId }) {
	const direct = directChats.map((chat) => {
		const friend = chat.friend || {};
		const at = chat.lastMessage?.timestamp || chat.lastMessage?.createdAt;
		return {
			kind: "direct",
			id: idOf(friend),
			key: `direct:${idOf(friend)}`,
			title: friend.name || "Badminton Player",
			people: [friend],
			preview: previewText(chat, selfId),
			lastAt: at,
			unread: chat.unreadCount || 0,
			muted: false,
			source: chat,
		};
	});
	const grouped = groups.map((group) => {
		const at = group.lastMessage?.timestamp || group.lastActivityAt;
		return {
			kind: "group",
			id: idOf(group),
			key: `group:${idOf(group)}`,
			title: groupTitle(group, selfId),
			people: others(group, selfId),
			preview: groupPreview(group, selfId),
			lastAt: at,
			unread: group.unread || 0,
			muted: Boolean(group.muted),
			source: group,
		};
	});
	return [...direct, ...grouped].sort((a, b) => timeOf(b.lastAt) - timeOf(a.lastAt));
}
