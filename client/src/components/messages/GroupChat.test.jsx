import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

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
import chatCache from "../../utils/chatCache";
import GroupChat from "./GroupChat";

// Every time a message bubble is drawn, its message id is noted here.
const { bubbleRenders } = vi.hoisted(() => ({ bubbleRenders: [] }));
vi.mock("./MessageBubble", async (original) => {
	const { memo } = await import("react");
	const { default: Bubble } = await original();
	return {
		default: memo(function Noted(props) {
			bubbleRenders.push(props.message._id);
			return <Bubble {...props} />;
		}),
	};
});

const ME = "me";
const person = (id, name) => ({ _id: id, name, profilePic: "" });
const me = person(ME, "Huy Truong");
const anna = person("a", "Anna Lee");
const ben = person("b", "Ben Cho");
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const msg = (id, sender, content, at, kind = "text") => ({ _id: id, group: "g1", sender, kind, content, photoUrl: "", timestamp: at });

let server;
beforeEach(() => {
	vi.clearAllMocks();
	chatCache.clear();
	server = {
		group: { _id: "g1", name: "Tuesday doubles", admin: ME, members: [{ user: me }, { user: anna }, { user: ben }], muted: false },
		messages: [msg("m1", anna, "Courts at 7?", "2026-12-10T10:00:00Z")],
		readBy: [
			{ user: ME, lastReadAt: "2026-12-10T09:00:00Z" },
			{ user: "a", lastReadAt: "2026-12-10T10:00:00Z" },
			{ user: "b", lastReadAt: "2026-12-10T09:00:00Z" },
		],
	};
	apiFetch.mockImplementation(async (url, opts = {}) => {
		if (url === "/api/groups/g1") return ok(server.group);
		if (url.startsWith("/api/groups/g1/messages") && opts.method === "POST") {
			const body = JSON.parse(opts.body);
			if (body.photoUrl) return { ok: true, status: 201, json: async () => ({ ...msg("m9", me, "", "2026-12-10T11:00:00Z", "photo"), photoUrl: body.photoUrl }) };
			return { ok: true, status: 201, json: async () => msg("m9", me, body.content, "2026-12-10T11:00:00Z") };
		}
		if (url.startsWith("/api/groups/g1/messages")) return ok({ messages: server.messages, hasMore: Boolean(server.hasMore), readBy: server.readBy });
		if (url === "/api/groups/g1/read") return ok({ lastReadAt: "2026-12-10T10:30:00Z" });
		return { ok: false, status: 404, json: async () => ({}) };
	});
});

const renderChat = (props = {}) =>
	render(
		<MemoryRouter>
			<GroupChat groupId="g1" selfId={ME} onBack={vi.fn()} {...props} />
		</MemoryRouter>,
	);

describe("group chat screen", () => {
	it("doesn't redraw every message while I type", async () => {
		server.messages = [
			msg("m1", anna, "Courts at 7?", "2026-12-10T10:00:00Z"),
			{ ...msg("m2", ben, "", "2026-12-10T10:01:00Z", "photo"), photoUrl: "https://res.cloudinary.com/demo/image/upload/v1/court.jpg" },
			msg("m3", null, "From someone who left", "2026-12-10T10:02:00Z"),
		];
		renderChat();
		await screen.findByText("Courts at 7?");
		bubbleRenders.length = 0;
		fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "On my way" } });
		expect(bubbleRenders).toEqual([]);
	});

	it("shows the group's name, who's in it and the conversation with sender names", async () => {
		renderChat();
		expect(await screen.findByRole("heading", { name: "Tuesday doubles" })).toBeInTheDocument();
		expect(screen.getByText("3 people")).toBeInTheDocument();
		expect(await screen.findByText("Courts at 7?")).toBeInTheDocument();
		expect(screen.getByText("Anna")).toBeInTheDocument();
	});

	it("marks the group read when opened", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/read", { method: "PUT" }));
	});

	it("sends a message and shows it", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "I'm in" } });
		fireEvent.click(screen.getByRole("button", { name: "Send message" }));
		expect(await screen.findByText("I'm in")).toBeInTheDocument();
		const post = apiFetch.mock.calls.find(([u, o]) => u === "/api/groups/g1/messages" && o?.method === "POST");
		expect(JSON.parse(post[1].body)).toEqual({ content: "I'm in", clientMessageId: expect.any(String) });
	});

	it("shows new messages live, once each", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		const live = msg("m2", ben, "Same", "2026-12-10T10:05:00Z");
		act(() => {
			socket._fire("groupMessage", live);
			socket._fire("groupMessage", live);
			socket._fire("groupMessage", { ...live, _id: "x", group: "other", content: "Not this group" });
		});
		expect(await screen.findAllByText("Same")).toHaveLength(1);
		expect(screen.queryByText("Not this group")).not.toBeInTheDocument();
	});

	it("says who has seen the latest message, and updates live", async () => {
		server.messages = [msg("m1", me, "Courts at 7?", "2026-12-10T10:00:00Z")];
		renderChat();
		expect(await screen.findByText("Seen by Anna")).toBeInTheDocument();
		act(() => socket._fire("groupRead", { group: "g1", user: "b", lastReadAt: "2026-12-10T10:10:00Z" }));
		expect(await screen.findByText("Seen by Anna and Ben")).toBeInTheDocument();
	});

	it("doesn't say someone has seen a message from before they joined", async () => {
		server.messages = [msg("m1", me, "Courts at 7?", "2026-12-10T10:00:00Z")];
		server.group.members = [{ user: me }, { user: anna, joinedAt: "2026-12-10T08:00:00Z" }, { user: ben, joinedAt: "2026-12-10T12:00:00Z" }];
		server.readBy = ["a", "b"].map((user) => ({ user, lastReadAt: "2026-12-10T12:00:00Z" }));
		renderChat();
		expect(await screen.findByText("Seen by Anna")).toBeInTheDocument();
	});

	it("never loads a picture from an address typed as text: it stays a link", async () => {
		server.messages = [msg("m1", anna, "https://tracker.example/pixel.png", "2026-12-10T10:00:00Z")];
		renderChat();
		expect(await screen.findByRole("link", { name: "https://tracker.example/pixel.png" })).toBeInTheDocument();
		expect(screen.queryByRole("img", { name: "Shared attachment" })).toBeNull();
	});

	it("shows small notes for group changes", async () => {
		server.messages = [msg("s1", null, "Huy created the group", "2026-12-10T08:00:00Z", "system")];
		renderChat();
		expect(await screen.findByText("Huy created the group")).toBeInTheDocument();
	});

	it("says so when the group can't be opened", async () => {
		// The real apiFetch throws on a failed request, with the status on the error.
		apiFetch.mockRejectedValue(Object.assign(new Error("You're not in this group."), { status: 403 }));
		renderChat();
		expect(await screen.findByText("You're not in this group.")).toBeInTheDocument();
		// Trying again can't help, and there's nothing to type into.
		expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("lets you send again after a message fails", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		const base = apiFetch.getMockImplementation();
		let fail = true;
		apiFetch.mockImplementation(async (url, opts = {}) =>
			url === "/api/groups/g1/messages" && opts.method === "POST" && fail ? { ok: false, status: 0, json: async () => ({}) } : base(url, opts),
		);
		const box = screen.getByRole("textbox", { name: "Type a message" });
		fireEvent.change(box, { target: { value: "I'm in" } });
		fireEvent.click(screen.getByRole("button", { name: "Send message" }));
		const retry = await screen.findByRole("button", { name: "Not sent. Tap to retry" });
		// What I typed meanwhile stays, and so does the message that failed.
		fireEvent.change(box, { target: { value: "Bring shuttles" } });
		expect(screen.getByText("I'm in")).toBeInTheDocument();
		fail = false;
		fireEvent.click(retry);
		await waitFor(() => expect(screen.queryByRole("button", { name: "Not sent. Tap to retry" })).toBeNull());
		expect(screen.getAllByText("I'm in")).toHaveLength(1);
		expect(box).toHaveValue("Bring shuttles");
	});

	it("shows my message at once, and says why when the server refuses it", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		const base = apiFetch.getMockImplementation();
		let refuse;
		apiFetch.mockImplementation((url, opts = {}) =>
			url === "/api/groups/g1/messages" && opts.method === "POST" ? new Promise((_, reject) => (refuse = reject)) : base(url, opts),
		);
		const box = screen.getByRole("textbox", { name: "Type a message" });
		fireEvent.change(box, { target: { value: "I'm in" } });
		fireEvent.click(screen.getByRole("button", { name: "Send message" }));
		expect(await screen.findByText("I'm in")).toBeInTheDocument();
		expect(screen.getByText("Sending...")).toBeInTheDocument();
		await act(async () => refuse(Object.assign(new Error("Too many messages sent, please slow down."), { status: 429 })));
		expect(await screen.findByText("Too many messages sent, please slow down.")).toBeInTheDocument();
		expect(screen.getByText("I'm in")).toBeInTheDocument();
	});

	it("shows my message once when it arrives live before the reply", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		const base = apiFetch.getMockImplementation();
		apiFetch.mockImplementation((url, opts = {}) => (url === "/api/groups/g1/messages" && opts.method === "POST" ? new Promise(() => {}) : base(url, opts)));
		fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "I <3 this" } });
		fireEvent.click(screen.getByRole("button", { name: "Send message" }));
		await screen.findByText("I <3 this");
		act(() => socket._fire("groupMessage", msg("m9", me, "I &lt;3 this", "2026-12-10T11:00:00Z")));
		expect(screen.getAllByText("I <3 this")).toHaveLength(1);
		expect(screen.queryByText("Sending...")).toBeNull();
	});

	it("keeps messages in the order they were sent, whichever arrives first", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		act(() => socket._fire("groupMessage", msg("m3", ben, "Second", "2026-12-10T10:05:01Z")));
		act(() => socket._fire("groupMessage", msg("m2", anna, "First", "2026-12-10T10:05:00Z")));
		expect(screen.getByText("First").compareDocumentPosition(screen.getByText("Second")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it("loads earlier messages on request", async () => {
		const base = apiFetch.getMockImplementation();
		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === "/api/groups/g1/messages") return ok({ messages: server.messages, hasMore: true, readBy: server.readBy });
			if (url === "/api/groups/g1/messages?before=m1") return ok({ messages: [msg("m0", ben, "Earlier one", "2026-12-09T10:00:00Z")], hasMore: false, readBy: [] });
			return base(url, opts);
		});
		renderChat();
		fireEvent.click(await screen.findByRole("button", { name: "Load earlier messages" }));
		expect(await screen.findByText("Earlier one")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Load earlier messages" })).not.toBeInTheDocument();
	});

	it("keeps a message that arrives live while the chat is still loading", async () => {
		let finish;
		const base = apiFetch.getMockImplementation();
		apiFetch.mockImplementation((url, opts = {}) => {
			if (url === "/api/groups/g1/messages") return new Promise((r) => (finish = () => r(ok({ messages: server.messages, hasMore: false, readBy: server.readBy }))));
			return base(url, opts);
		});
		renderChat();
		await waitFor(() => expect(finish).toBeDefined());
		act(() => socket._fire("groupMessage", msg("m5", ben, "Just in", "2026-12-10T10:30:00Z")));
		await act(async () => finish());
		expect(await screen.findByText("Courts at 7?")).toBeInTheDocument();
		expect(screen.getByText("Just in")).toBeInTheDocument();
	});

	it("drops a message live when an admin censors it", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		act(() => socket._fire("groupMessageRemoved", { group: "g1", _id: "m1" }));
		await waitFor(() => expect(screen.queryByText("Courts at 7?")).not.toBeInTheDocument());
	});

	it("closes up when I'm removed from the group", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		act(() => socket._fire("groupRemoved", { group: "g1" }));
		expect(await screen.findByText("You're no longer in this group.")).toBeInTheDocument();
		expect(screen.queryByText("Courts at 7?")).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("stays closed when earlier messages or a new one land after I was removed", async () => {
		server.hasMore = true;
		renderChat();
		const base = apiFetch.getMockImplementation();
		let answer;
		apiFetch.mockImplementation((url, opts) => (url === "/api/groups/g1/messages?before=m1" ? new Promise((r) => (answer = r)) : base(url, opts)));
		fireEvent.click(await screen.findByRole("button", { name: "Load earlier messages" }));
		act(() => socket._fire("groupRemoved", { group: "g1" }));
		await act(async () => answer(ok({ messages: [msg("m0", ben, "Earlier one", "2026-12-09T10:00:00Z")], hasMore: true, readBy: [] })));
		act(() => socket._fire("groupMessage", msg("m2", ben, "Later one", "2026-12-10T12:00:00Z")));
		expect(screen.getByText("You're no longer in this group.")).toBeInTheDocument();
		expect(screen.queryByText("Earlier one")).toBeNull();
		expect(screen.queryByText("Later one")).toBeNull();
	});

	it("closes when sending shows I'm no longer in the group", async () => {
		renderChat();
		await screen.findByText("Courts at 7?");
		apiFetch.mockRejectedValue(Object.assign(new Error("You're not in this group."), { status: 403 }));
		fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "Hello?" } });
		fireEvent.click(screen.getByRole("button", { name: "Send message" }));
		expect(await screen.findByText("You're not in this group.")).toBeInTheDocument();
		expect(screen.queryByText("Courts at 7?")).toBeNull();
		expect(screen.queryByText("Hello?")).toBeNull();
		expect(screen.queryByRole("textbox", { name: "Type a message" })).toBeNull();
	});

	it("stays closed if the first load lands after I was removed, and opens again when I'm added back", async () => {
		let answerGroup;
		const normal = apiFetch.getMockImplementation();
		apiFetch.mockImplementation(async (url, opts) => (url === "/api/groups/g1" && !answerGroup ? new Promise((r) => (answerGroup = r)) : normal(url, opts)));
		renderChat();
		await waitFor(() => expect(answerGroup).toBeDefined());
		act(() => socket._fire("groupRemoved", { group: "g1" }));
		await act(async () => answerGroup(ok(server.group)));
		expect(await screen.findByText("You're no longer in this group.")).toBeInTheDocument();
		expect(screen.queryByText("Courts at 7?")).not.toBeInTheDocument();

		act(() => socket._fire("groupUpdated", { ...server.group, members: [{ user: me }, { user: anna }] }));
		expect(await screen.findByText("Courts at 7?")).toBeInTheDocument();
		expect(screen.queryByText("You're no longer in this group.")).not.toBeInTheDocument();
	});

	describe("after the connection drops (a locked phone, lost wifi)", () => {
		const comeBack = () =>
			act(() => {
				socket._fire("disconnect");
				socket._fire("connect");
			});

		it("shows the messages I missed", async () => {
			renderChat();
			await screen.findByText("Courts at 7?");
			server.messages = [...server.messages, msg("m2", ben, "Make it 8", "2026-12-10T10:05:00Z")];
			comeBack();
			expect(await screen.findByText("Make it 8")).toBeInTheDocument();
			expect(screen.getAllByText("Courts at 7?")).toHaveLength(1);
		});

		it("leaves no silent gap when I missed more than one page", async () => {
			renderChat();
			await screen.findByText("Courts at 7?");
			const normal = apiFetch.getMockImplementation();
			const pages = {
				"/api/groups/g1/messages?limit=100": { messages: [msg("m50", ben, "Much later", "2026-12-10T20:00:00Z")], hasMore: true, readBy: [] },
				"/api/groups/g1/messages?limit=100&before=m50": { messages: [msg("m1", anna, "Courts at 7?", "2026-12-10T10:00:00Z"), msg("m2", ben, "In between", "2026-12-10T15:00:00Z")], hasMore: false, readBy: [] },
			};
			apiFetch.mockImplementation(async (url, opts) => (pages[url] ? ok(pages[url]) : normal(url, opts)));
			comeBack();
			expect(await screen.findByText("Much later")).toBeInTheDocument();
			expect(screen.getByText("In between")).toBeInTheDocument();
			expect(screen.getAllByText("Courts at 7?")).toHaveLength(1);
		});

		it("keeps the earlier messages I had loaded, and drops one an admin removed meanwhile", async () => {
			const early = [msg("e1", anna, "Early bird", "2026-12-10T07:00:00Z"), msg("e2", ben, "Something nasty", "2026-12-10T08:00:00Z")];
			server.hasMore = true;
			const normal = apiFetch.getMockImplementation();
			let censored = false;
			apiFetch.mockImplementation(async (url, opts) => {
				if (url === "/api/groups/g1/messages?before=m1") return ok({ messages: early, hasMore: false, readBy: [] });
				if (censored && url === "/api/groups/g1/messages?limit=100") return ok({ messages: [early[0], ...server.messages], hasMore: false, readBy: [] });
				return normal(url, opts);
			});
			renderChat();
			fireEvent.click(await screen.findByRole("button", { name: "Load earlier messages" }));
			expect(await screen.findByText("Something nasty")).toBeInTheDocument();
			censored = true;
			comeBack();
			await waitFor(() => expect(screen.queryByText("Something nasty")).toBeNull());
			expect(screen.getByText("Early bird")).toBeInTheDocument();
			expect(screen.getByText("Courts at 7?")).toBeInTheDocument();
		});

		it("closes the chat when the refusal comes back as a plain answer", async () => {
			renderChat();
			await screen.findByText("Courts at 7?");
			apiFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: "You're not in this group." }) });
			comeBack();
			expect(await screen.findByText("You're not in this group.")).toBeInTheDocument();
			expect(screen.queryByText("Courts at 7?")).toBeNull();
		});

		it("keeps earlier messages that load while it catches up", async () => {
			server.hasMore = true;
			const normal = apiFetch.getMockImplementation();
			let catchUp;
			apiFetch.mockImplementation((url, opts) => {
				if (url === "/api/groups/g1/messages?before=m1") return Promise.resolve(ok({ messages: [msg("e1", anna, "Early bird", "2026-12-10T07:00:00Z")], hasMore: false, readBy: [] }));
				if (url === "/api/groups/g1/messages?limit=100") return new Promise((r) => (catchUp = () => r(ok({ messages: server.messages, hasMore: true, readBy: [] }))));
				return normal(url, opts);
			});
			renderChat();
			const earlier = await screen.findByRole("button", { name: "Load earlier messages" });
			comeBack();
			fireEvent.click(earlier);
			await screen.findByText("Early bird");
			await act(async () => catchUp());
			expect(screen.getByText("Early bird")).toBeInTheDocument();
		});

		it("closes the chat if I was removed meanwhile", async () => {
			renderChat();
			await screen.findByText("Courts at 7?");
			apiFetch.mockRejectedValue(Object.assign(new Error("You're not in this group."), { status: 403 }));
			comeBack();
			expect(await screen.findByText("You're not in this group.")).toBeInTheDocument();
			expect(screen.queryByText("Courts at 7?")).toBeNull();
			expect(screen.queryByRole("textbox", { name: "Type a message" })).toBeNull();
		});
	});

	it("tells the server I've read a burst of messages once every few seconds, and never misses the last", async () => {
		const reads = () => apiFetch.mock.calls.filter(([url]) => url === "/api/groups/g1/read").length;
		const { unmount } = renderChat();
		await screen.findByText("Courts at 7?");
		await waitFor(() => expect(reads()).toBe(1));
		vi.useFakeTimers();
		try {
			const arrive = (n, extra) => act(() => socket._fire("groupMessage", { ...msg(`b${n}`, anna, `Burst ${n}`, `2026-12-10T10:05:0${n}Z`), ...extra }));
			for (let n = 1; n <= 5; n += 1) arrive(n);
			expect(reads()).toBe(1);
			act(() => vi.advanceTimersByTime(3000));
			expect(reads()).toBe(2);
			act(() => vi.advanceTimersByTime(10000));
			arrive(6, { sender: null, actor: ME, kind: "system" }); // my own change is never new to me
			act(() => vi.advanceTimersByTime(3000));
			expect(reads()).toBe(2);
			arrive(7);
			expect(reads()).toBe(3);
			arrive(8);
			const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
			act(() => void document.dispatchEvent(new Event("visibilitychange"))); // locking the phone doesn't lose it
			visibility.mockRestore();
			expect(reads()).toBe(4);
			act(() => void document.dispatchEvent(new Event("visibilitychange")));
			arrive(9);
			unmount(); // nor does leaving the chat
			expect(reads()).toBe(5);
		} finally {
			vi.useRealTimers();
		}
	});

	it("tells the server while the group is on screen, so my phone doesn't buzz for it", async () => {
		const { unmount } = renderChat();
		await screen.findByText("Courts at 7?");
		expect(socket.emit).toHaveBeenLastCalledWith("groupOpened", "g1");
		const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		act(() => void document.dispatchEvent(new Event("visibilitychange")));
		expect(socket.emit).toHaveBeenLastCalledWith("groupClosed", "g1");
		visibility.mockReturnValue("visible");
		act(() => void document.dispatchEvent(new Event("visibilitychange")));
		expect(socket.emit).toHaveBeenLastCalledWith("groupOpened", "g1");
		visibility.mockRestore();
		unmount();
		expect(socket.emit).toHaveBeenLastCalledWith("groupClosed", "g1");
	});

	it("doesn't say I've seen messages while the page is in the background, and does once I'm back", async () => {
		const reads = () => apiFetch.mock.calls.filter(([url]) => url === "/api/groups/g1/read").length;
		renderChat();
		await screen.findByText("Courts at 7?");
		await waitFor(() => expect(reads()).toBe(1));
		const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		const show = () => act(() => void document.dispatchEvent(new Event("visibilitychange")));
		try {
			show();
			act(() => socket._fire("groupMessage", msg("m2", anna, "Anyone there?", "2026-12-10T10:05:00Z")));
			expect(await screen.findByText("Anyone there?")).toBeInTheDocument();
			expect(reads()).toBe(1);

			visibility.mockReturnValue("visible");
			show();
			expect(reads()).toBe(2);
			show(); // nothing new since
			expect(reads()).toBe(2);
		} finally {
			visibility.mockRestore();
		}
	});

	describe("photos", () => {
		const PHOTO = "https://res.cloudinary.com/demo/image/upload/v1/court.jpg";
		const pick = (container, file) => fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });
		const image = (name = "court.jpg", type = "image/jpeg", size = 1000) => {
			const f = new File(["x"], name, { type });
			Object.defineProperty(f, "size", { value: size });
			return f;
		};

		it("uploads a photo and sends it to the group", async () => {
			const normal = apiFetch.getMockImplementation();
			apiFetch.mockImplementation(async (url, opts) => (url === "/api/upload/image" ? ok({ imageUrl: PHOTO }) : normal(url, opts)));
			const { container } = renderChat();
			await screen.findByText("Courts at 7?");
			pick(container, image());
			expect(await screen.findByRole("img", { name: "Shared attachment" })).toHaveAttribute("src", expect.stringContaining("court.jpg"));
			const upload = apiFetch.mock.calls.find(([u]) => u === "/api/upload/image");
			expect(upload[1].body.get("type")).toBe("postAttachment");
			const sent = apiFetch.mock.calls.find(([u, o]) => u === "/api/groups/g1/messages" && o?.method === "POST");
			expect(JSON.parse(sent[1].body)).toEqual({ photoUrl: PHOTO });
		});

		it("shows a photo someone sends live, and opens it in the photo viewer", async () => {
			renderChat();
			await screen.findByText("Courts at 7?");
			act(() => socket._fire("groupMessage", { ...msg("p1", anna, "", "2026-12-10T10:05:00Z", "photo"), photoUrl: PHOTO }));
			fireEvent.click(await screen.findByRole("img", { name: "Shared attachment" }));
			expect(await screen.findByRole("dialog")).toBeInTheDocument();
		});

		it("says clearly when a photo can't be sent, and the chat keeps working", async () => {
			const normal = apiFetch.getMockImplementation();
			apiFetch.mockImplementation(async (url, opts) => (url === "/api/upload/image" ? { ok: false, status: 500, json: async () => ({ message: "Upload failed." }) } : normal(url, opts)));
			const { container } = renderChat();
			await screen.findByText("Courts at 7?");
			pick(container, image());
			expect(await screen.findByText("Upload failed.")).toBeInTheDocument();
			pick(container, image("big.gif", "image/gif", 6 * 1024 * 1024));
			expect(await screen.findByText(/over 5 MB/)).toBeInTheDocument();
			pick(container, image("IMG_1.heic", "image/heic")); // the server can't take it
			expect(await screen.findByText(/pick an image file/)).toBeInTheDocument();
			pick(container, image("notes.pdf", "application/pdf"));
			expect(await screen.findByText(/pick an image file/)).toBeInTheDocument();
			const box = screen.getByRole("textbox");
			expect(box).not.toBeDisabled();
			fireEvent.change(box, { target: { value: "still here" } });
			fireEvent.click(screen.getByRole("button", { name: "Send message" }));
			expect(await screen.findByText("still here")).toBeInTheDocument();
		});
	});

	describe("settings and reports", () => {
		it("opens group settings from the menu", async () => {
			renderChat();
			fireEvent.click(await screen.findByRole("button", { name: "Group options" }));
			fireEvent.click(screen.getByRole("menuitem", { name: "Group settings" }));
			expect(await screen.findByRole("dialog", { name: "Group settings" })).toBeInTheDocument();
		});

		it("shows a rename as soon as the server saves it, without waiting for the live event", async () => {
			const normal = apiFetch.getMockImplementation();
			apiFetch.mockImplementation(async (url, opts) => (url === "/api/groups/g1/name" ? ok({ ...server.group, name: "Friday doubles", muted: undefined }) : normal(url, opts)));
			renderChat();
			await screen.findByText("Courts at 7?");
			fireEvent.click(screen.getByRole("button", { name: "Group options" }));
			fireEvent.click(await screen.findByRole("menuitem", { name: "Group settings" }));
			fireEvent.change(await screen.findByRole("textbox", { name: /group name/i }), { target: { value: "Friday doubles" } });
			fireEvent.click(screen.getByRole("button", { name: /save/i }));
			await waitFor(() => expect(screen.getByRole("textbox", { name: /group name/i })).toHaveValue("Friday doubles"));
			expect(await screen.findByRole("heading", { name: "Friday doubles", hidden: true })).toBeInTheDocument();
		});

		it("reports the group from the menu", async () => {
			const normal = apiFetch.getMockImplementation();
			apiFetch.mockImplementation(async (url, opts) => (url === "/api/groups/g1/report" ? ok({ message: "Thanks. An admin will look at this group." }) : normal(url, opts)));
			renderChat();
			fireEvent.click(await screen.findByRole("button", { name: "Group options" }));
			fireEvent.click(screen.getByRole("menuitem", { name: "Report group" }));
			fireEvent.click(await screen.findByRole("button", { name: "Report" }));
			expect(await screen.findByText("Thanks. An admin will look at this group.")).toBeInTheDocument();
		});

		it("reports someone else's message with a right-click (long-press on phones)", async () => {
			renderChat();
			fireEvent.contextMenu(await screen.findByText("Courts at 7?"));
			expect(await screen.findByRole("heading", { name: "Report this message?" })).toBeInTheDocument();
		});

		it("goes back to the chats after leaving the group", async () => {
			const onBack = vi.fn();
			const normal = apiFetch.getMockImplementation();
			apiFetch.mockImplementation(async (url, opts) => (url === "/api/groups/g1/leave" ? ok({ message: "You left the group." }) : normal(url, opts)));
			renderChat({ onBack });
			fireEvent.click(await screen.findByRole("button", { name: "Group options" }));
			fireEvent.click(screen.getByRole("menuitem", { name: "Group settings" }));
			fireEvent.click(await screen.findByRole("button", { name: "Leave group" }));
			fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
			await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
		});

		it("still goes back when the 'you were removed' event arrives before the leave reply", async () => {
			const onBack = vi.fn();
			const normal = apiFetch.getMockImplementation();
			apiFetch.mockImplementation(async (url, opts) => {
				if (url !== "/api/groups/g1/leave") return normal(url, opts);
				act(() => socket._fire("groupRemoved", { group: "g1" }));
				return ok({ message: "You left the group." });
			});
			renderChat({ onBack });
			fireEvent.click(await screen.findByRole("button", { name: "Group options" }));
			fireEvent.click(screen.getByRole("menuitem", { name: "Group settings" }));
			fireEvent.click(await screen.findByRole("button", { name: "Leave group" }));
			fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
			await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
		});
	});

	it("keeps the message box usable while a message is on its way (the phone keyboard stays up)", async () => {
		const normal = apiFetch.getMockImplementation();
		apiFetch.mockImplementation((url, opts = {}) =>
			url.startsWith("/api/groups/g1/messages") && opts.method === "POST" ? new Promise(() => {}) : normal(url, opts),
		);
		renderChat();
		await screen.findByText("Courts at 7?");
		const box = screen.getByRole("textbox", { name: "Type a message" });
		fireEvent.change(box, { target: { value: "On my way" } });
		fireEvent.keyDown(box, { key: "Enter" });
		await waitFor(() => expect(box).toHaveValue(""));
		expect(box).not.toBeDisabled();
	});

	it("offers Try again when the group couldn't load, and loads it", async () => {
		const normal = apiFetch.getMockImplementation();
		let down = true;
		apiFetch.mockImplementation(async (url, opts) => (down && url === "/api/groups/g1" ? { ok: false, status: 500, json: async () => ({ message: "Couldn't open this group." }) } : normal(url, opts)));
		renderChat();
		const retry = await screen.findByRole("button", { name: "Try again" });
		down = false;
		fireEvent.click(retry);
		expect(await screen.findByText("Courts at 7?")).toBeInTheDocument();
	});

	it("opens group settings when you tap the group's name, as in Messenger", async () => {
		renderChat();
		fireEvent.click(await screen.findByRole("button", { name: "Tuesday doubles, group settings" }));
		expect(await screen.findByRole("dialog", { name: /Group settings|Tuesday doubles/ })).toBeInTheDocument();
	});

	it("puts a time line between messages sent on different days", async () => {
		server.messages = [msg("m1", anna, "Courts at 7?", "2026-12-08T10:00:00Z"), msg("m2", anna, "Still on?", "2026-12-10T10:00:00Z")];
		renderChat();
		await screen.findByText("Still on?");
		const log = screen.getByRole("log");
		// One line before the first message, one for the new day; Anna's name shows again after it.
		expect(within(log).getAllByText(/\d:\d\d [AP]M/)).toHaveLength(2);
		expect(within(log).getAllByText("Anna")).toHaveLength(2);
	});

	it("hands focus back to the options button after Report group is cancelled", async () => {
		renderChat();
		const options = await screen.findByRole("button", { name: "Group options" });
		fireEvent.click(options);
		fireEvent.click(screen.getByRole("menuitem", { name: "Report group" }));
		fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
		await waitFor(() => expect(options).toHaveFocus());
	});

	it("says 1 person, not 1 people", async () => {
		server.group = { ...server.group, members: [{ user: me }] };
		renderChat();
		expect(await screen.findByText("1 person")).toBeInTheDocument();
	});

	it("goes back with the back button", async () => {
		const onBack = vi.fn();
		renderChat({ onBack });
		fireEvent.click(await screen.findByRole("button", { name: "Back to chats" }));
		expect(onBack).toHaveBeenCalled();
	});

	describe("failed group messages across switching chats, sign-out, and reconnect", () => {
		it("keeps a failed message when switching chats and coming back, and clears it on sign-out", async () => {
			const base = apiFetch.getMockImplementation();
			apiFetch.mockImplementation(async (url, opts = {}) =>
				url === "/api/groups/g1/messages" && opts.method === "POST"
					? { ok: false, status: 0, json: async () => ({}) }
					: base(url, opts),
			);

			const first = renderChat();
			await screen.findByText("Courts at 7?");
			fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "See you at 7" } });
			fireEvent.click(screen.getByRole("button", { name: "Send message" }));
			expect(await screen.findByRole("button", { name: "Not sent. Tap to retry" })).toBeInTheDocument();
			expect(screen.getByText("See you at 7")).toBeInTheDocument();

			// Leave the chat (switch away) and come back
			first.unmount();
			const back = renderChat();
			await screen.findByText("Courts at 7?");
			expect(screen.getByText("See you at 7")).toBeInTheDocument();
			expect(screen.getByRole("button", { name: "Not sent. Tap to retry" })).toBeInTheDocument();
			back.unmount();

			// Sign-out clears chatCache, which must clear the group outbox too
			chatCache.clear();
			renderChat();
			await screen.findByText("Courts at 7?");
			expect(screen.queryByText("See you at 7")).toBeNull();
			expect(screen.queryByRole("button", { name: "Not sent. Tap to retry" })).toBeNull();
		});

		it("keeps a message that fails after leaving the chat", async () => {
			const base = apiFetch.getMockImplementation();
			let failPost;
			apiFetch.mockImplementation((url, opts = {}) =>
				url === "/api/groups/g1/messages" && opts.method === "POST"
					? new Promise((_, reject) => { failPost = () => reject(new Error("offline")); })
					: base(url, opts),
			);

			const first = renderChat();
			await screen.findByText("Courts at 7?");
			fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "On my way" } });
			fireEvent.click(screen.getByRole("button", { name: "Send message" }));
			expect(await screen.findByText("On my way")).toBeInTheDocument();

			// Switch away while still sending, then the request fails
			first.unmount();
			await act(async () => { failPost(); });

			renderChat();
			await screen.findByText("Courts at 7?");
			expect(screen.getByText("On my way")).toBeInTheDocument();
			expect(screen.getByRole("button", { name: "Not sent. Tap to retry" })).toBeInTheDocument();
		});

		it("does not also show a message as failed once reconnect loads it from the server", async () => {
			const base = apiFetch.getMockImplementation();
			let sentBody = null;
			apiFetch.mockImplementation(async (url, opts = {}) => {
				if (url === "/api/groups/g1/messages" && opts.method === "POST") {
					sentBody = JSON.parse(opts.body);
					return { ok: false, status: 0, json: async () => ({}) };
				}
				return base(url, opts);
			});

			renderChat();
			await screen.findByText("Courts at 7?");
			fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "Court 3 open" } });
			fireEvent.click(screen.getByRole("button", { name: "Send message" }));
			expect(await screen.findByRole("button", { name: "Not sent. Tap to retry" })).toBeInTheDocument();
			expect(typeof sentBody?.clientMessageId).toBe("string");

			// The message had actually reached the server before the connection dropped
			server.messages = [
				...server.messages,
				{ ...msg("m10", me, "Court 3 open", "2026-12-10T10:05:00Z"), clientMessageId: sentBody.clientMessageId },
			];
			act(() => {
				socket._fire("disconnect");
				socket._fire("connect");
			});

			await waitFor(() => expect(screen.queryByRole("button", { name: "Not sent. Tap to retry" })).toBeNull());
			expect(screen.getAllByText("Court 3 open")).toHaveLength(1);
		});

		it("clears a failed bubble when the live socket echo arrives with the same clientMessageId", async () => {
			const base = apiFetch.getMockImplementation();
			let sentBody = null;
			apiFetch.mockImplementation(async (url, opts = {}) => {
				if (url === "/api/groups/g1/messages" && opts.method === "POST") {
					sentBody = JSON.parse(opts.body);
					return { ok: false, status: 0, json: async () => ({}) };
				}
				return base(url, opts);
			});

			renderChat();
			await screen.findByText("Courts at 7?");
			fireEvent.change(screen.getByRole("textbox", { name: "Type a message" }), { target: { value: "I <3 doubles" } });
			fireEvent.click(screen.getByRole("button", { name: "Send message" }));
			expect(await screen.findByRole("button", { name: "Not sent. Tap to retry" })).toBeInTheDocument();
			expect(typeof sentBody?.clientMessageId).toBe("string");

			act(() => {
				socket._fire("groupMessage", {
					...msg("m11", me, "I &lt;3 doubles", "2026-12-10T10:06:00Z"),
					clientMessageId: sentBody.clientMessageId,
				});
			});

			await waitFor(() => expect(screen.queryByRole("button", { name: "Not sent. Tap to retry" })).toBeNull());
			expect(screen.getAllByText("I <3 doubles")).toHaveLength(1);
		});

		it("reuses the same clientMessageId on retry and uses a new one for a separate message", async () => {
			const base = apiFetch.getMockImplementation();
			const posted = [];
			let fail = true;
			apiFetch.mockImplementation(async (url, opts = {}) => {
				if (url === "/api/groups/g1/messages" && opts.method === "POST") {
					const body = JSON.parse(opts.body);
					posted.push(body);
					if (fail) return { ok: false, status: 0, json: async () => ({}) };
					return { ok: true, status: 201, json: async () => ({ ...msg(`m-${posted.length}`, me, body.content, "2026-12-10T10:10:00Z"), clientMessageId: body.clientMessageId }) };
				}
				return base(url, opts);
			});

			renderChat();
			await screen.findByText("Courts at 7?");
			const box = screen.getByRole("textbox", { name: "Type a message" });
			fireEvent.change(box, { target: { value: "See you soon" } });
			fireEvent.click(screen.getByRole("button", { name: "Send message" }));
			const retryBtn = await screen.findByRole("button", { name: "Not sent. Tap to retry" });

			fail = false;
			fireEvent.click(retryBtn);
			await waitFor(() => expect(screen.queryByRole("button", { name: "Not sent. Tap to retry" })).toBeNull());

			fireEvent.change(box, { target: { value: "See you soon" } });
			fireEvent.click(screen.getByRole("button", { name: "Send message" }));
			await waitFor(() => expect(posted).toHaveLength(3));

			expect(typeof posted[0].clientMessageId).toBe("string");
			expect(posted[0].clientMessageId.length).toBeLessThanOrEqual(64);
			expect(posted[1].clientMessageId).toBe(posted[0].clientMessageId);
			expect(posted[2].clientMessageId).not.toBe(posted[0].clientMessageId);
		});
	});
});
