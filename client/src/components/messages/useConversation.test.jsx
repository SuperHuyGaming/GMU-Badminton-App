import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));
vi.mock("../../utils/socket", () => ({ default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }));

import apiFetch from "../../utils/api";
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
			if (url === "/api/upload/image") return handlers.upload();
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
});
