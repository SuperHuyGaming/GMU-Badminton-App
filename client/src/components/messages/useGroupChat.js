// client/src/components/messages/useGroupChat.js
// One open group chat: loads the group and its messages, sends, marks read, and follows live
// updates (new messages and who has read them). Kept apart from the one-to-one hook on purpose.
import { useCallback, useEffect, useState } from "react";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";

const errorText = async (res, fallback) => {
	const body = await res.json().catch(() => ({}));
	return body?.message || fallback;
};

const addOnce = (list, message) => (list.some((m) => m._id === message._id) ? list : [...list, message]);

export default function useGroupChat(groupId) {
	const [state, setState] = useState({ groupId, group: null, messages: [], readBy: [], hasMore: false, error: "", loading: true });
	const [sending, setSending] = useState(false);
	// A different group means a fresh start, without an extra render pass through an effect.
	const view = state.groupId === groupId ? state : { groupId, group: null, messages: [], readBy: [], hasMore: false, error: "", loading: true };

	const markRead = useCallback(() => {
		apiFetch(`/api/groups/${groupId}/read`, { method: "PUT" }).catch(() => {});
	}, [groupId]);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const [groupRes, messagesRes] = await Promise.all([apiFetch(`/api/groups/${groupId}`), apiFetch(`/api/groups/${groupId}/messages`)]);
				if (!groupRes.ok) throw new Error(await errorText(groupRes, "Couldn't open this group."));
				if (!messagesRes.ok) throw new Error(await errorText(messagesRes, "Couldn't load messages."));
				const group = await groupRes.json();
				const page = await messagesRes.json();
				if (cancelled) return;
				setState({ groupId, group, messages: page.messages || [], readBy: page.readBy || [], hasMore: Boolean(page.hasMore), error: "", loading: false });
				markRead();
			} catch (err) {
				if (!cancelled) setState((s) => ({ ...s, groupId, loading: false, error: err.message || "Couldn't open this group." }));
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [groupId, markRead]);

	useEffect(() => {
		const onMessage = (message) => {
			if (String(message?.group) !== String(groupId)) return;
			setState((s) => (s.groupId === groupId ? { ...s, messages: addOnce(s.messages, message) } : s));
			markRead();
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
			setState((s) => (s.groupId === groupId ? { ...s, group: { ...s.group, ...group } } : s));
		};
		socket.on("groupMessage", onMessage);
		socket.on("groupRead", onRead);
		socket.on("groupUpdated", onUpdated);
		return () => {
			socket.off("groupMessage", onMessage);
			socket.off("groupRead", onRead);
			socket.off("groupUpdated", onUpdated);
		};
	}, [groupId, markRead]);

	const send = useCallback(
		async (text) => {
			const content = text.trim();
			if (!content) return false;
			setSending(true);
			try {
				const res = await apiFetch(`/api/groups/${groupId}/messages`, { method: "POST", body: JSON.stringify({ content }) });
				if (!res.ok) throw new Error(await errorText(res, "That didn't send. Please try again."));
				const saved = await res.json();
				setState((s) => (s.groupId === groupId ? { ...s, messages: addOnce(s.messages, saved), error: "" } : s));
				return true;
			} catch (err) {
				setState((s) => ({ ...s, error: err.message || "That didn't send. Please try again." }));
				return false;
			} finally {
				setSending(false);
			}
		},
		[groupId],
	);

	return { ...view, sending, send };
}
