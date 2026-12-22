// Group chats in the desktop chat dock (#374).
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import FloatingChatDock from "./FloatingChatDock";
import { AuthContext } from "../context/AuthContext";
import apiFetch from "../utils/api";
import { openGroupWindow } from "./chat/chatEvents";

vi.mock("../utils/api", () => ({ default: vi.fn() }));

// Every handler is kept, so the dock and the group window inside it both hear events.
const handlers = {};
vi.mock("../utils/socket", () => ({
	default: {
		emit: vi.fn(),
		on: vi.fn((event, fn) => {
			(handlers[event] ||= new Set()).add(fn);
		}),
		off: vi.fn((event, fn) => {
			handlers[event]?.delete(fn);
		}),
	},
}));
const fire = (event, payload) => act(() => [...(handlers[event] || [])].forEach((fn) => fn(payload)));

const me = { _id: "me", name: "Huy Truong", email: "huy@gmu.edu" };
const anna = { _id: "a", name: "Anna Lee", profilePic: "" };
const ben = { _id: "b", name: "Ben Cho", profilePic: "" };
const group = { _id: "g1", name: "Crew", admin: "me", members: [{ user: me }, { user: anna }, { user: ben }], muted: false };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

const setViewport = (phone) => {
	Object.defineProperty(window, "matchMedia", {
		writable: true,
		configurable: true,
		value: vi.fn().mockImplementation((query) => ({
			matches: phone && (query.includes("max-width") || query.includes("599.95px")),
			media: query,
			addListener: vi.fn(),
			removeListener: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			dispatchEvent: vi.fn(),
		})),
	});
};

const LocationProbe = () => {
	const loc = useLocation();
	return <div data-testid="location">{`${loc.pathname}${loc.search}`}</div>;
};

const renderDock = () =>
	render(
		<AuthContext.Provider value={{ user: me, token: "t" }}>
			<MemoryRouter initialEntries={["/community"]}>
				<Routes>
					<Route path="*" element={<><FloatingChatDock /><LocationProbe /></>} />
				</Routes>
			</MemoryRouter>
		</AuthContext.Provider>,
	);

const openGroup = () => act(() => openGroupWindow({ _id: "g1", name: "Crew" }));
const windowsOpen = () => screen.queryAllByTestId("floating-chat-window");

beforeEach(() => {
	vi.clearAllMocks();
	Object.keys(handlers).forEach((k) => delete handlers[k]);
	Element.prototype.scrollIntoView = vi.fn();
	setViewport(false);
	apiFetch.mockImplementation(async (url) => {
		if (url === "/api/groups/g1") return ok(group);
		if (url.startsWith("/api/groups/g1/messages"))
			return ok({ messages: [{ _id: "m1", group: "g1", sender: anna, kind: "text", content: "Courts at 7?", photoUrl: "", timestamp: "2026-12-10T10:00:00Z" }], hasMore: false, readBy: [] });
		if (url === "/api/groups/g1/read") return ok({});
		if (url.includes("/api/messages/recent/")) return ok([]);
		return ok({});
	});
});

describe("group chats in the chat dock", () => {
	it("opens a group in a small window with sender names and live messages", async () => {
		renderDock();
		openGroup();
		const win = await screen.findByTestId("floating-chat-window");
		expect(await within(win).findByText("Courts at 7?")).toBeInTheDocument();
		expect(within(win).getByText("Anna")).toBeInTheDocument();
		fire("groupMessage", { _id: "m2", group: "g1", sender: ben, kind: "text", content: "I'm in", timestamp: "2026-12-10T10:01:00Z" });
		expect(await within(win).findByText("I'm in")).toBeInTheDocument();
		expect(apiFetch).not.toHaveBeenCalledWith(expect.stringContaining("/api/messages/me/"), expect.anything());
	});

	it("minimizes to a bubble that counts new messages, and reopens from it", async () => {
		renderDock();
		openGroup();
		const win = await screen.findByTestId("floating-chat-window");
		fireEvent.click(within(win).getByRole("button", { name: "Minimize chat" }));
		await waitFor(() => expect(windowsOpen()).toHaveLength(0));
		const bubble = screen.getByTestId("floating-chat-bubble-group:g1");
		fire("groupMessage", { _id: "m3", group: "g1", sender: ben, kind: "text", content: "Where are you?", timestamp: "2026-12-10T10:02:00Z" });
		await waitFor(() => expect(within(bubble).getByText("1")).toBeInTheDocument());
		fireEvent.click(bubble);
		expect(await screen.findByTestId("floating-chat-window")).toBeInTheDocument();
	});

	it("clears a minimized group's count when I read it on another device", async () => {
		renderDock();
		openGroup();
		const win = await screen.findByTestId("floating-chat-window");
		fireEvent.click(within(win).getByRole("button", { name: "Minimize chat" }));
		await waitFor(() => expect(windowsOpen()).toHaveLength(0));
		const bubble = screen.getByTestId("floating-chat-bubble-group:g1");
		fire("groupMessage", { _id: "m3", group: "g1", sender: ben, kind: "text", content: "Where are you?", timestamp: "2026-12-10T10:02:00Z" });
		await waitFor(() => expect(within(bubble).getByText("1")).toBeInTheDocument());
		fire("groupRead", { group: "g1", user: "a", lastReadAt: "2026-12-10T10:03:00Z" });
		expect(within(bubble).getByText("1")).not.toHaveClass("MuiBadge-invisible");
		fire("groupRead", { group: "g1", user: "me", lastReadAt: "2026-12-10T10:03:00Z" });
		await waitFor(() => expect(within(bubble).getByText("1")).toHaveClass("MuiBadge-invisible"));
	});

	it("keeps an open window and says so when I'm removed from the group", async () => {
		renderDock();
		openGroup();
		const win = await screen.findByTestId("floating-chat-window");
		fire("groupRemoved", { group: "g1" });
		expect(await within(win).findByText(/no longer in this group/)).toBeInTheDocument();
		expect(windowsOpen()).toHaveLength(1);
	});

	it("drops a minimized group when I'm removed from it", async () => {
		renderDock();
		openGroup();
		const win = await screen.findByTestId("floating-chat-window");
		fireEvent.click(within(win).getByRole("button", { name: "Minimize chat" }));
		expect(screen.getByTestId("floating-chat-bubble-group:g1")).toBeInTheDocument();
		fire("groupRemoved", { group: "g1" });
		await waitFor(() => expect(screen.queryByTestId("floating-chat-bubble-group:g1")).not.toBeInTheDocument());
	});

	it("closes with the x", async () => {
		renderDock();
		openGroup();
		const win = await screen.findByTestId("floating-chat-window");
		fireEvent.click(within(win).getByRole("button", { name: "Close chat" }));
		await waitFor(() => expect(windowsOpen()).toHaveLength(0));
		expect(screen.queryByTestId("floating-chat-bubble-group:g1")).not.toBeInTheDocument();
	});

	it("on a phone, opens the group full screen on the Messages page instead", async () => {
		setViewport(true);
		renderDock();
		openGroup();
		await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/messages?group=g1"));
	});
});
