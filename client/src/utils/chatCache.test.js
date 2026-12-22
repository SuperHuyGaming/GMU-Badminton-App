import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./api", () => ({
	default: vi.fn(),
}));
vi.mock("./socket", () => ({
	default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
}));

import apiFetch from "./api";
import {
	STORAGE_PREFIX,
	MAX_INBOX_ROWS,
	MAX_THREADS,
	MAX_MESSAGES_PER_THREAD,
	getInbox,
	setInbox,
	getThread,
	setThread,
	applyMessage,
	applyRead,
	clear,
	subscribe,
	prefetchChats,
	attachChatCacheSocket,
} from "./chatCache";
import { markChatVisible, notifyChatRead } from "./chatState";

const makeMsg = (id, sender, receiver, overrides = {}) => ({
	_id: id,
	sender,
	receiver,
	content: `msg-${id}`,
	timestamp: "2026-12-07T10:00:00.000Z",
	read: false,
	...overrides,
});

describe("chatCache", () => {
	const originalConnection = navigator.connection;

	beforeEach(() => {
		clear();
		localStorage.clear();
		vi.clearAllMocks();
		Object.defineProperty(navigator, "connection", {
			configurable: true,
			value: undefined,
		});
	});

	afterEach(() => {
		clear();
		Object.defineProperty(navigator, "connection", {
			configurable: true,
			value: originalConnection,
		});
		vi.restoreAllMocks();
	});

	it("isolates data per user id and never returns another user's data", () => {
		setInbox("u1", [
			{
				friend: { _id: "p1", name: "Alice", profilePic: "a.jpg" },
				lastMessage: makeMsg("m1", "p1", "u1"),
				unreadCount: 2,
			},
		]);
		setThread("u1", "p1", [makeMsg("m1", "p1", "u1")], { hasMore: false });

		expect(getInbox("u1")).toHaveLength(1);
		expect(getThread("u1", "p1")?.messages).toHaveLength(1);

		expect(getInbox("u2")).toBeNull();
		expect(getThread("u2", "p1")).toBeNull();

		// localStorage key includes the user id
		expect(localStorage.getItem(`${STORAGE_PREFIX}u1`)).toBeTruthy();
		expect(localStorage.getItem(`${STORAGE_PREFIX}u2`)).toBeNull();
	});

	it("stores only UI-needed fields and strips moderation/bloat fields", () => {
		setInbox("u1", [
			{
				friend: {
					_id: "p1",
					name: "Alice",
					profilePic: "a.jpg",
					lastActive: "2026-12-07T09:00:00.000Z",
					email: "secret@gmu.edu",
					friends: ["x", "y"],
				},
				lastMessage: makeMsg("m1", { _id: "p1", name: "Alice", email: "secret@gmu.edu" }, "u1", {
					isFlagged: true,
					flagReason: "spam",
					toxicityScore: 0.8,
					__v: 0,
				}),
				unreadCount: 1,
			},
		]);

		const inbox = getInbox("u1");
		expect(inbox[0].friend).toEqual({
			_id: "p1",
			name: "Alice",
			profilePic: "a.jpg",
			lastActive: "2026-12-07T09:00:00.000Z",
		});
		expect(inbox[0].lastMessage).not.toHaveProperty("isFlagged");
		expect(inbox[0].lastMessage).not.toHaveProperty("flagReason");
		expect(inbox[0].lastMessage).not.toHaveProperty("toxicityScore");
		expect(inbox[0].lastMessage.sender).not.toHaveProperty("email");
	});

	it("enforces caps: 50 inbox rows, 15 threads, 40 messages per thread", () => {
		const manyRows = Array.from({ length: 65 }, (_, i) => ({
			friend: { _id: `p${i}`, name: `Player ${i}` },
			lastMessage: makeMsg(`m${i}`, `p${i}`, "u1", {
				timestamp: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
			}),
			unreadCount: 0,
		}));
		setInbox("u1", manyRows);
		const inbox = getInbox("u1");
		expect(inbox).toHaveLength(MAX_INBOX_ROWS);
		expect(inbox[0].friend._id).toBe("p64"); // newest kept first

		let now = 1000;
		vi.spyOn(Date, "now").mockImplementation(() => {
			now += 10;
			return now;
		});

		for (let t = 0; t < MAX_THREADS + 5; t += 1) {
			setThread("u1", `partner-${t}`, [makeMsg(`tm-${t}`, `partner-${t}`, "u1")]);
		}
		// Oldest 5 threads evicted; newest 15 kept
		for (let t = 0; t < 5; t += 1) {
			expect(getThread("u1", `partner-${t}`)).toBeNull();
		}
		for (let t = 5; t < MAX_THREADS + 5; t += 1) {
			expect(getThread("u1", `partner-${t}`)?.messages).toHaveLength(1);
		}

		// Cap 40 messages per thread, keeping newest 40 and setting hasMore = true when truncated
		const manyMsgs = Array.from({ length: 55 }, (_, i) =>
			makeMsg(`msg-${i}`, "p1", "u1", { content: `hello ${i}` })
		);
		setThread("u1", "p1", manyMsgs, { hasMore: false });
		const thread = getThread("u1", "p1");
		expect(thread.messages).toHaveLength(MAX_MESSAGES_PER_THREAD);
		expect(thread.messages[0]._id).toBe("msg-15");
		expect(thread.messages[MAX_MESSAGES_PER_THREAD - 1]._id).toBe("msg-54");
		expect(thread.hasMore).toBe(true);
	});

	it("remembers which messages are photos, so a saved chat shows them right away", () => {
		setThread("u1", "p1", [makeMsg("m1", "p1", "u1", { isPhoto: true }), makeMsg("m2", "p1", "u1")]);
		const [photo, text] = getThread("u1", "p1").messages;
		expect(photo.isPhoto).toBe(true);
		expect(text).not.toHaveProperty("isPhoto");
	});

	it("ignores temp- unsent messages in setThread and applyMessage", () => {
		setThread("u1", "p1", [
			makeMsg("m1", "p1", "u1"),
			makeMsg("temp-12345", "u1", "p1"),
		]);
		expect(getThread("u1", "p1").messages.map((m) => m._id)).toEqual(["m1"]);

		setInbox("u1", [
			{
				friend: { _id: "p1", name: "Alice" },
				lastMessage: makeMsg("m1", "p1", "u1"),
				unreadCount: 0,
			},
		]);

		const changed = applyMessage("u1", makeMsg("temp-99999", "u1", "p1"));
		expect(changed).toBe(false);
		expect(getThread("u1", "p1").messages).toHaveLength(1);
		expect(getInbox("u1")[0].lastMessage._id).toBe("m1");
	});

	it("applyMessage dedupes, updates thread, reorders inbox, and respects unread & visibility", () => {
		setInbox("u1", [
			{
				friend: { _id: "p1", name: "Alice" },
				lastMessage: makeMsg("m1", "p1", "u1", { timestamp: "2026-12-07T10:00:00.000Z" }),
				unreadCount: 0,
			},
			{
				friend: { _id: "p2", name: "Bob" },
				lastMessage: makeMsg("m0", "p2", "u1", { timestamp: "2026-12-07T09:00:00.000Z" }),
				unreadCount: 1,
			},
		]);
		setThread("u1", "p2", [makeMsg("m0", "p2", "u1", { timestamp: "2026-12-07T09:00:00.000Z" })]);

		const incoming = makeMsg("m2", { _id: "p2", name: "Bob" }, "u1", {
			content: "Ready to play?",
			timestamp: "2026-12-07T11:00:00.000Z",
		});

		expect(applyMessage("u1", incoming)).toBe(true);
		// Duplicate delivery is ignored
		expect(applyMessage("u1", incoming)).toBe(false);

		const inbox = getInbox("u1");
		expect(inbox[0].friend._id).toBe("p2");
		expect(inbox[0].unreadCount).toBe(2);
		expect(inbox[0].lastMessage._id).toBe("m2");
		expect(getThread("u1", "p2").messages.map((m) => m._id)).toEqual(["m0", "m2"]);

		// When conversation is visible, incoming message does not bump unread
		const unmark = markChatVisible("p2");
		applyMessage("u1", makeMsg("m3", "p2", "u1", { timestamp: "2026-12-07T11:05:00.000Z" }));
		unmark();
		expect(getInbox("u1")[0].unreadCount).toBe(0);

		// Message belonging to other users is ignored
		expect(applyMessage("u1", makeMsg("m9", "p1", "p2"))).toBe(false);
	});

	it("applyRead handles both self-read (clears unread) and partner-read (read receipts)", () => {
		setInbox("u1", [
			{
				friend: { _id: "p1", name: "Alice" },
				lastMessage: makeMsg("m1", "p1", "u1", { read: false }),
				unreadCount: 3,
			},
			{
				friend: { _id: "p2", name: "Bob" },
				lastMessage: makeMsg("m2", "u1", "p2", { read: false }),
				unreadCount: 1,
			},
		]);
		setThread("u1", "p1", [makeMsg("m1", "p1", "u1", { read: false })]);
		setThread("u1", "p2", [makeMsg("m2", "u1", "p2", { read: false })]);

		// I read Alice's messages
		expect(applyRead("u1", "p1")).toBe(true);
		const aliceRow = getInbox("u1").find((r) => r.friend._id === "p1");
		expect(aliceRow.unreadCount).toBe(0);
		expect(aliceRow.lastMessage.read).toBe(true);
		expect(getThread("u1", "p1").messages[0].read).toBe(true);

		// Bob read my messages (messagesRead socket event)
		expect(applyRead("u1", "p2", { by: "partner" })).toBe(true);
		const bobRow = getInbox("u1").find((r) => r.friend._id === "p2");
		expect(bobRow.lastMessage.read).toBe(true);
		expect(bobRow.unreadCount).toBe(1); // Bob reading my messages does not clear my unread from Bob
		expect(getThread("u1", "p2").messages[0].read).toBe(true);
	});

	it("notifies subscribers on changes and stops after unsubscribe", () => {
		const spy = vi.fn();
		const unsub = subscribe(spy);

		setInbox("u1", []);
		expect(spy).toHaveBeenCalledWith({ type: "inbox", userId: "u1" });

		unsub();
		setInbox("u1", []);
		expect(spy).toHaveBeenCalledTimes(1);
	});

	it("clear() wipes all users' chat data from memory and localStorage", () => {
		setInbox("u1", [{ friend: { _id: "p1", name: "A" }, lastMessage: makeMsg("m1", "p1", "u1"), unreadCount: 1 }]);
		setInbox("u2", [{ friend: { _id: "p2", name: "B" }, lastMessage: makeMsg("m2", "p2", "u2"), unreadCount: 1 }]);
		localStorage.setItem(`${STORAGE_PREFIX}u3`, JSON.stringify({ userId: "u3", inbox: [], threads: {} }));
		localStorage.setItem("themeMode", "dark");

		clear();

		expect(getInbox("u1")).toBeNull();
		expect(getInbox("u2")).toBeNull();
		expect(localStorage.getItem(`${STORAGE_PREFIX}u1`)).toBeNull();
		expect(localStorage.getItem(`${STORAGE_PREFIX}u2`)).toBeNull();
		expect(localStorage.getItem(`${STORAGE_PREFIX}u3`)).toBeNull();
		// Unrelated localStorage keys remain untouched
		expect(localStorage.getItem("themeMode")).toBe("dark");
	});

	it("tolerates corrupt, full, and blocked localStorage without throwing", () => {
		// Corrupt JSON
		localStorage.setItem(`${STORAGE_PREFIX}u1`, "{bad json!!!");
		expect(getInbox("u1")).toBeNull();

		// Wrong userId inside stored payload
		clear();
		localStorage.setItem(`${STORAGE_PREFIX}u1`, JSON.stringify({ userId: "other-user", inbox: [], threads: {} }));
		expect(getInbox("u1")).toBeNull();

		// QuotaExceededError on setItem: still keeps data in memory
		clear();
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new DOMException("Quota exceeded", "QuotaExceededError");
		});
		expect(() => setInbox("u1", [{ friend: { _id: "p1", name: "A" }, lastMessage: makeMsg("m1", "p1", "u1"), unreadCount: 0 }])).not.toThrow();
		expect(getInbox("u1")).toHaveLength(1);

		// Blocked getItem
		clear();
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new DOMException("Blocked", "SecurityError");
		});
		expect(() => getInbox("u1")).not.toThrow();
		expect(getInbox("u1")).toBeNull();
	});

	it("prefetchChats fetches inbox then top 5 threads sequentially with ?peek=1", async () => {
		const chats = Array.from({ length: 7 }, (_, i) => ({
			friend: { _id: `p${i + 1}`, name: `Player ${i + 1}` },
			lastMessage: makeMsg(`m${i + 1}`, `p${i + 1}`, "u1", {
				timestamp: new Date(Date.UTC(2026, 11, 7, 10, 10 - i)).toISOString(),
			}),
			unreadCount: 1,
		}));

		const callLog = [];
		let activeThreadFetches = 0;
		let maxConcurrentThreadFetches = 0;

		apiFetch.mockImplementation(async (url) => {
			callLog.push(url);
			if (url.startsWith("/api/messages/recent/")) {
				return { ok: true, json: async () => chats };
			}
			activeThreadFetches += 1;
			maxConcurrentThreadFetches = Math.max(maxConcurrentThreadFetches, activeThreadFetches);
			await Promise.resolve();
			activeThreadFetches -= 1;
			const pid = url.split("/")[4].split("?")[0];
			return {
				ok: true,
				json: async () => ({
					messages: [makeMsg(`t-${pid}`, pid, "u1")],
					hasMore: false,
				}),
			};
		});

		const result = await prefetchChats({ id: "u1" });

		expect(result).toEqual({ skipped: false, threadsPrefetched: 5 });
		expect(maxConcurrentThreadFetches).toBe(1);
		expect(callLog).toHaveLength(6); // 1 inbox + 5 threads
		expect(callLog[0]).toBe("/api/messages/recent/u1");
		for (let i = 1; i <= 5; i += 1) {
			expect(callLog[i]).toContain(`/api/messages/u1/p${i}`);
			expect(callLog[i]).toContain("peek=1");
			expect(getThread("u1", `p${i}`)?.messages).toHaveLength(1);
		}
		expect(getThread("u1", "p6")).toBeNull();
		expect(getInbox("u1")).toHaveLength(7);
	});

	it("prefetchChats skips when navigator.connection.saveData is enabled", async () => {
		Object.defineProperty(navigator, "connection", {
			configurable: true,
			value: { saveData: true },
		});

		const result = await prefetchChats({ id: "u1" });
		expect(result).toEqual({ skipped: true, reason: "save-data" });
		expect(apiFetch).not.toHaveBeenCalled();
	});

	it("prefetchChats discards in-flight results if clear() runs before completion", async () => {
		let resolveInbox;
		apiFetch.mockImplementationOnce(
			() => new Promise((resolve) => { resolveInbox = resolve; })
		);

		const pending = prefetchChats({ id: "u1" });
		clear(); // User logged out mid-flight
		resolveInbox({
			ok: true,
			json: async () => [{ friend: { _id: "p1", name: "Alice" }, lastMessage: makeMsg("m1", "p1", "u1"), unreadCount: 1 }],
		});
		await pending;

		expect(getInbox("u1")).toBeNull();
		expect(apiFetch).toHaveBeenCalledTimes(1); // Did not continue to thread fetches
	});

	it("attachChatCacheSocket keeps cache fresh on privateMessage, messagesRead, and chatRead events", () => {
		const handlers = {};
		const mockSocket = {
			on: vi.fn((event, fn) => { handlers[event] = fn; }),
			off: vi.fn((event) => { delete handlers[event]; }),
		};

		setInbox("u1", [
			{
				friend: { _id: "p1", name: "Alice" },
				lastMessage: makeMsg("m1", "u1", "p1", { read: false, timestamp: "2026-12-07T09:00:00.000Z" }),
				unreadCount: 0,
			},
		]);
		setThread("u1", "p1", [makeMsg("m1", "u1", "p1", { read: false, timestamp: "2026-12-07T09:00:00.000Z" })]);

		const detach = attachChatCacheSocket("u1", mockSocket);

		// Partner reads my message
		handlers.messagesRead({ readerId: "p1" });
		expect(getThread("u1", "p1").messages[0].read).toBe(true);

		// Partner sends new message
		handlers.privateMessage(makeMsg("m2", { _id: "p1", name: "Alice" }, "u1", { timestamp: "2026-12-07T10:00:00.000Z" }));
		expect(getInbox("u1")[0].unreadCount).toBe(1);
		expect(getThread("u1", "p1").messages).toHaveLength(2);

		// Local chatRead event clears unread
		notifyChatRead("p1", { optimistic: true });
		expect(getInbox("u1")[0].unreadCount).toBe(0);

		detach();
		expect(mockSocket.off).toHaveBeenCalledWith("privateMessage", expect.any(Function));
		expect(mockSocket.off).toHaveBeenCalledWith("messagesRead", expect.any(Function));
	});
});
