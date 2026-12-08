import { useEffect } from "react";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from "react-router-dom";
import Messages from "./Messages";
import BottomNav from "../components/layout/BottomNav";
import EmailVerificationBanner from "../components/EmailVerificationBanner";
import { AuthContext } from "../context/AuthContext";
import apiFetch from "../utils/api";
import chatCache from "../utils/chatCache";

vi.mock("../utils/api", () => ({ default: vi.fn() }));

const { socketHandlers, mockSocket } = vi.hoisted(() => {
	const handlers = {};
	const socket = {
		emit: vi.fn(),
		on: vi.fn((event, cb) => {
			(handlers[event] ||= new Set()).add(cb);
		}),
		off: vi.fn((event, cb) => {
			handlers[event]?.delete(cb);
		}),
	};
	return { socketHandlers: handlers, mockSocket: socket };
});
vi.mock("../utils/socket", () => ({ default: mockSocket }));

const ME = { id: "me-1", _id: "me-1", name: "Alex Player" };
const ALICE = { _id: "alice-2", name: "Alice Chen", profilePic: "" };
const BOB = { _id: "bob-3", name: "Bob Park", profilePic: "" };
const CAROL = { _id: "carol-4", name: "Carol Diaz", profilePic: "" };

const json = (data, ok = true) => ({ ok, json: async () => data });

const emitSocket = (event, payload) => {
	act(() => {
		socketHandlers[event]?.forEach((cb) => cb(payload));
	});
};

const setMobileViewport = (isMobile) => {
	Object.defineProperty(window, "matchMedia", {
		writable: true,
		configurable: true,
		value: vi.fn().mockImplementation((query) => ({
			matches: isMobile && (query.includes("max-width") || query.includes("899.95px") || query.includes("599.95px")),
			media: query,
			onchange: null,
			addListener: vi.fn(),
			removeListener: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			dispatchEvent: vi.fn(),
		})),
	});
};

const deferred = () => {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

let latestLocation = null;
let latestNavigate = null;
function RouterProbe() {
	const loc = useLocation();
	const nav = useNavigate();
	useEffect(() => {
		latestLocation = loc;
		latestNavigate = nav;
	}, [loc, nav]);
	return null;
}

const renderMobileMessages = (initialEntries = ["/messages"]) =>
	render(
		<AuthContext.Provider value={{ user: ME, account: { emailVerified: false } }}>
			<MemoryRouter initialEntries={initialEntries}>
				<RouterProbe />
				<Routes>
					<Route
						path="/messages"
						element={
							<>
								<EmailVerificationBanner autoFetch={false} />
								<Messages />
								<BottomNav />
							</>
						}
					/>
				</Routes>
			</MemoryRouter>
		</AuthContext.Provider>
	);

describe("Messages mobile Messenger experience (below md)", () => {
	let originalVisualViewport;
	let originalScrollTo;

	beforeEach(() => {
		vi.clearAllMocks();
		chatCache.clear();
		localStorage.clear();
		sessionStorage.clear();
		Object.keys(socketHandlers).forEach((k) => delete socketHandlers[k]);
		setMobileViewport(true);
		latestLocation = null;
		latestNavigate = null;
		originalVisualViewport = window.visualViewport;
		originalScrollTo = window.scrollTo;
		window.scrollTo = vi.fn();
		Element.prototype.scrollIntoView = vi.fn();
	});

	afterEach(() => {
		chatCache.clear();
		localStorage.clear();
		sessionStorage.clear();
		document.documentElement.classList.remove("messages-mobile-lock");
		document.body.classList.remove("messages-mobile-lock");
		Object.defineProperty(window, "visualViewport", {
			value: originalVisualViewport,
			configurable: true,
			writable: true,
		});
		window.scrollTo = originalScrollTo;
	});

	it("locks document scroll on /messages below md and restores on unmount", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/messages/recent/")) return json([]);
			if (url.startsWith("/api/friends/")) return json({ friends: [] });
			return json({});
		});

		const { unmount } = renderMobileMessages();
		expect(document.documentElement.classList.contains("messages-mobile-lock")).toBe(true);
		expect(document.body.classList.contains("messages-mobile-lock")).toBe(true);

		unmount();
		expect(document.documentElement.classList.contains("messages-mobile-lock")).toBe(false);
		expect(document.body.classList.contains("messages-mobile-lock")).toBe(false);
	});

	it("shows skeleton instead of empty state before server answers, then renders empty state after answer", async () => {
		const inboxReq = deferred();
		const friendsReq = deferred();

		apiFetch.mockImplementation((url) => {
			if (url.startsWith("/api/messages/recent/")) return inboxReq.promise;
			if (url.startsWith("/api/friends/")) return friendsReq.promise;
			return Promise.resolve(json({}));
		});

		renderMobileMessages();

		expect(screen.getByRole("heading", { name: "Chats", level: 1 })).toBeInTheDocument();
		expect(screen.getByLabelText("Loading conversations")).toBeInTheDocument();
		expect(screen.queryByText(/no chats yet/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/no recent chats/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/no friends yet/i)).not.toBeInTheDocument();

		await act(async () => {
			inboxReq.resolve(json([]));
			friendsReq.resolve(json({ friends: [] }));
		});

		expect(await screen.findByText("No chats yet")).toBeInTheDocument();
		expect(screen.queryByLabelText("Loading conversations")).not.toBeInTheDocument();
	});

	it("renders cached inbox instantly without skeleton and keeps cached content if refresh fails", async () => {
		chatCache.setInbox(ME.id, [
			{
				friend: ALICE,
				lastMessage: {
					_id: "m1",
					sender: ALICE,
					receiver: ME,
					content: "Cached hello",
					timestamp: new Date().toISOString(),
					read: false,
				},
				unreadCount: 1,
			},
		]);

		const inboxReq = deferred();
		apiFetch.mockImplementation((url) => {
			if (url.startsWith("/api/messages/recent/")) return inboxReq.promise;
			if (url.startsWith("/api/friends/")) return Promise.resolve(json({ friends: [] }));
			return Promise.resolve(json({}));
		});

		renderMobileMessages();

		// Immediate render from cache, zero skeleton
		expect(screen.queryByLabelText("Loading conversations")).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Conversation with Alice Chen" })).toBeInTheDocument();
		expect(screen.getByText("Cached hello")).toBeInTheDocument();

		// Refresh fails -> cached content stays visible
		await act(async () => {
			inboxReq.reject(new Error("Network down"));
		});

		expect(screen.getByRole("button", { name: "Conversation with Alice Chen" })).toBeInTheDocument();
		expect(screen.getByText("Cached hello")).toBeInTheDocument();
	});

	it("does not wait for friends to display chats (loads inbox and friends separately)", async () => {
		const friendsReq = deferred();

		apiFetch.mockImplementation((url) => {
			if (url.startsWith("/api/messages/recent/")) {
				return Promise.resolve(
					json([
						{
							friend: ALICE,
							lastMessage: {
								_id: "m1",
								sender: ALICE,
								receiver: ME,
								content: "Ready for doubles?",
								timestamp: new Date().toISOString(),
								read: false,
							},
							unreadCount: 2,
						},
					])
				);
			}
			if (url.startsWith("/api/friends/")) return friendsReq.promise;
			return Promise.resolve(json({}));
		});

		renderMobileMessages();

		// Chats appear immediately while friends request is still pending
		expect(await screen.findByText("Ready for doubles?")).toBeInTheDocument();
		expect(screen.queryByText("Bob Park")).not.toBeInTheDocument();

		// Friends without a chat appear once friends request resolves
		await act(async () => {
			friendsReq.resolve(json({ friends: [ALICE, BOB] }));
		});

		expect(await screen.findByRole("button", { name: "Conversation with Bob Park" })).toBeInTheDocument();
	});

	it("shows BottomNav on inbox and hides it in a conversation; opening a chat pushes one entry and back restores scroll", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/messages/recent/")) {
				return json([
					{
						friend: ALICE,
						lastMessage: {
							_id: "m1",
							sender: ALICE,
							receiver: ME,
							content: "See you at RAC",
							timestamp: new Date().toISOString(),
							read: true,
						},
						unreadCount: 0,
					},
				]);
			}
			if (url.startsWith("/api/friends/")) return json({ friends: [ALICE] });
			if (url.startsWith(`/api/messages/${ME.id}/${ALICE._id}`)) {
				return json({ messages: [], hasMore: false });
			}
			return json({});
		});

		renderMobileMessages();

		const aliceRow = await screen.findByRole("button", { name: "Conversation with Alice Chen" });
		// BottomNav is visible on inbox
		expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();

		// Simulate user having scrolled the inbox to 240px
		const scroller = screen.getByTestId("mobile-inbox-scroller");
		scroller.scrollTop = 240;
		fireEvent.scroll(scroller);

		fireEvent.click(aliceRow);

		// Conversation opens, hides BottomNav, updates URL with ?userId=
		expect(await screen.findByTestId("mobile-conversation")).toBeInTheDocument();
		expect(screen.queryByRole("navigation", { name: "Primary" })).not.toBeInTheDocument();
		expect(latestLocation.search).toBe(`?userId=${ALICE._id}`);
		expect(latestLocation.state).toEqual({ fromInbox: true });

		// Back button pops the single history entry and restores scroll position
		fireEvent.click(screen.getByRole("button", { name: "Back to conversations" }));

		const restoredScroller = await screen.findByTestId("mobile-inbox-scroller");
		expect(restoredScroller.scrollTop).toBe(240);
		expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
		expect(latestLocation.search).toBe("");
	});

	it("deep-linking to a chat and clicking back goes to the inbox", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/messages/recent/")) return json([]);
			if (url.startsWith("/api/friends/")) return json({ friends: [BOB] });
			if (url === `/api/profile/${BOB._id}`) return json(BOB);
			if (url.startsWith(`/api/messages/${ME.id}/${BOB._id}`)) {
				return json({ messages: [], hasMore: false });
			}
			return json({});
		});

		renderMobileMessages([`/messages?userId=${BOB._id}`]);

		expect(await screen.findByRole("button", { name: "View Bob Park's profile details" })).toBeInTheDocument();
		expect(screen.queryByRole("navigation", { name: "Primary" })).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Back to conversations" }));

		expect(await screen.findByTestId("mobile-inbox")).toBeInTheDocument();
		expect(latestLocation.pathname).toBe("/messages");
		expect(latestLocation.search).toBe("");
	});

	it("never shows chat A messages when opening chat B and ignores stale responses", async () => {
		const reqA = deferred();
		const reqB = deferred();

		apiFetch.mockImplementation((url) => {
			if (url.startsWith("/api/messages/recent/")) return Promise.resolve(json([]));
			if (url.startsWith("/api/friends/")) return Promise.resolve(json({ friends: [ALICE, BOB] }));
			if (url === `/api/profile/${ALICE._id}`) return Promise.resolve(json(ALICE));
			if (url === `/api/profile/${BOB._id}`) return Promise.resolve(json(BOB));
			if (url.startsWith(`/api/messages/${ME.id}/${ALICE._id}`)) return reqA.promise;
			if (url.startsWith(`/api/messages/${ME.id}/${BOB._id}`)) return reqB.promise;
			return Promise.resolve(json({}));
		});

		renderMobileMessages([`/messages?userId=${ALICE._id}`]);
		await screen.findByRole("button", { name: "View Alice Chen's profile details" });

		// Switch directly to Bob before Alice's slow fetch finishes
		act(() => {
			latestNavigate(`/messages?userId=${BOB._id}`);
		});
		await screen.findByRole("button", { name: "View Bob Park's profile details" });

		// Bob resolves first
		await act(async () => {
			reqB.resolve(
				json({
					messages: [
						{
							_id: "b-1",
							sender: BOB,
							receiver: ME,
							content: "Message from Bob",
							timestamp: new Date().toISOString(),
							read: true,
						},
					],
					hasMore: false,
				})
			);
		});
		expect(await screen.findByText("Message from Bob")).toBeInTheDocument();

		// Alice's stale response arrives late and must be ignored
		await act(async () => {
			reqA.resolve(
				json({
					messages: [
						{
							_id: "a-1",
							sender: ALICE,
							receiver: ME,
							content: "Stale Alice message",
							timestamp: new Date().toISOString(),
							read: true,
						},
					],
					hasMore: false,
				})
			);
		});

		expect(screen.getByText("Message from Bob")).toBeInTheDocument();
		expect(screen.queryByText("Stale Alice message")).not.toBeInTheDocument();
	});

	it("merges socket messages that arrive while initial thread fetch is in flight", async () => {
		const threadReq = deferred();

		apiFetch.mockImplementation((url) => {
			if (url.startsWith("/api/messages/recent/")) return Promise.resolve(json([]));
			if (url.startsWith("/api/friends/")) return Promise.resolve(json({ friends: [ALICE] }));
			if (url === `/api/profile/${ALICE._id}`) return Promise.resolve(json(ALICE));
			if (url.startsWith("/api/messages/read/")) return Promise.resolve(json({ ok: true }));
			if (url.startsWith(`/api/messages/${ME.id}/${ALICE._id}`)) return threadReq.promise;
			return Promise.resolve(json({}));
		});

		renderMobileMessages([`/messages?userId=${ALICE._id}`]);
		await screen.findByRole("button", { name: "View Alice Chen's profile details" });

		// Live socket message arrives before server response
		emitSocket("privateMessage", {
			_id: "live-99",
			sender: ALICE,
			receiver: ME,
			content: "Live during fetch",
			timestamp: new Date().toISOString(),
			read: false,
		});

		// Server responds with older snapshot missing live-99
		await act(async () => {
			threadReq.resolve(
				json({
					messages: [
						{
							_id: "srv-1",
							sender: ALICE,
							receiver: ME,
							content: "Earlier server message",
							timestamp: new Date(Date.now() - 60000).toISOString(),
							read: true,
						},
					],
					hasMore: false,
				})
			);
		});

		expect(await screen.findByText("Earlier server message")).toBeInTheDocument();
		expect(screen.getByText("Live during fetch")).toBeInTheDocument();
	});

	it("keeps a failed message bubble with 'Not sent. Tap to retry' and succeeds on retry", async () => {
		let attempt = 0;
		apiFetch.mockImplementation(async (url, opts) => {
			if (url.startsWith("/api/messages/recent/")) return json([]);
			if (url.startsWith("/api/friends/")) return json({ friends: [ALICE] });
			if (url === `/api/profile/${ALICE._id}`) return json(ALICE);
			if (url.startsWith(`/api/messages/${ME.id}/${ALICE._id}`)) {
				return json({ messages: [], hasMore: false });
			}
			if (url === "/api/messages" && opts?.method === "POST") {
				attempt += 1;
				if (attempt === 1) {
					return json({ message: "Server error" }, false);
				}
				const body = JSON.parse(opts.body);
				return json({
					_id: "saved-retry-1",
					sender: ME,
					receiver: ALICE,
					content: body.content,
					timestamp: new Date().toISOString(),
					read: false,
				});
			}
			return json({});
		});

		renderMobileMessages([`/messages?userId=${ALICE._id}`]);
		const input = await screen.findByRole("textbox", { name: "Type a message" });

		fireEvent.change(input, { target: { value: "Court 4 open?" } });
		fireEvent.click(screen.getByRole("button", { name: "Send message" }));

		// Bubble stays with "Not sent. Tap to retry"
		const retryBtn = await screen.findByRole("button", { name: "Not sent. Tap to retry" });
		expect(retryBtn).toBeInTheDocument();
		expect(screen.getByText("Court 4 open?")).toBeInTheDocument();

		// Tapping retry succeeds and clears failed label
		fireEvent.click(retryBtn);

		await waitFor(() => {
			expect(screen.queryByRole("button", { name: "Not sent. Tap to retry" })).not.toBeInTheDocument();
		});
		expect(screen.getByText("Court 4 open?")).toBeInTheDocument();
		expect(attempt).toBe(2);
	});

	it("preserves reading position when loading older messages and shows New message pill when scrolled up", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/messages/recent/")) return json([]);
			if (url.startsWith("/api/friends/")) return json({ friends: [ALICE] });
			if (url === `/api/profile/${ALICE._id}`) return json(ALICE);
			if (url.startsWith("/api/messages/read/")) return json({ ok: true });
			if (url.includes("page=1")) {
				return json({
					messages: [
						{
							_id: "m-2",
							sender: ALICE,
							receiver: ME,
							content: "Recent message",
							timestamp: new Date().toISOString(),
							read: true,
						},
					],
					hasMore: true,
				});
			}
			if (url.includes("page=2")) {
				return json({
					messages: [
						{
							_id: "m-1",
							sender: ALICE,
							receiver: ME,
							content: "Older message",
							timestamp: new Date(Date.now() - 3600000).toISOString(),
							read: true,
						},
					],
					hasMore: false,
				});
			}
			return json({});
		});

		renderMobileMessages([`/messages?userId=${ALICE._id}`]);
		await screen.findByText("Recent message");

		const listEl = screen.getByTestId("mobile-message-list");
		let currentScrollHeight = 1000;
		Object.defineProperty(listEl, "scrollHeight", {
			configurable: true,
			get: () => currentScrollHeight,
		});
		Object.defineProperty(listEl, "clientHeight", {
			configurable: true,
			get: () => 400,
		});

		// Scroll up near top (>100px away from bottom)
		listEl.scrollTop = 50;
		fireEvent.scroll(listEl);

		// Load older messages: simulate DOM growing by 300px
		const loadOlderBtn = screen.getByRole("button", { name: "Load older messages" });
		currentScrollHeight = 1300;
		// Anchor captures scrollHeight BEFORE click, so reset to 1000 first, click, then grow before resolve
		currentScrollHeight = 1000;
		const page2Deferred = deferred();
		apiFetch.mockImplementationOnce(() => page2Deferred.promise);

		fireEvent.click(loadOlderBtn);
		currentScrollHeight = 1300;

		await act(async () => {
			page2Deferred.resolve(
				json({
					messages: [
						{
							_id: "m-1",
							sender: ALICE,
							receiver: ME,
							content: "Older message",
							timestamp: new Date(Date.now() - 3600000).toISOString(),
							read: true,
						},
					],
					hasMore: false,
				})
			);
		});

		await screen.findByText("Older message");
		// Previous scrollTop (50) + height delta (300) = 350
		expect(listEl.scrollTop).toBe(350);

		// Still >100px from bottom (1300 - 350 - 400 = 550): incoming message must NOT yank scroll
		fireEvent.scroll(listEl);
		emitSocket("privateMessage", {
			_id: "m-3",
			sender: ALICE,
			receiver: ME,
			content: "Incoming while reading history",
			timestamp: new Date().toISOString(),
			read: false,
		});

		expect(await screen.findByText("Incoming while reading history")).toBeInTheDocument();
		expect(listEl.scrollTop).toBe(350);

		const newMsgPill = await screen.findByRole("button", { name: /jump to new message/i });
		expect(newMsgPill).toBeInTheDocument();

		// Clicking pill jumps to bottom and dismisses pill
		fireEvent.click(newMsgPill);
		expect(listEl.scrollTop).toBe(1300);
		expect(screen.queryByRole("button", { name: /jump to new message/i })).not.toBeInTheDocument();
	});

	it("pins composer with visualViewport height and offsetTop without window.scrollTo fighting", async () => {
		const mockVV = {
			height: 844,
			offsetTop: 0,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		};
		Object.defineProperty(window, "visualViewport", {
			value: mockVV,
			configurable: true,
			writable: true,
		});
		Object.defineProperty(window, "innerHeight", {
			value: 844,
			configurable: true,
			writable: true,
		});

		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/messages/recent/")) return json([]);
			if (url.startsWith("/api/friends/")) return json({ friends: [ALICE] });
			if (url === `/api/profile/${ALICE._id}`) return json(ALICE);
			if (url.startsWith(`/api/messages/${ME.id}/${ALICE._id}`)) {
				return json({ messages: [], hasMore: false });
			}
			return json({});
		});

		renderMobileMessages([`/messages?userId=${ALICE._id}`]);
		const conv = await screen.findByTestId("mobile-conversation");
		expect(mockVV.addEventListener).toHaveBeenCalledWith("resize", expect.any(Function));
		expect(mockVV.addEventListener).toHaveBeenCalledWith("scroll", expect.any(Function));

		// Simulate iOS keyboard opening with offsetTop shift
		mockVV.height = 510;
		mockVV.offsetTop = 44;
		const resizeCb = mockVV.addEventListener.mock.calls.find(([ev]) => ev === "resize")[1];
		act(() => {
			resizeCb();
		});

		expect(conv).toHaveStyle({ height: "510px", top: "44px" });
		expect(window.scrollTo).not.toHaveBeenCalled();
	});

	it("opens message actions (Copy Text and Report) on long press / context menu and handles unavailable users", async () => {
		const unavailableUser = { _id: CAROL._id, name: "Deleted Player", unavailable: true };
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/messages/recent/")) return json([]);
			if (url.startsWith("/api/friends/")) return json({ friends: [] });
			if (url === `/api/profile/${CAROL._id}`) return json(unavailableUser);
			if (url.startsWith(`/api/messages/${ME.id}/${CAROL._id}`)) {
				return json({
					messages: [
						{
							_id: "msg-c1",
							sender: unavailableUser,
							receiver: ME,
							content: "Old message before deletion",
							timestamp: new Date().toISOString(),
							read: true,
						},
					],
					hasMore: false,
				});
			}
			return json({});
		});

		renderMobileMessages([`/messages?userId=${CAROL._id}`]);
		const bubbleText = await screen.findByText("Old message before deletion");
		expect(screen.getByText(/This account is no longer available/i)).toBeInTheDocument();

		// Trigger contextMenu (long-press action) on bubble
		const bubbleBtn = bubbleText.closest('[role="button"]');
		fireEvent.contextMenu(bubbleBtn);

		expect(await screen.findByRole("button", { name: "Copy Text" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Report" })).toBeInTheDocument();
	});

	it("renders unread dot in inbox and focuses search pill when New message is tapped", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/messages/recent/")) {
				return json([
					{
						friend: ALICE,
						lastMessage: {
							_id: "m-unread",
							sender: ALICE,
							receiver: ME,
							content: "Ping!",
							timestamp: new Date().toISOString(),
							read: false,
						},
						unreadCount: 3,
					},
				]);
			}
			if (url.startsWith("/api/friends/")) return json({ friends: [ALICE] });
			return json({});
		});

		renderMobileMessages();
		const row = await screen.findByRole("button", { name: "Conversation with Alice Chen" });
		expect(within(row).getByRole("img", { name: "3 unread messages" })).toBeInTheDocument();

		const newMsgBtn = screen.getByRole("button", { name: "New message" });
		fireEvent.click(newMsgBtn);
		expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search users" }));
	});

	it("commits IME text on mobile Send tap and clears the draft through MobileConversation", async () => {
		apiFetch.mockImplementation(async (url, opts) => {
			if (url.startsWith("/api/messages/recent/")) return json([]);
			if (url.startsWith("/api/friends/")) return json({ friends: [ALICE] });
			if (url === `/api/profile/${ALICE._id}`) return json(ALICE);
			if (url.startsWith(`/api/messages/${ME.id}/${ALICE._id}`)) {
				return json({ messages: [], hasMore: false });
			}
			if (url === "/api/messages" && opts?.method === "POST") {
				const body = JSON.parse(opts.body);
				return json({
					_id: "m-mobile-ime",
					sender: ME,
					receiver: ALICE,
					content: body.content,
					timestamp: new Date().toISOString(),
					read: false,
				});
			}
			return json({});
		});

		renderMobileMessages([`/messages?userId=${ALICE._id}`]);
		const input = await screen.findByRole("textbox", { name: "Type a message" });
		await waitFor(() => {
			expect(input).not.toBeDisabled();
		});

		act(() => {
			input.focus();
		});
		fireEvent.compositionStart(input);
		fireEvent.change(input, { target: { value: "tin nh" } });
		input.addEventListener("blur", () => {
			const proto = input.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
			Object.getOwnPropertyDescriptor(proto, "value").set.call(input, "tin nhắn");
			input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "nhắn" }));
			input.dispatchEvent(new Event("input", { bubbles: true }));
		}, { once: true });

		fireEvent.click(screen.getByRole("button", { name: "Send message" }));

		await waitFor(() => {
			const sent = apiFetch.mock.calls.filter(([url, opts]) => url === "/api/messages" && opts?.method === "POST");
			expect(sent).toHaveLength(1);
			expect(JSON.parse(sent[0][1].body).content).toBe("tin nhắn");
		});
		expect(input.value).toBe("");
	});
});
