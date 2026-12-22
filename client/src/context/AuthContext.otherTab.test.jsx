// Signing out or switching account in one tab must cut the other tabs off from the old account's private events.
import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../utils/api", () => ({ default: vi.fn(async () => ({ ok: true, json: async () => [] })) }));
vi.mock("react-hot-toast", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), dismiss: vi.fn() }) }));
// Stands in for the connection and the server's side of it: a new connection is in nobody's room.
vi.mock("../utils/socket", () => {
	const handlers = {};
	const fire = (event, payload) => [...(handlers[event] || [])].forEach((fn) => fn(payload));
	const socket = {
		connected: true,
		room: null,
		on: (event, fn) => { (handlers[event] ||= new Set()).add(fn); },
		off: (event, fn) => { handlers[event]?.delete(fn); },
		// The server lets someone into a room only with that person's own token.
		emit: (event, payload) => { if (event === "joinUserRoom" && payload.token === `token-${payload.userId}`) socket.room = payload.userId; },
		disconnect: () => { socket.connected = false; socket.room = null; fire("disconnect"); return socket; },
		connect: () => { socket.connected = true; fire("connect"); return socket; },
		deliver: (room, event, payload) => { if (socket.room === room) fire(event, payload); },
	};
	return { default: socket };
});

import socket from "../utils/socket";
import { AuthProvider, useAuth } from "./AuthContext";
import { useNotifications } from "../hooks/useNotifications";

const ANNA = { id: "anna", name: "Anna" };
const BEN = { id: "ben", name: "Ben" };

function Badge() {
	const { user, login } = useAuth();
	const { unreadMessages } = useNotifications();
	return (
		<>
			<p>{`${user?.name || "Signed out"}: ${unreadMessages}`}</p>
			<button onClick={() => login(ANNA, "token-anna", "refresh-anna")}>Sign in</button>
		</>
	);
}

const store = (user) => {
	for (const key of ["user", "accessToken", "refreshToken"]) localStorage.removeItem(key);
	if (!user) return;
	localStorage.setItem("user", JSON.stringify(user));
	localStorage.setItem("accessToken", `token-${user.id}`);
};
// What this tab sees when another one changes the saved account.
const inAnotherTab = (user) => act(async () => {
	store(user);
	window.dispatchEvent(new StorageEvent("storage", { key: "user" }));
});
const messageFor = (user, id) => act(async () => {
	socket.deliver(user.id, "privateMessage", { _id: id, sender: BEN, receiver: { _id: user.id }, content: "hi" });
});

describe("following an account change made in another tab", () => {
	beforeEach(async () => {
		vi.spyOn(console, "error").mockImplementation(() => {}); // jsdom can't open another page
		socket.connected = true;
		socket.room = null;
		store(ANNA);
		render(<AuthProvider><Badge /></AuthProvider>);
		await waitFor(() => expect(socket.room).toBe("anna"));
	});
	afterEach(() => {
		vi.restoreAllMocks();
		localStorage.clear();
	});

	it("leaves the old account's room on sign-out, and gets live messages again after signing back in", async () => {
		await messageFor(ANNA, "m1");
		expect(screen.getByText("Anna: 1")).toBeInTheDocument();

		await inAnotherTab(null);
		expect(screen.getByText("Signed out: 0")).toBeInTheDocument();
		expect(socket.connected).toBe(true); // public pages still get live updates
		expect(socket.room).toBeNull();

		await act(async () => screen.getByRole("button", { name: "Sign in" }).click());
		expect(socket.room).toBe("anna");
		await messageFor(ANNA, "m2");
		expect(screen.getByText("Anna: 1")).toBeInTheDocument();
	});

	it("leaves the old account's room when another tab switches account", async () => {
		await inAnotherTab(BEN);
		expect(socket.room).toBeNull();
	});

	it("keeps the connection when the same person's details change", async () => {
		const drop = vi.spyOn(socket, "disconnect");
		await inAnotherTab({ ...ANNA, name: "Anna B" });
		expect(drop).not.toHaveBeenCalled();
		expect(socket.room).toBe("anna");
	});
});
