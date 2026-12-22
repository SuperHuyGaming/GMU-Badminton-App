import { describe, it, expect } from "vitest";
import { groupTitle, toInboxItems } from "./inbox";

const ME = "me";
const person = (id, name, profilePic = "") => ({ _id: id, name, profilePic });
const direct = (friend, text, at, unreadCount = 0) => ({
	friend,
	lastMessage: { content: text, timestamp: at, sender: friend, receiver: person(ME, "Huy Truong") },
	unreadCount,
});
const group = (id, name, members, last, unread = 0) => ({
	_id: id,
	name,
	admin: ME,
	lastActivityAt: last?.timestamp || "2026-12-01T00:00:00Z",
	members: members.map((user) => ({ user })),
	lastMessage: last,
	unread,
	muted: false,
});

const me = person(ME, "Huy Truong");
const anna = person("a", "Anna Lee", "a.jpg");
const ben = person("b", "Ben Cho");
const cara = person("c", "Cara Diaz");
const dan = person("d", "Dan Eto");
const eve = person("e", "Eve Fox");

describe("group titles", () => {
	it("uses the group's name when it has one", () => {
		expect(groupTitle(group("g", "Tuesday doubles", [me, anna, ben]), ME)).toBe("Tuesday doubles");
	});

	it("names the other members by first name when it has none", () => {
		expect(groupTitle(group("g", "", [me, anna, ben]), ME)).toBe("Anna and Ben");
		expect(groupTitle(group("g", "", [me, anna, ben, cara]), ME)).toBe("Anna, Ben and Cara");
		expect(groupTitle(group("g", "", [me, anna, ben, cara, dan, eve]), ME)).toBe("Anna, Ben, Cara and 2 others");
	});
});

describe("one inbox for one-to-one chats and groups", () => {
	it("shows <3 as typed in both kinds", () => {
		const items = toInboxItems({
			selfId: ME,
			directChats: [direct(anna, "&lt;3", "2026-12-10T10:00:00Z")],
			groups: [group("g1", "Crew", [me, anna], { content: "5 &gt; 4", timestamp: "2026-12-10T09:00:00Z", sender: cara })],
		});
		expect(items.map((i) => i.preview)).toEqual(["<3", "Cara: 5 > 4"]);
	});

	it("mixes both kinds, newest activity first", () => {
		const items = toInboxItems({
			selfId: ME,
			directChats: [direct(anna, "see you", "2026-12-10T10:00:00Z"), direct(ben, "gg", "2026-12-10T08:00:00Z")],
			groups: [group("g1", "Crew", [me, anna, ben], { content: "courts?", timestamp: "2026-12-10T09:00:00Z", sender: cara })],
		});
		expect(items.map((i) => i.title)).toEqual(["Anna Lee", "Crew", "Ben Cho"]);
		expect(items.map((i) => i.kind)).toEqual(["direct", "group", "direct"]);
	});

	it("gives each item what a row needs", () => {
		const [chat, crew] = toInboxItems({
			selfId: ME,
			directChats: [direct(anna, "see you", "2026-12-10T10:00:00Z", 2)],
			groups: [group("g1", "", [me, anna, ben], { content: "courts?", timestamp: "2026-12-10T09:00:00Z", sender: ben }, 3)],
		});
		expect(chat).toMatchObject({ kind: "direct", id: "a", key: "direct:a", title: "Anna Lee", unread: 2, preview: "see you", people: [anna] });
		expect(crew).toMatchObject({ kind: "group", id: "g1", key: "group:g1", title: "Anna and Ben", unread: 3, preview: "Ben: courts?", people: [anna, ben] });
	});

	it("says who sent a group's last message, or 'You' for your own", () => {
		const [mine] = toInboxItems({
			selfId: ME,
			directChats: [],
			groups: [group("g1", "Crew", [me, anna, ben], { content: "on my way", timestamp: "2026-12-10T09:00:00Z", sender: me })],
		});
		expect(mine.preview).toBe("You: on my way");
	});

	it("handles a new group with no messages and a sender whose account is gone", () => {
		const items = toInboxItems({
			selfId: ME,
			directChats: [],
			groups: [
				group("g1", "New", [me, anna, ben], null),
				group("g2", "Old", [me, anna, ben], { content: "bye", timestamp: "2026-12-10T09:00:00Z", sender: null }),
			],
		});
		const fresh = items.find((i) => i.id === "g1");
		expect(fresh.preview).toBe("Group created");
		expect(items.find((i) => i.id === "g2").preview).toBe("Unavailable user: bye");
	});

	it("shows a photo as a word, not a blank", () => {
		const [item] = toInboxItems({
			selfId: ME,
			directChats: [],
			groups: [group("g1", "Crew", [me, anna, ben], { kind: "photo", content: "", timestamp: "2026-12-10T09:00:00Z", sender: anna })],
		});
		expect(item.preview).toBe("Anna: Photo");
	});
});
