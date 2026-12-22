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

// `enabled: false` (e.g. the top-bar chats list while it's closed) loads nothing and listens to nothing.
export default function useGroups(selfId, { enabled = true } = {}) {
	const [state, setState] = useState({ selfId, groups: [], loaded: false });
	const latestRequest = useRef(0);

	const reload = useCallback(() => {
		if (!selfId || !enabled) return;
		// Only the newest request may write, so a slow older reply never overwrites a newer one.
		const request = ++latestRequest.current;
		apiFetch("/api/groups")
			.then((res) => (res.ok ? res.json() : null))
			.then((groups) => {
				if (request === latestRequest.current && Array.isArray(groups)) setState({ selfId, groups, loaded: true });
			})
			.catch(() => {});
	}, [selfId, enabled]);

	useEffect(() => {
		if (!enabled) return undefined;
		reload();
		const patch = (fn) => setState((s) => (s.selfId === selfId ? { ...s, groups: fn(s.groups) } : s));
		const onMessage = (message) => {
			const gid = String(message?.group || "");
			patch((groups) => {
				if (!groups.some((g) => idOf(g) === gid)) return groups;
				// Sending counts as reading; a note about something I did ("Huy renamed the group") isn't new to me.
				const sentByMe = idOf(message.sender) === String(selfId);
				const myNote = String(message.actor || "") === String(selfId);
				const unreadAfter = (g) => (sentByMe ? 0 : myNote ? g.unread || 0 : (g.unread || 0) + 1);
				return groups
					.map((g) => (idOf(g) === gid ? { ...g, lastMessage: message, lastActivityAt: message.timestamp, unread: unreadAfter(g) } : g))
					.sort(byActivity);
			});
		};
		const onRead = ({ group, user } = {}) => {
			if (String(user) !== String(selfId)) return; // other people's reads only matter inside the chat
			patch((groups) => groups.map((g) => (idOf(g) === String(group) ? { ...g, unread: 0 } : g)));
		};
		// I left or was removed: the group goes from my list at once.
		const onLeft = ({ group } = {}) => {
			// A list request already on its way may still include the group: its reply must not bring it back.
			latestRequest.current += 1;
			patch((groups) => groups.filter((g) => idOf(g) !== String(group)));
		};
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
