import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import vm from "node:vm";
import { describe, it, expect, vi } from "vitest";

const SW_PATH = path.resolve(process.cwd(), "public/sw-push.js");
const SW_SOURCE = fs.readFileSync(SW_PATH, "utf8");
const ORIGIN = "https://badminton.gmu.edu";

function loadServiceWorker({ windowClients = [], openWindow = vi.fn().mockResolvedValue(null), showNotification = vi.fn().mockResolvedValue(undefined) } = {}) {
	const listeners = {};
	const matchAll = vi.fn().mockResolvedValue(windowClients);
	const sandbox = {
		URL,
		self: null,
		location: { origin: ORIGIN, href: `${ORIGIN}/sw-push.js` },
		registration: { showNotification },
		clients: { matchAll, openWindow },
		addEventListener: (type, fn) => {
			listeners[type] = fn;
		},
	};
	sandbox.self = sandbox;
	vm.runInNewContext(SW_SOURCE, sandbox, { filename: "sw-push.js" });

	const trigger = async (type, event) => {
		let pending;
		const wrapped = {
			...event,
			waitUntil: (p) => {
				pending = p;
			},
		};
		listeners[type](wrapped);
		await pending;
	};

	return { trigger, matchAll, openWindow, showNotification };
}

describe("sw-push.js push and notificationclick handlers", () => {
	it("omits tag when notification payload has no tag so unrelated notifications do not replace each other", async () => {
		const { trigger, showNotification } = loadServiceWorker();
		await trigger("push", {
			data: {
				json: () => ({ title: "Court alert", body: "Bob is at the gym", url: "/" }),
			},
		});

		expect(showNotification).toHaveBeenCalledTimes(1);
		const [, options] = showNotification.mock.calls[0];
		expect(options.tag).toBeUndefined();
		expect(options.renotify).toBeUndefined();
	});

	it("keeps distinct per-sender tags when provided", async () => {
		const { trigger, showNotification } = loadServiceWorker();
		await trigger("push", {
			data: { json: () => ({ title: "New message from Alice", body: "Hi", url: "/messages?userId=alice", tag: "dm-alice" }) },
		});
		await trigger("push", {
			data: { json: () => ({ title: "New message from Bob", body: "Yo", url: "/messages?userId=bob", tag: "dm-bob" }) },
		});

		expect(showNotification.mock.calls[0][1].tag).toBe("dm-alice");
		expect(showNotification.mock.calls[0][1].renotify).toBe(true);
		expect(showNotification.mock.calls[1][1].tag).toBe("dm-bob");
		expect(showNotification.mock.calls[1][1].renotify).toBe(true);
	});

	it("focuses an open tab only on an exact address match, not a prefix/substring match", async () => {
		const tab = {
			url: `${ORIGIN}/community?postId=1234`,
			focus: vi.fn().mockResolvedValue(undefined),
			navigate: vi.fn().mockImplementation(async function (url) {
				this.url = url;
				return this;
			}),
		};
		const { trigger, openWindow } = loadServiceWorker({ windowClients: [tab] });

		await trigger("notificationclick", {
			notification: { close: vi.fn(), data: { url: "/community?postId=123" } },
		});

		expect(tab.navigate).toHaveBeenCalledWith(`${ORIGIN}/community?postId=123`);
		expect(tab.focus).toHaveBeenCalledTimes(1);
		expect(openWindow).not.toHaveBeenCalled();
	});

	it("navigates an open tab away from /messages?group=abc when tapping a '/' notification", async () => {
		const tab = {
			url: `${ORIGIN}/messages?group=abc`,
			focus: vi.fn().mockResolvedValue(undefined),
			navigate: vi.fn().mockImplementation(async function (url) {
				this.url = url;
				return this;
			}),
		};
		const { trigger, openWindow } = loadServiceWorker({ windowClients: [tab] });

		await trigger("notificationclick", {
			notification: { close: vi.fn(), data: { url: "/" } },
		});

		expect(tab.navigate).toHaveBeenCalledWith(`${ORIGIN}/`);
		expect(tab.focus).toHaveBeenCalledTimes(1);
		expect(openWindow).not.toHaveBeenCalled();
	});

	it("focuses an already-matching tab without reloading via navigate()", async () => {
		const tab = {
			url: `${ORIGIN}/messages?userId=alice`,
			focus: vi.fn().mockResolvedValue(undefined),
			navigate: vi.fn(),
		};
		const { trigger, openWindow } = loadServiceWorker({ windowClients: [tab] });

		await trigger("notificationclick", {
			notification: { close: vi.fn(), data: { url: "/messages?userId=alice" } },
		});

		expect(tab.focus).toHaveBeenCalledTimes(1);
		expect(tab.navigate).not.toHaveBeenCalled();
		expect(openWindow).not.toHaveBeenCalled();
	});

	it("opens a new window when navigate() is unavailable on the existing tab", async () => {
		const tabWithoutNavigate = {
			url: `${ORIGIN}/messages?group=abc`,
			focus: vi.fn().mockResolvedValue(undefined),
		};
		const { trigger, openWindow } = loadServiceWorker({ windowClients: [tabWithoutNavigate] });

		await trigger("notificationclick", {
			notification: { close: vi.fn(), data: { url: "/messages?userId=alice" } },
		});

		expect(tabWithoutNavigate.focus).not.toHaveBeenCalled();
		expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/messages?userId=alice`);
	});

	it("falls back to openWindow when navigate() rejects or returns null", async () => {
		const rejectingTab = {
			url: `${ORIGIN}/community`,
			focus: vi.fn(),
			navigate: vi.fn().mockRejectedValue(new Error("navigate not allowed")),
		};
		const sw1 = loadServiceWorker({ windowClients: [rejectingTab] });
		await sw1.trigger("notificationclick", {
			notification: { close: vi.fn(), data: { url: "/messages?userId=alice" } },
		});
		expect(sw1.openWindow).toHaveBeenCalledWith(`${ORIGIN}/messages?userId=alice`);

		const nullNavTab = {
			url: `${ORIGIN}/community`,
			focus: vi.fn(),
			navigate: vi.fn().mockResolvedValue(null),
		};
		const sw2 = loadServiceWorker({ windowClients: [nullNavTab] });
		await sw2.trigger("notificationclick", {
			notification: { close: vi.fn(), data: { url: "/messages?userId=bob" } },
		});
		expect(sw2.openWindow).toHaveBeenCalledWith(`${ORIGIN}/messages?userId=bob`);
	});

	it("never opens cross-site or non-http addresses", async () => {
		for (const badUrl of [
			"https://evil.example/phish",
			"//evil.example/phish",
			"/\\evil.example/phish",
			"javascript:alert(1)",
		]) {
			const tab = {
				url: `${ORIGIN}/community`,
				focus: vi.fn().mockResolvedValue(undefined),
				navigate: vi.fn().mockResolvedValue(undefined),
			};
			const { trigger, openWindow } = loadServiceWorker({ windowClients: [tab] });

			await trigger("notificationclick", {
				notification: { close: vi.fn(), data: { url: badUrl } },
			});

			expect(tab.navigate).not.toHaveBeenCalled();
			expect(tab.focus).not.toHaveBeenCalled();
			expect(openWindow).not.toHaveBeenCalled();
		}
	});
});
