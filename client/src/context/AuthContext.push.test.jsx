// This browser's notifications follow whoever is signed in on it.
import { act, render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn() } }));
vi.mock("../utils/socket", () => {
	const socket = { on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: () => socket, connect: () => socket };
	return { default: socket };
});

import apiFetch from "../utils/api";
import PushNotificationPrompt from "../components/PushNotificationPrompt";
import { AuthProvider, useAuth } from "./AuthContext";

const ANNA = { id: "anna", name: "Anna" };
const BEN = { id: "ben", name: "Ben" };
const ok = (body = {}) => ({ ok: true, status: 200, json: async () => body });

let browser; // the browser's one subscription, shared by every tab
let registered; // server side: endpoint -> account
let log;
let network;
let keyAnswer; // what the push service waits for when a subscription is made

const makeSubscription = (endpoint) => {
	const sub = {
		endpoint,
		toJSON: () => ({ endpoint, keys: {} }),
		unsubscribe: vi.fn(async () => {
			log.push(`drop ${endpoint}`);
			if (browser === sub) browser = null;
			return true;
		}),
	};
	return sub;
};

function Screen() {
	const { user, login, logout } = useAuth();
	return (
		<>
			<p>{user?.name || "Signed out"}</p>
			{user && <PushNotificationPrompt />}
			<button onClick={() => logout()}>Sign out</button>
			<button onClick={() => logout({ accountDeleted: true })}>Account deleted</button>
			<button onClick={() => login(ANNA, "token-anna", "refresh-anna")}>Anna signs in</button>
			<button onClick={() => login(BEN, "token-ben", "refresh-ben")}>Ben signs in</button>
		</>
	);
}

const store = (user) => {
	for (const key of ["user", "accessToken", "refreshToken"]) localStorage.removeItem(key);
	if (!user) return;
	localStorage.setItem("user", JSON.stringify(user));
	localStorage.setItem("accessToken", `token-${user.id}`);
	localStorage.setItem("refreshToken", `refresh-${user.id}`);
};
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const open = async (user) => {
	store(user);
	const page = render(<AuthProvider><Screen /></AuthProvider>);
	await settle();
	return page;
};
const click = async (name) => {
	act(() => screen.getByRole("button", { name }).click());
	await settle();
};
const inAnotherTab = async (user) => {
	store(user);
	act(() => { window.dispatchEvent(new StorageEvent("storage", { key: "user" })); });
	await settle();
};
/** Anna had turned notifications on here. */
const annaHasPush = () => {
	browser = makeSubscription("push-1");
	registered = { "push-1": "anna" };
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, "error").mockImplementation(() => {}); // jsdom can't open another page
	localStorage.clear();
	log = [];
	browser = null;
	registered = {};
	network = async () => {};
	keyAnswer = async () => {};
	let made = 1;
	const pushManager = {
		getSubscription: async () => browser,
		subscribe: async () => {
			await keyAnswer();
			return (browser ||= makeSubscription(`push-${++made}`));
		},
	};
	Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => ({ pushManager }), ready: Promise.resolve({ pushManager }) } });
	window.PushManager = class {};
	window.Notification = { permission: "granted", requestPermission: vi.fn() };
	apiFetch.mockReset().mockImplementation(async (url, options = {}) => {
		const me = localStorage.getItem("accessToken")?.replace("token-", "");
		const { endpoint, refreshToken, pushEndpoint } = options.body ? JSON.parse(options.body) : {};
		if (options.method) log.push(`${url} ${me || "nobody"}`);
		const answer = await network(url);
		if (answer) return answer;
		if (url === "/api/push/vapid-public-key") return ok({ publicKey: "BK391ZkQ" });
		if (url === "/api/push/status") return ok({ registered: registered[endpoint] === me });
		if (url === "/api/push/subscribe") registered[endpoint] = me;
		if (url === "/api/auth/logout" && refreshToken === `refresh-${registered[pushEndpoint]}`) delete registered[pushEndpoint];
		return ok();
	});
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	delete navigator.serviceWorker;
	delete window.PushManager;
	delete window.Notification;
	localStorage.clear();
});

describe("signing out", () => {
	it("stops this browser's notifications and tells the server, once", async () => {
		annaHasPush();
		await open(ANNA);
		log = [];
		await click("Sign out");
		expect(browser).toBeNull();
		expect(registered).toEqual({});
		expect(log.sort()).toEqual(["/api/auth/logout anna", "drop push-1"]);
		expect(screen.getByText("Signed out")).toBeInTheDocument();
	});

	it.each([
		["offline", async () => ({ ok: false, status: 0 })],
		["the server refuses", async () => { throw new Error("no"); }],
	])("still signs out and stops notifications here when %s", async (_name, fail) => {
		annaHasPush();
		await open(ANNA);
		apiFetch.mockImplementation(fail);
		await click("Sign out");
		expect(browser).toBeNull();
		expect(screen.getByText("Signed out")).toBeInTheDocument();
		expect(localStorage.getItem("accessToken")).toBeNull();
	});

	it("signs out at once and leaves the page within two seconds when nothing answers", async () => {
		annaHasPush();
		await open(ANNA);
		network = () => new Promise(() => {});
		browser.unsubscribe = () => new Promise(() => {});
		const page = { href: "/messages" };
		const realLocation = window.location;
		Object.defineProperty(window, "location", { configurable: true, value: page });
		act(() => screen.getByRole("button", { name: "Sign out" }).click());
		// Before anything has been answered, so a reload now finds nobody signed in.
		expect(["user", "accessToken", "refreshToken"].map((key) => localStorage.getItem(key))).toEqual([null, null, null]);
		expect(screen.getByText("Signed out")).toBeInTheDocument();
		await settle(2000);
		expect(page.href).toBe("/");
		Object.defineProperty(window, "location", { configurable: true, value: realLocation });
	});

	it("can't be undone by a tab opened while it is still finishing", async () => {
		annaHasPush();
		const page = await open(ANNA);
		network = () => new Promise(() => {});
		await click("Sign out");
		page.unmount();
		render(<AuthProvider><Screen /></AuthProvider>);
		await settle(5000);
		expect(screen.getByText("Signed out")).toBeInTheDocument();
		expect(browser).toBeNull();
		expect(log.filter((line) => line.startsWith("/api/push/subscribe"))).toEqual([]);
	});

	it("stops notifications here after the account is deleted, without asking the server", async () => {
		annaHasPush();
		await open(ANNA);
		log = [];
		await click("Account deleted");
		expect(log).toEqual(["drop push-1"]);
		expect(screen.getByText("Signed out")).toBeInTheDocument();
	});
});

describe("other tabs", () => {
	it("leaves the work to the tab that signed out", async () => {
		annaHasPush();
		await open(ANNA);
		log = [];
		browser = null; // that tab already dropped it
		await inAnotherTab(null);
		expect(log).toEqual([]);
	});

	it("never touches the subscription of an account that just signed in elsewhere", async () => {
		annaHasPush();
		await open(ANNA);
		browser = makeSubscription("push-ben");
		registered = { "push-ben": "ben" };
		log = [];
		await inAnotherTab(BEN);
		expect(browser?.endpoint).toBe("push-ben");
		expect(registered).toEqual({ "push-ben": "ben" });
		expect(log).toEqual([]);
	});
});

describe("opening the app", () => {
	it("cleans up a subscription left behind when nobody is signed in", async () => {
		annaHasPush();
		await open(null);
		expect(browser).toBeNull();
	});

	it("drops one left by another account, instead of showing that person's messages", async () => {
		annaHasPush();
		await open(BEN);
		expect(browser).toBeNull();
	});

	it("does nothing more for someone whose notifications already work", async () => {
		annaHasPush();
		await (await open(ANNA)).unmount();
		apiFetch.mockClear();
		log = [];
		await open(ANNA);
		expect(browser?.endpoint).toBe("push-1");
		expect(apiFetch.mock.calls.filter(([url]) => url.startsWith("/api/push"))).toEqual([]);
	});

	it("keeps the subscription when the server can't say whose it is", async () => {
		annaHasPush();
		network = async (url) => { if (url.startsWith("/api/push")) throw new Error("starting up"); };
		await open(ANNA);
		expect(browser?.endpoint).toBe("push-1");
	});
});

describe("another person on the same browser", () => {
	/** Anna's subscription is still here although Ben is signing in. */
	const annaLeftHers = async () => {
		annaHasPush();
		await (await open(ANNA)).unmount();
	};

	it.each([
		["the server can't be reached", async () => ({ ok: false, status: 0, json: async () => ({}) })],
		["the server never answers", () => new Promise(() => {})],
	])("ends the first person's subscription even when %s", async (_name, answer) => {
		await annaLeftHers();
		const hers = browser;
		network = answer;
		await open(BEN);
		expect(hers.unsubscribe).toHaveBeenCalled();
		expect(browser).toBeNull();
	});

	it("gives them a subscription of their own if they want one", async () => {
		localStorage.setItem("pushOn:ben", "1");
		await annaLeftHers();
		await open(BEN);
		expect(browser?.endpoint).toBe("push-2");
		expect(registered["push-2"]).toBe("ben");
	});

	it("still knows whose it was after ending it failed", async () => {
		annaHasPush();
		const hers = browser;
		await open(ANNA);
		hers.unsubscribe.mockRejectedValueOnce(new Error("busy"));
		await click("Sign out");
		expect(browser).toBe(hers);
		network = async () => ({ ok: false, status: 0, json: async () => ({}) });
		await click("Ben signs in");
		expect(browser).toBeNull();
	});
});

describe("turning notifications on", () => {
	const pushKeys = () => Object.keys(localStorage).filter((key) => key.startsWith("push"));
	/** Anna presses Enable, and the push service takes its time. */
	const annaPressesEnable = async () => {
		window.Notification = { permission: "default", requestPermission: async () => (window.Notification.permission = "granted") };
		await open(ANNA);
		await settle(3100);
		let finish;
		keyAnswer = () => new Promise((resolve) => { finish = resolve; });
		await click("Enable");
		keyAnswer = async () => {};
		return async () => { finish(); await settle(); };
	};

	it("remembers the choice and registers this browser", async () => {
		await (await annaPressesEnable())();
		expect(registered).toEqual({ "push-2": "anna" });
		expect(localStorage.getItem("pushOn:anna")).toBe("1");
	});

	it("registers nothing for someone who signed out before it finished", async () => {
		const finish = await annaPressesEnable();
		await click("Sign out");
		log = [];
		await finish();
		expect(browser).toBeNull();
		expect(registered).toEqual({});
		expect(pushKeys()).toEqual([]);
		expect(log).toEqual(["drop push-2"]);
	});

	it("doesn't turn them on for the next person", async () => {
		const finish = await annaPressesEnable();
		await inAnotherTab(BEN);
		await finish();
		expect(browser).toBeNull();
		expect(registered).toEqual({});
		expect(pushKeys()).toEqual([]);
	});

	it("leaves the next person's own subscription alone", async () => {
		const finish = await annaPressesEnable();
		localStorage.setItem("pushOn:ben", "1");
		await click("Sign out");
		await click("Ben signs in");
		expect(registered).toEqual({ "push-2": "ben" });
		await finish();
		expect(browser?.endpoint).toBe("push-2");
		expect(registered).toEqual({ "push-2": "ben" });
	});
});

describe("signing in again", () => {
	it("brings notifications back without asking for permission", async () => {
		annaHasPush();
		await open(ANNA);
		await click("Sign out");
		await click("Anna signs in");
		expect(browser).not.toBeNull();
		expect(registered).toEqual({ [browser.endpoint]: "anna" });
		expect(window.Notification.requestPermission).not.toHaveBeenCalled();
	});

	it("does not turn them on for someone else who never asked for them here", async () => {
		annaHasPush();
		await open(ANNA);
		await click("Sign out");
		await click("Ben signs in");
		expect(browser).toBeNull();
		expect(registered).toEqual({});
	});

	it("does not turn them on when permission was taken away meanwhile", async () => {
		annaHasPush();
		await open(ANNA);
		await click("Sign out");
		window.Notification.permission = "denied";
		await click("Anna signs in");
		expect(browser).toBeNull();
	});

	it("leaves nothing behind when someone signs out while notifications are being turned back on", async () => {
		annaHasPush();
		await open(ANNA);
		await click("Sign out");
		let answer;
		network = (url) => (url === "/api/push/vapid-public-key" ? new Promise((r) => { answer = r; }) : Promise.resolve());
		await click("Anna signs in");
		await click("Sign out");
		answer();
		await settle();
		expect(browser).toBeNull();
		expect(registered).toEqual({});
	});
});
