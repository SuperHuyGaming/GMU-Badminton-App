// client/src/components/messages/useGroups.js
// The groups I'm in, for the inbox. Reloads when anything group-related happens live;
// a member has at most a handful of groups, so a reload is cheap and always correct.
import { useCallback, useEffect, useState } from "react";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";

const EVENTS = ["groupMessage", "groupRead", "groupUpdated"];

export default function useGroups(selfId) {
	const [state, setState] = useState({ selfId, groups: [], loaded: false });

	const reload = useCallback(() => {
		if (!selfId) return;
		apiFetch("/api/groups")
			.then((res) => (res.ok ? res.json() : null))
			.then((groups) => {
				if (Array.isArray(groups)) setState({ selfId, groups, loaded: true });
			})
			.catch(() => {});
	}, [selfId]);

	useEffect(() => {
		reload();
		EVENTS.forEach((e) => socket.on(e, reload));
		return () => EVENTS.forEach((e) => socket.off(e, reload));
	}, [reload]);

	return state.selfId === selfId ? { groups: state.groups, loaded: state.loaded, reload } : { groups: [], loaded: false, reload };
}
