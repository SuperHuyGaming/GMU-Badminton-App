import { describe, it, expect, beforeEach } from "vitest";
import chatCache from "./chatCache";

const ME = "me";
const BOB = { _id: "bob", name: "Bob" };
const msg = (id, from, time) => ({
	_id: id,
	sender: from === ME ? ME : BOB,
	receiver: from === ME ? BOB : ME,
	content: id,
	timestamp: `2026-12-07T10:0${time}:00.000Z`,
});

describe("chatCache sessions and ordering", () => {
	beforeEach(() => {
		chatCache.clear();
		localStorage.clear();
	});

	it("forgets messages when another tab signs out", () => {
		chatCache.setInbox(ME, [{ friend: BOB, lastMessage: msg("m1", "bob", 1), unreadCount: 0 }]);
		chatCache.setThread(ME, "bob", [msg("m1", "bob", 1)]);
		localStorage.clear();
		window.dispatchEvent(new StorageEvent("storage", { key: "accessToken", newValue: null }));
		chatCache.applyMessage(ME, msg("m2", "bob", 2));
		expect(chatCache.getThread(ME, "bob")).toBeNull();
		expect(JSON.stringify({ ...localStorage })).not.toContain("m1");
	});

	it("forgets the last open chat on sign-out", () => {
		localStorage.setItem("activeChat", JSON.stringify(BOB));
		chatCache.clear();
		expect(localStorage.getItem("activeChat")).toBeNull();
	});

	it("keeps the newest message when an older copy arrives late", () => {
		chatCache.setInbox(ME, [{ friend: BOB, lastMessage: msg("m2", "bob", 2), unreadCount: 1 }]);
		chatCache.applyMessage(ME, msg("m1", ME, 1));
		expect(chatCache.getInbox(ME)[0]).toMatchObject({ unreadCount: 1, lastMessage: { _id: "m2" } });
	});
});
