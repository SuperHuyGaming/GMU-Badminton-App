import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));
vi.mock("../../utils/socket", () => {
	const handlers = {};
	return {
		default: {
			on: vi.fn((e, fn) => {
				handlers[e] = fn;
			}),
			off: vi.fn(),
			emit: vi.fn(),
			_fire: (e, p) => handlers[e]?.(p),
		},
	};
});

import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import useGroups from "./useGroups";
import { markChatVisible } from "../../utils/chatState";

const ok = (body) => ({ ok: true, json: async () => body });
const g = (id, at, unread = 0) => ({ _id: id, name: id, lastActivityAt: at, members: [], lastMessage: null, unread });

beforeEach(() => {
	vi.clearAllMocks();
	apiFetch.mockResolvedValue(ok([g("old", "2026-12-10T08:00:00Z"), g("older", "2026-12-10T07:00:00Z")]));
});

describe("my groups for the inbox", () => {
	it("moves a group to the top and counts the message as unread, without reloading", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		act(() => socket._fire("groupMessage", { _id: "m1", group: "older", sender: { _id: "anna" }, content: "hi", timestamp: "2026-12-10T09:00:00Z" }));
		expect(result.current.groups.map((x) => x._id)).toEqual(["older", "old"]);
		expect(result.current.groups[0]).toMatchObject({ unread: 1, lastMessage: { content: "hi" } });
		expect(apiFetch).toHaveBeenCalledTimes(1);
	});

	it("fetches the list again when an admin censors the preview or a message I haven't read, and not otherwise", async () => {
		const preview = { _id: "m1", content: "hi", timestamp: "2026-12-10T08:00:00Z" };
		apiFetch.mockResolvedValue(ok([{ ...g("read", "2026-12-10T08:00:00Z"), lastMessage: preview }, { ...g("unread", "2026-12-10T07:00:00Z", 2), lastMessage: { ...preview, _id: "m2" } }]));
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		act(() => socket._fire("groupMessageRemoved", { group: "read", _id: "older" }));
		act(() => socket._fire("groupMessageRemoved", { group: "not-mine", _id: "m1" }));
		expect(apiFetch).toHaveBeenCalledTimes(1);
		act(() => socket._fire("groupMessageRemoved", { group: "read", _id: "m1" }));
		expect(apiFetch).toHaveBeenCalledTimes(2);
		act(() => socket._fire("groupMessageRemoved", { group: "unread", _id: "older" }));
		expect(apiFetch).toHaveBeenCalledTimes(3);
	});

	it("applies a change to a group in place, and loads the list only for a group it doesn't have", async () => {
		apiFetch.mockResolvedValue(ok([{ ...g("old", "2026-12-10T08:00:00Z", 2), muted: true, lastMessage: { _id: "m1", content: "hi" } }]));
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(1));
		act(() => socket._fire("groupUpdated", { _id: "old", name: "Friday", admin: "anna", members: [{ user: { _id: "me" } }], lastActivityAt: "2026-12-10T08:00:00Z" }));
		expect(result.current.groups[0]).toMatchObject({ name: "Friday", admin: "anna", unread: 2, muted: true, lastMessage: { content: "hi" } });
		expect(result.current.groups[0].members).toHaveLength(1);
		expect(apiFetch).toHaveBeenCalledTimes(1);
		act(() => socket._fire("groupUpdated", { _id: "brand-new", name: "New" }));
		expect(apiFetch).toHaveBeenCalledTimes(2);
	});

	it("keeps a change that arrives while the list is on its way", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		let answer;
		apiFetch.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
		act(() => result.current.reload());
		act(() => socket._fire("groupUpdated", { _id: "old", name: "Friday" }));
		await act(async () => answer(ok([g("old", "2026-12-10T08:00:00Z")])));
		expect(result.current.groups[0].name).toBe("Friday");
	});

	it("still counts a new message when a read from just before it arrives late", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		act(() => socket._fire("groupMessage", { _id: "m1", group: "old", sender: { _id: "anna" }, content: "hi", timestamp: "2026-12-10T09:01:00Z" }));
		act(() => socket._fire("groupRead", { group: "old", user: "me", lastReadAt: "2026-12-10T09:00:30Z" }));
		expect(result.current.groups[0].unread).toBe(1);
	});

	it("doesn't count a message in the group I'm looking at", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		const close = markChatVisible("group:old");
		act(() => socket._fire("groupMessage", { _id: "m1", group: "old", sender: { _id: "anna" }, content: "hi", timestamp: "2026-12-10T09:01:00Z" }));
		expect(result.current.groups[0]).toMatchObject({ unread: 0, lastMessage: { content: "hi" } });
		close();
		act(() => socket._fire("groupMessage", { _id: "m2", group: "old", sender: { _id: "anna" }, content: "you there?", timestamp: "2026-12-10T09:02:00Z" }));
		expect(result.current.groups[0].unread).toBe(1);
	});

	it("loads the list again when the connection comes back, but not on a first connect", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		act(() => socket._fire("connect"));
		expect(apiFetch).toHaveBeenCalledTimes(1);
		apiFetch.mockResolvedValue(ok([g("old", "2026-12-10T08:00:00Z", 3)]));
		act(() => {
			socket._fire("disconnect");
			socket._fire("connect");
		});
		await waitFor(() => expect(result.current.groups).toEqual([expect.objectContaining({ _id: "old", unread: 3 })]));
	});

	it("drops a group from the list at once when I leave or am removed", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		act(() => socket._fire("groupRemoved", { group: "old" }));
		expect(result.current.groups.map((x) => x._id)).toEqual(["older"]);
	});

	it("doesn't bring a group back when an older list reply lands after I was removed", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		let answer;
		apiFetch.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
		act(() => result.current.reload());
		act(() => socket._fire("groupRemoved", { group: "old" }));
		await act(async () => answer(ok([g("old", "2026-12-10T08:00:00Z"), g("older", "2026-12-10T07:00:00Z")])));
		expect(result.current.groups.map((x) => x._id)).toEqual(["older"]);
	});

	describe("when a list reply and a live message cross", () => {
		const hello = { _id: "m1", group: "old", sender: { _id: "anna" }, content: "hello", timestamp: "2026-12-10T09:00:00Z" };
		const again = { ...hello, _id: "m2", content: "again", timestamp: "2026-12-10T09:01:00Z" };
		const old = (result) => result.current.groups.find((x) => x._id === "old");
		const listWith = (lastMessage, unread) => ok([{ ...g("old", lastMessage?.timestamp || "2026-12-10T08:00:00Z", unread), lastMessage }]);

		it("counts a message once when the list already had it", async () => {
			apiFetch.mockResolvedValue(listWith(again, 2));
			const { result } = renderHook(() => useGroups("me"));
			await waitFor(() => expect(old(result)?.unread).toBe(2));
			act(() => socket._fire("groupMessage", hello));
			act(() => socket._fire("groupMessage", again));
			expect(old(result)).toMatchObject({ unread: 2, lastMessage: { content: "again" } });
		});

		it("keeps a message that arrived after the list was made", async () => {
			let answer;
			apiFetch.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
			const { result } = renderHook(() => useGroups("me"));
			act(() => socket._fire("groupMessage", hello));
			act(() => socket._fire("groupMessage", again));
			await act(async () => answer(listWith(hello, 1)));
			expect(old(result)).toMatchObject({ unread: 2, lastMessage: { content: "again" } });
		});

		it("keeps the count clear when I read the group while the list was on its way", async () => {
			let answer;
			apiFetch.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
			const { result } = renderHook(() => useGroups("me"));
			act(() => socket._fire("groupRead", { group: "old", user: "me", lastReadAt: "2026-12-10T09:00:30Z" }));
			await act(async () => answer(listWith(hello, 1)));
			expect(old(result).unread).toBe(0);
		});
	});

	it("doesn't count a note about my own change as unread", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		act(() => socket._fire("groupMessage", { _id: "n1", group: "old", sender: null, actor: "me", kind: "system", content: "Huy renamed", timestamp: "2026-12-10T09:00:00Z" }));
		expect(result.current.groups.find((x) => x._id === "old").unread).toBe(0);
	});

	it("doesn't count my own messages, and clears the count when I read", async () => {
		const { result } = renderHook(() => useGroups("me"));
		await waitFor(() => expect(result.current.groups).toHaveLength(2));
		act(() => socket._fire("groupMessage", { _id: "m1", group: "old", sender: { _id: "me" }, content: "mine", timestamp: "2026-12-10T09:00:00Z" }));
		expect(result.current.groups[0].unread).toBe(0);
		act(() => socket._fire("groupMessage", { _id: "m2", group: "old", sender: { _id: "anna" }, content: "hi", timestamp: "2026-12-10T09:01:00Z" }));
		expect(result.current.groups[0].unread).toBe(1);
		act(() => socket._fire("groupRead", { group: "old", user: "anna" }));
		expect(result.current.groups[0].unread).toBe(1);
		act(() => socket._fire("groupRead", { group: "old", user: "me" }));
		expect(result.current.groups[0].unread).toBe(0);
		expect(apiFetch).toHaveBeenCalledTimes(1);
	});

	it("ignores an older reply that lands after a newer one", async () => {
		const replies = [];
		apiFetch.mockImplementation(() => new Promise((r) => replies.push(r)));
		const { result } = renderHook(() => useGroups("me"));
		act(() => result.current.reload());
		await waitFor(() => expect(replies).toHaveLength(2));
		await act(async () => replies[1](ok([g("new", "2026-12-10T09:00:00Z")])));
		await act(async () => replies[0](ok([g("stale", "2026-12-10T08:00:00Z")])));
		expect(result.current.groups.map((x) => x._id)).toEqual(["new"]);
	});
});
