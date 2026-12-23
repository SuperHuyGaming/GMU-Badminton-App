import { describe, it, expect } from "vitest";
import { mergeMessage } from "./chatState";
import { mergeServerAndLiveMessages } from "../components/messages/messageUtils";

describe("mergeMessage", () => {
	const selfId = "me";
	const partner = { _id: "alice", name: "Alice" };
	const me = { _id: selfId, name: "Me" };

	it("replaces only a sending bubble, never an older failed bubble with the same text", () => {
		const failedOld = {
			_id: "temp-1",
			sender: me,
			receiver: partner,
			content: "On my way",
			status: "failed",
			timestamp: "2026-12-10T10:00:00Z",
		};
		const partnerReply = {
			_id: "msg-partner-1",
			sender: partner,
			receiver: me,
			content: "Where are you?",
			timestamp: "2026-12-10T10:01:00Z",
		};
		const sendingNew = {
			_id: "temp-2",
			sender: me,
			receiver: partner,
			content: "On my way",
			status: "sending",
			timestamp: "2026-12-10T10:02:00Z",
		};
		const arriving = {
			_id: "msg-real-2",
			sender: me,
			receiver: partner,
			content: "On my way",
			timestamp: "2026-12-10T10:02:01Z",
		};

		const merged = mergeMessage([failedOld, partnerReply, sendingNew], arriving, { selfId });
		expect(merged.map((m) => m._id)).toEqual(["temp-1", "msg-partner-1", "msg-real-2"]);
		expect(merged[0].status).toBe("failed");
	});

	it("does not replace a failed bubble when no sending bubble exists", () => {
		const failedOld = {
			_id: "temp-1",
			sender: me,
			receiver: partner,
			content: "On my way",
			status: "failed",
			timestamp: "2026-12-10T10:00:00Z",
		};
		const arriving = {
			_id: "msg-other-device",
			sender: me,
			receiver: partner,
			content: "On my way",
			timestamp: "2026-12-10T10:05:00Z",
		};

		const merged = mergeMessage([failedOld], arriving, { selfId });
		expect(merged.map((m) => m._id)).toEqual(["temp-1", "msg-other-device"]);
	});

	it("matches HTML-escaped < and > text so 'I <3 badminton' is never shown twice", () => {
		const sending = {
			_id: "temp-heart",
			sender: me,
			receiver: partner,
			content: "I <3 badminton",
			status: "sending",
			timestamp: "2026-12-10T10:00:00Z",
		};
		const arriving = {
			_id: "msg-heart",
			sender: me,
			receiver: partner,
			content: "I &lt;3 badminton",
			timestamp: "2026-12-10T10:00:01Z",
		};

		const merged = mergeMessage([sending], arriving, { selfId });
		expect(merged).toHaveLength(1);
		expect(merged[0]._id).toBe("msg-heart");
	});
});

describe("the same words sent twice", () => {
	const me = { _id: "me" };
	const at = "2026-12-10T10:00:00Z";
	const bubble = (n, status) => ({ _id: `temp-${n}`, clientMessageId: `id-${n}`, sender: me, content: "ok", status, timestamp: at });
	const saved = { _id: "saved-1", clientMessageId: "id-1", sender: me, content: "ok", timestamp: at };

	it("keeps the second one when a load brings only the first", () => {
		const list = mergeServerAndLiveMessages([saved], [], [bubble(1, "sending"), bubble(2, "sending")], "me");
		expect(list.map((m) => m._id)).toEqual(["saved-1", "temp-2"]);
	});

	it("does not let a copy sent from another device replace a bubble here", () => {
		expect(mergeMessage([bubble(2, "sending")], saved, { selfId: "me" }).map((m) => m._id)).toEqual(["temp-2", "saved-1"]);
	});

	it("still matches by text when the server sends no id", () => {
		const old = { ...saved, clientMessageId: undefined };
		expect(mergeMessage([bubble(1, "sending")], old, { selfId: "me" }).map((m) => m._id)).toEqual(["saved-1"]);
	});
});
