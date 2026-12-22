// Group chats on the Messages page (#369): groups sit in the inbox with one-to-one chats,
// ?group=<id> opens one, and "New group" starts one.
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Messages from "./Messages";
import BottomNav from "../components/layout/BottomNav";
import { AuthContext } from "../context/AuthContext";
import apiFetch from "../utils/api";
import chatCache from "../utils/chatCache";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
vi.mock("../utils/socket", () => ({ default: { emit: vi.fn(), on: vi.fn(), off: vi.fn() } }));

const ME = { id: "me", _id: "me", name: "Huy Truong" };
const anna = { _id: "a", name: "Anna Lee", profilePic: "" };
const ben = { _id: "b", name: "Ben Cho", profilePic: "" };
const json = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

const crew = {
	_id: "g1",
	name: "Tuesday doubles",
	admin: "me",
	lastActivityAt: "2026-12-10T10:00:00Z",
	members: [{ user: { _id: "me", name: "Huy Truong" } }, { user: anna }, { user: ben }],
	lastMessage: { _id: "m1", kind: "text", content: "Courts at 7?", timestamp: "2026-12-10T10:00:00Z", sender: anna },
	unread: 1,
	muted: false,
};

function Where() {
	const loc = useLocation();
	return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

const renderAt = (url) =>
	render(
		<AuthContext.Provider value={{ user: ME }}>
			<MemoryRouter initialEntries={[url]}>
				<Routes>
					<Route path="/messages" element={<><Messages /><Where /></>} />
				</Routes>
			</MemoryRouter>
		</AuthContext.Provider>,
	);

beforeEach(() => {
	vi.clearAllMocks();
	chatCache.clear();
	localStorage.clear();
	Element.prototype.scrollIntoView = vi.fn();
	apiFetch.mockImplementation(async (url, opts = {}) => {
		if (url.startsWith("/api/friends/")) return json({ friends: [anna, ben] });
		if (url.startsWith("/api/messages/recent/")) return json([]);
		if (url === "/api/groups" && opts.method === "POST") return json({ ...crew, _id: "g2", name: "New crew" }, true, 201);
		if (url === "/api/groups") return json([crew]);
		if (url === "/api/groups/g1") return json(crew);
		if (url.startsWith("/api/groups/g1/messages")) return json({ messages: [crew.lastMessage], hasMore: false, readBy: [] });
		if (url === "/api/groups/g1/read") return json({});
		return json({});
	});
});

describe("group chats on the Messages page", () => {
	it("lists groups in the inbox and opens one", async () => {
		renderAt("/messages");
		const row = await screen.findByRole("button", { name: /Group chat Tuesday doubles, 1 unread/ });
		expect(screen.getByText("Anna: Courts at 7?")).toBeInTheDocument();
		fireEvent.click(row);
		await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/messages?group=g1"));
		expect(await screen.findByRole("heading", { name: "Tuesday doubles" })).toBeInTheDocument();
	});

	it("opens a group straight from a link, as a notification does", async () => {
		renderAt("/messages?group=g1");
		expect(await screen.findByRole("heading", { name: "Tuesday doubles" })).toBeInTheDocument();
		expect(await screen.findByText("3 people")).toBeInTheDocument();
	});

	it("counts unread groups in the Unread filter", async () => {
		renderAt("/messages");
		expect(await screen.findByRole("button", { name: "Show unread messages (1)" })).toBeInTheDocument();
	});

	it("doesn't say there are no chats while groups are still loading", async () => {
		const normal = apiFetch.getMockImplementation();
		let answer;
		apiFetch.mockImplementation((url, opts) => (url === "/api/groups" ? new Promise((resolve) => (answer = () => resolve(json([])))) : normal(url, opts)));
		renderAt("/messages");
		await screen.findByText("Anna Lee");
		expect(screen.queryByText("No recent chats")).not.toBeInTheDocument();
		await act(async () => answer());
		expect(screen.getByText("No recent chats")).toBeInTheDocument();
	});

	it("hides the phone's bottom bar while a group is open, as in one-to-one chats", async () => {
		const at = (url) =>
			render(
				<AuthContext.Provider value={{ user: ME }}>
					<MemoryRouter initialEntries={[url]}><BottomNav /></MemoryRouter>
				</AuthContext.Provider>,
			);
		const inbox = at("/messages");
		expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
		inbox.unmount();
		at("/messages?group=g1");
		expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
	});

	it("starts a new group with friends and opens it", async () => {
		renderAt("/messages");
		fireEvent.click((await screen.findAllByRole("button", { name: /New group/ }))[0]);
		fireEvent.click(await screen.findByRole("checkbox", { name: "Anna Lee" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Ben Cho" }));
		fireEvent.click(screen.getByRole("button", { name: "Create group" }));
		await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/messages?group=g2"));
	});

	it("says friends couldn't load (not 'add friends first') and Try again loads them", async () => {
		const normal = apiFetch.getMockImplementation();
		let down = true;
		vi.spyOn(console, "error").mockImplementation(() => {});
		apiFetch.mockImplementation(async (url, opts) => (down && url.startsWith("/api/friends/") ? json({}, false, 500) : normal(url, opts)));
		renderAt("/messages");
		fireEvent.click((await screen.findAllByRole("button", { name: /New group/ }))[0]);
		const retry = await screen.findByRole("button", { name: "Try again" });
		expect(screen.queryByText(/needs at least two friends/)).not.toBeInTheDocument();
		down = false;
		fireEvent.click(retry);
		expect(await screen.findByRole("checkbox", { name: "Anna Lee" })).toBeInTheDocument();
	});
});
