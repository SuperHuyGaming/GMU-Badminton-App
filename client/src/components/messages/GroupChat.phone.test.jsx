// A group chat on a phone: the keyboard, the phone's Back, and screens on top of the chat.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));
vi.mock("../../utils/socket", () => {
	const handlers = {};
	return {
		default: {
			on: vi.fn((event, fn) => {
				handlers[event] = fn;
			}),
			off: vi.fn((event) => {
				delete handlers[event];
			}),
			emit: vi.fn(),
			_fire: (event, payload) => handlers[event]?.(payload),
		},
	};
});

import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import GroupChat from "./GroupChat";

const me = { _id: "me", name: "Huy Truong", profilePic: "" };
const anna = { _id: "a", name: "Anna Lee", profilePic: "" };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const photoUrl = "https://res.cloudinary.com/demo/image/upload/v1/court.jpg";
const group = { _id: "g1", name: "Tuesday doubles", admin: "me", members: [{ user: me }, { user: anna }], muted: false };
const messages = [
	{ _id: "m1", group: "g1", sender: anna, kind: "text", content: "Courts at 7?", photoUrl: "", timestamp: "2026-12-10T10:00:00Z" },
	{ _id: "m2", group: "g1", sender: anna, kind: "photo", content: "", photoUrl, timestamp: "2026-12-10T10:01:00Z" },
];

function BrowserBack() {
	const navigate = useNavigate();
	return <button onClick={() => navigate(-1)}>Browser back</button>;
}

const renderChat = () =>
	render(
		<MemoryRouter initialEntries={["/messages", "/chat"]} initialIndex={1}>
			<Routes>
				<Route path="/messages" element={<p>All chats</p>} />
				<Route path="/chat" element={<GroupChat groupId="g1" selfId="me" onBack={vi.fn()} fullScreen />} />
			</Routes>
			<BrowserBack />
		</MemoryRouter>,
	);

const originalViewport = window.visualViewport;
const originalInnerHeight = window.innerHeight;
let viewport;
beforeEach(() => {
	vi.clearAllMocks();
	viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
	Object.defineProperty(window, "visualViewport", { value: viewport, configurable: true, writable: true });
	Object.defineProperty(window, "innerHeight", { value: 844, configurable: true, writable: true });
	apiFetch.mockImplementation(async (url) => {
		if (url === "/api/groups/g1") return ok(group);
		if (url.startsWith("/api/groups/g1/messages")) return ok({ messages, hasMore: false, readBy: [] });
		return ok({});
	});
});
afterEach(() => {
	Object.defineProperty(window, "visualViewport", { value: originalViewport, configurable: true, writable: true });
	Object.defineProperty(window, "innerHeight", { value: originalInnerHeight, configurable: true, writable: true });
});

describe("group chat on a phone", () => {
	it("fits above the keyboard, with the newest message still in view", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		const list = screen.getByRole("log");
		Object.defineProperty(list, "scrollHeight", { value: 2000, configurable: true });
		list.scrollTop = 0;
		viewport.height = 510;
		viewport.offsetTop = 44;
		act(() => void viewport.dispatchEvent(new Event("resize")));
		expect(screen.getByTestId("group-chat")).toHaveStyle({ top: "44px", height: "510px" });
		expect(list.scrollTop).toBe(2000);
	});

	it("leaves no extra Back step after a photo is closed with its button", async () => {
		renderChat();
		fireEvent.click(await screen.findByRole("img", { name: "Shared attachment" }));
		await screen.findByRole("dialog");
		fireEvent.click(screen.getByRole("button", { name: /close/i }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		fireEvent.click(screen.getByText("Browser back"));
		expect(await screen.findByText("All chats")).toBeInTheDocument();
	});

	it("closes a photo with the phone's Back and stays in the chat", async () => {
		renderChat();
		fireEvent.click(await screen.findByRole("img", { name: "Shared attachment" }));
		await screen.findByRole("dialog");
		fireEvent.click(screen.getByText("Browser back"));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(screen.getByText("Courts at 7?")).toBeInTheDocument();
	});

	it("closes group settings when I'm removed, and says so", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		fireEvent.click(screen.getByRole("button", { name: "Tuesday doubles, group settings" }));
		await screen.findByRole("dialog");
		act(() => socket._fire("groupRemoved", { group: "g1" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(screen.getByText("You're no longer in this group.")).toBeInTheDocument();
		fireEvent.click(screen.getByText("Browser back"));
		expect(await screen.findByText("All chats")).toBeInTheDocument();
	});
});
