// This browser's notifications follow whoever is signed in on it.
import { act, render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn() } }));

import apiFetch from "../utils/api";
import { AuthProvider, useAuth } from "./AuthContext";

const ANNA = { id: "anna", name: "Anna" };
const BEN = { id: "ben", name: "Ben" };
const ok = (body = {}) => ({ ok: true, status: 200, json: async () => body });

let browser; // the browser's one subscription, shared by every tab
let registered; // server side: endpoint -> account
let log;
let network;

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
	let made = 1;
	const pushManager = {
		getSubscription: async () => browser,
		subscribe: async () => (browser = makeSubscription(`push-${++made}`)),
	};
	Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => ({ pushManager }) } });
	window.PushManager = class {};
	window.Notification = { permission: "granted", requestPermission: vi.fn() };
	apiFetch.mockReset().mockImplementation(async (url, options = {}) => {
		await network(url);
		const me = localStorage.getItem("accessToken")?.replace("token-", "");
		const { endpoint } = options.body ? JSON.parse(options.body) : {};
		if (url === "/api/push/vapid-public-key") return ok({ publicKey: "BK391ZkQ" });
		if (url === "/api/push/status") return ok({ registered: registered[endpoint] === me });
		if (url === "/api/push/subscribe") registered[endpoint] = me;
		if (url === "/api/push/unsubscribe" && registered[endpoint] === me) delete registered[endpoint];
		if (options.method) log.push(`${url} ${me || "nobody"}`);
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
	it("stops this browser's notifications while the session still works, then ends the session", async () => {
		annaHasPush();
		await open(ANNA);
		log = [];
		await click("Sign out");
		expect(browser).toBeNull();
		expect(registered).toEqual({});
		expect(log).toContain("/api/push/unsubscribe anna");
		expect(log.indexOf("/api/push/unsubscribe anna")).toBeLessThan(log.indexOf("/api/auth/logout anna"));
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

	it("does not wait long for a server or a browser that never answers", async () => {
		annaHasPush();
		await open(ANNA);
		network = () => new Promise(() => {});
		browser.unsubscribe = () => new Promise(() => {});
		await click("Sign out");
		await settle(8000);
		expect(screen.getByText("Signed out")).toBeInTheDocument();
		expect(localStorage.getItem("user")).toBeNull();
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
