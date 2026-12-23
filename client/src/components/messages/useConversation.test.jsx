import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

vi.mock("../../utils/imageUtils", () => ({ compressImage: vi.fn(async (file) => file) }));
vi.mock("../../utils/api", () => ({ default: vi.fn() }));
vi.mock("../../utils/socket", () => {
	const handlers = {};
	return { default: { on: vi.fn((e, fn) => { handlers[e] = fn; }), off: vi.fn(), emit: vi.fn(), _fire: (e, p) => handlers[e]?.(p) } };
});

import { compressImage } from "../../utils/imageUtils";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import chatCache from "../../utils/chatCache";
import { useConversation } from "./useConversation";

const user = { _id: "me", name: "Me" };
const alice = { _id: "alice", name: "Alice" };
const bob = { _id: "bob", name: "Bob" };
const ok = (body) => ({ ok: true, json: async () => body });
const setup = () => renderHook(({ chat }) => useConversation({ user, activeChat: chat }), { initialProps: { chat: alice } });
const posts = () => apiFetch.mock.calls.filter(([url, o]) => url === "/api/messages" && o?.method === "POST").map(([, o]) => JSON.parse(o.body));

describe("useConversation", () => {
	let handlers;
	beforeEach(() => {
		chatCache.clear();
		vi.spyOn(console, "error").mockImplementation(() => {});
		handlers = { post: async () => ok(null), upload: async () => ok({ imageUrl: "x.png" }) };
		apiFetch.mockReset().mockImplementation(async (url, o) => {
			if (url === "/api/messages") return handlers.post(o);
			if (url === "/api/upload/image") return handlers.upload(o);
			return ok({ messages: [], hasMore: false });
		});
	});

	it("sends a photo to the chat it was picked in, even after switching chats", async () => {
		let finish;
		handlers.upload = () => new Promise((r) => { finish = () => r(ok({ imageUrl: "pic.png" })); });
		const { result, rerender } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		let done;
		act(() => { done = result.current.uploadAndSendImage(new File(["x"], "a.png", { type: "image/png" })); });
		rerender({ chat: bob });
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		await act(async () => { finish(); await done; });
		expect(posts()).toEqual([expect.objectContaining({ receiverId: "alice", content: "pic.png" })]);
		expect(result.current.messages).toEqual([]);
	});

	it("shows a photo as a photo while it is still being sent, but a typed address as text", async () => {
		handlers.post = () => new Promise(() => {});
		const { result } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		await act(async () => { result.current.uploadAndSendImage(new File(["x"], "a.png", { type: "image/png" })); });
		await act(async () => { result.current.sendMessage("https://example.com/a.png"); });
		expect(result.current.messages).toEqual([
			expect.objectContaining({ content: "x.png", isPhoto: true, status: "sending" }),
			expect.objectContaining({ content: "https://example.com/a.png", isPhoto: false, status: "sending" }),
		]);
	});

	it("shrinks a big phone photo instead of turning it away", async () => {
		const small = new File(["small"], "IMG_1.jpg", { type: "image/jpeg" });
		compressImage.mockResolvedValueOnce(small);
		let sent;
		handlers.upload = async (o) => { sent = o.body.get("image"); return ok({ imageUrl: "x.jpg" }); };
		const { result } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		const big = new File(["x"], "IMG_1.jpg", { type: "image/jpeg" });
		Object.defineProperty(big, "size", { value: 9 * 1024 * 1024 });
		await act(async () => { await result.current.uploadAndSendImage(big); });
		expect(sent.size).toBe(small.size);
		expect(posts()).toHaveLength(1);
	});

	it("turns away a photo that stays over 5 MB, the server's limit, before uploading it", async () => {
		vi.spyOn(window, "alert").mockImplementation(() => {});
		const { result } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		const big = new File(["x"], "a.png", { type: "image/png" });
		Object.defineProperty(big, "size", { value: 5 * 1024 * 1024 + 1 });
		await act(async () => { await result.current.uploadAndSendImage(big); });
		expect(window.alert).toHaveBeenCalledWith("That photo is over 5 MB. Please pick a smaller one.");
		expect(apiFetch.mock.calls.some(([url]) => url === "/api/upload/image")).toBe(false);
	});

	it("only takes the photo types the server takes", async () => {
		vi.spyOn(window, "alert").mockImplementation(() => {});
		const { result } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		await act(async () => { await result.current.uploadAndSendImage(new File(["x"], "IMG_1.heic", { type: "image/heic" })); });
		expect(window.alert).toHaveBeenCalledWith("Please select a valid image file (PNG, JPG, WebP, GIF).");
		expect(apiFetch.mock.calls.some(([url]) => url === "/api/upload/image")).toBe(false);
	});

	it("gives the server's reason when an upload is refused, not a network error", async () => {
		vi.spyOn(window, "alert").mockImplementation(() => {});
		handlers.upload = () => { throw Object.assign(new Error("Too many upload requests, please try again later."), { status: 429 }); };
		const { result } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		await act(async () => { await result.current.uploadAndSendImage(new File(["x"], "a.png", { type: "image/png" })); });
		expect(window.alert).toHaveBeenCalledWith("Too many upload requests, please try again later.");
	});

	it("loads messages sent while the connection was down once it's back", async () => {
		const { result } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		const missed = { _id: "m1", sender: alice, receiver: user, content: "you there?", timestamp: "2026-12-10T10:00:00Z" };
		apiFetch.mockImplementation(async () => ok({ messages: [missed], hasMore: false }));
		act(() => { socket._fire("disconnect"); socket._fire("connect"); });
		await waitFor(() => expect(result.current.messages).toEqual([expect.objectContaining({ content: "you there?" })]));
	});

	it("keeps a failed message when the sender has left the chat", async () => {
		let fail;
		handlers.post = () => new Promise((_, r) => { fail = () => r(new Error("offline")); });
		const { result, rerender } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		let done;
		act(() => { done = result.current.sendMessage("hello"); });
		rerender({ chat: bob });
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		await act(async () => { fail(); await done; });
		expect(result.current.messages).toEqual([]);
		rerender({ chat: alice });
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		expect(result.current.messages).toEqual([expect.objectContaining({ content: "hello", status: "failed" })]);
	});

	it("sends the same clientMessageId on retry and a fresh one for a new bubble", async () => {
		let fail = true;
		handlers.post = async (o) => {
			const body = JSON.parse(o.body);
			if (fail) return { ok: false, status: 0, json: async () => ({}) };
			return ok({
				_id: `saved-${posts().length}`,
				sender: user,
				receiver: alice,
				content: body.content,
				clientMessageId: body.clientMessageId,
				timestamp: new Date().toISOString(),
			});
		};
		const { result } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));

		await act(async () => { await result.current.sendMessage("On my way"); });
		expect(result.current.messages[0]).toMatchObject({ content: "On my way", status: "failed" });

		fail = false;
		await act(async () => { await result.current.retryMessage(result.current.messages[0]); });
		await act(async () => { await result.current.sendMessage("On my way"); });

		const sent = posts();
		expect(sent).toHaveLength(3);
		expect(typeof sent[0].clientMessageId).toBe("string");
		expect(sent[0].clientMessageId.length).toBeGreaterThan(0);
		expect(sent[0].clientMessageId.length).toBeLessThanOrEqual(64);
		expect(sent[1].clientMessageId).toBe(sent[0].clientMessageId);
		expect(sent[2].clientMessageId).not.toBe(sent[0].clientMessageId);
	});

	it("drops a failed bubble from the thread and outbox when reconnect loads the saved message", async () => {
		let sentBody = null;
		handlers.post = async (o) => {
			sentBody = JSON.parse(o.body);
			return { ok: false, status: 0, json: async () => ({}) };
		};
		const { result, rerender } = setup();
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));

		await act(async () => { await result.current.sendMessage("Court 1?"); });
		expect(result.current.messages[0]).toMatchObject({ content: "Court 1?", status: "failed" });
		expect(typeof sentBody?.clientMessageId).toBe("string");

		const delivered = {
			_id: "m-delivered",
			sender: user,
			receiver: alice,
			content: "Court 1?",
			clientMessageId: sentBody.clientMessageId,
			timestamp: new Date().toISOString(),
		};
		apiFetch.mockImplementation(async () => ok({ messages: [delivered], hasMore: false }));
		act(() => { socket._fire("disconnect"); socket._fire("connect"); });

		await waitFor(() => expect(result.current.messages).toEqual([expect.objectContaining({ _id: "m-delivered" })]));

		// Switching away and back does not resurrect the failed bubble from outbox
		rerender({ chat: bob });
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		rerender({ chat: alice });
		await waitFor(() => expect(result.current.hasLoaded).toBe(true));
		expect(result.current.messages).toEqual([expect.objectContaining({ _id: "m-delivered" })]);
	});
});
