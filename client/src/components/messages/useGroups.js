// client/src/components/messages/useGroups.js
// The groups I'm in, for the inbox. Loaded once, then kept up to date from live events in place:
// a new message moves its group to the top and counts as unread (unless it's mine), and my own
// read clears the count. Only a change to the group itself (created, renamed, members) reloads.
import { useCallback, useEffect, useRef, useState } from "react";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import useReconnect from "../../hooks/useReconnect";

const byActivity = (a, b) => new Date(b.lastActivityAt || 0) - new Date(a.lastActivityAt || 0);
const idOf = (x) => String(x?._id ?? x ?? "");
const timeOf = (value) => new Date(value || 0).getTime();

// What each live event does to the list. Each gives the list back unchanged when it doesn't apply.
const changes = {
	message: (groups, message, selfId) =>
		groups
			.map((g) => {
				if (idOf(g) !== String(message?.group || "")) return g;
				// Already part of the list the server sent, or a repeat: don't count it again.
				if (g.lastMessage?._id === message._id || timeOf(message.timestamp) <= timeOf(g.countedTo)) return g;
				// Sending counts as reading; a note about something I did ("Huy renamed the group") isn't new to me.
				const sentByMe = idOf(message.sender) === String(selfId);
				const myNote = String(message.actor || "") === String(selfId);
				const unread = sentByMe ? 0 : (g.unread || 0) + (myNote ? 0 : 1);
				return { ...g, lastMessage: message, lastActivityAt: message.timestamp, unread };
			})
			.sort(byActivity),
	read: (groups, { group, user, lastReadAt } = {}, selfId) => {
		if (String(user) !== String(selfId)) return groups; // other people's reads only matter inside the chat
		// The list may already hold a message newer than this read.
		return groups.map((g) => (idOf(g) === String(group) && !(timeOf(lastReadAt) && timeOf(lastReadAt) < timeOf(g.countedTo)) ? { ...g, unread: 0 } : g));
	},
	// I left or was removed: the group goes from my list at once.
	left: (groups, { group } = {}) => groups.filter((g) => idOf(g) !== String(group)),
};

// `enabled: false` (e.g. the top-bar chats list while it's closed) loads nothing and listens to nothing.
export default function useGroups(selfId, { enabled = true } = {}) {
	const [state, setState] = useState({ selfId, groups: [], loaded: false });
	const latestRequest = useRef(0);
	// Live events since the newest request went out (null when none is on its way). Its reply may have
	// been made before them, so they are applied to it again when it lands.
	const sinceRequest = useRef(null);

	const reload = useCallback(() => {
		if (!selfId || !enabled) return;
		// Only the newest request may write, so a slow older reply never overwrites a newer one.
		const request = ++latestRequest.current;
		sinceRequest.current = [];
		apiFetch("/api/groups")
			.then((res) => (res.ok ? res.json() : null))
			.catch(() => null)
			.then((groups) => {
				if (request !== latestRequest.current) return;
				const missed = sinceRequest.current || [];
				sinceRequest.current = null;
				if (!Array.isArray(groups)) {
					// It didn't load: keep what is shown, and don't leave the inbox waiting for it.
					setState((s) => ({ selfId, groups: s.selfId === selfId ? s.groups : [], loaded: true }));
					return;
				}
				// Every message up to the last one is in the server's unread count.
				const counted = groups.map((g) => ({ ...g, countedTo: g.lastMessage?.timestamp }));
				setState({ selfId, groups: missed.reduce((list, [kind, payload]) => changes[kind](list, payload, selfId), counted), loaded: true });
			})
			.catch(() => {});
	}, [selfId, enabled]);

	useEffect(() => {
		if (!enabled) return undefined;
		reload();
		const follow = (kind) => (payload) => {
			sinceRequest.current?.push([kind, payload]);
			setState((s) => (s.selfId === selfId ? { ...s, groups: changes[kind](s.groups, payload, selfId) } : s));
		};
		const onMessage = follow("message");
		const onRead = follow("read");
		const onLeft = follow("left");
		socket.on("groupMessage", onMessage);
		socket.on("groupRead", onRead);
		socket.on("groupUpdated", reload);
		// A censored message may be the preview line, so fetch the list again.
		socket.on("groupMessageRemoved", reload);
		socket.on("groupRemoved", onLeft);
		return () => {
			socket.off("groupMessage", onMessage);
			socket.off("groupRead", onRead);
			socket.off("groupUpdated", reload);
			socket.off("groupMessageRemoved", reload);
			socket.off("groupRemoved", onLeft);
		};
	}, [reload, selfId, enabled]);

	// Whatever happened while the connection was down never arrives live.
	useReconnect(reload);

	return state.selfId === selfId ? { groups: state.groups, loaded: state.loaded, reload } : { groups: [], loaded: false, reload };
}
