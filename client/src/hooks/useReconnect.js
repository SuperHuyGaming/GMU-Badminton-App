// client/src/hooks/useReconnect.js
// Runs `onReconnect` when the live connection comes back after a drop (a locked phone, lost wifi).
// Live events sent meanwhile are gone for good, so screens that follow them must load again.
import { useEffect, useRef } from "react";
import socket from "../utils/socket";

export default function useReconnect(onReconnect) {
	const latest = useRef(onReconnect);
	useEffect(() => {
		latest.current = onReconnect;
	}, [onReconnect]);

	useEffect(() => {
		// Opened while already offline counts as a drop too.
		let missed = socket.connected === false;
		const onDrop = () => {
			missed = true;
		};
		const onConnect = () => {
			if (!missed) return;
			missed = false;
			latest.current();
		};
		socket.on("disconnect", onDrop);
		socket.on("connect", onConnect);
		return () => {
			socket.off("disconnect", onDrop);
			socket.off("connect", onConnect);
		};
	}, []);
}
