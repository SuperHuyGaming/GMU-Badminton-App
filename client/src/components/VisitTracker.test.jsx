import { render, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import VisitTracker from "./VisitTracker";
import { useAuth } from "../context/AuthContext";

vi.mock("../context/AuthContext", () => ({
	useAuth: vi.fn(),
}));

const PROD_HOST = "gmubadmintonschedule.bentruong.dev";
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function setHostname(hostname) {
	Object.defineProperty(window, "location", {
		configurable: true,
		value: { ...window.location, hostname },
	});
}

function setWebdriver(value) {
	Object.defineProperty(navigator, "webdriver", {
		configurable: true,
		value,
	});
}

function setVisibility(state) {
	Object.defineProperty(document, "visibilityState", {
		configurable: true,
		value: state,
	});
	document.dispatchEvent(new Event("visibilitychange"));
}

describe("VisitTracker", () => {
	const originalLocation = window.location;
	let fetchSpy;
	let activeListeners;
	let addEventSpy;
	let removeEventSpy;

	function dispatchTrustedEvent(type) {
		const handlers = Array.from(activeListeners.get(type) || []);
		for (const handler of handlers) {
			handler({ type, isTrusted: true });
		}
	}

	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		activeListeners = new Map();
		const realAdd = window.addEventListener.bind(window);
		const realRemove = window.removeEventListener.bind(window);
		addEventSpy = vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
			if (!activeListeners.has(type)) activeListeners.set(type, new Set());
			activeListeners.get(type).add(listener);
			return realAdd(type, listener, options);
		});
		removeEventSpy = vi.spyOn(window, "removeEventListener").mockImplementation((type, listener, options) => {
			activeListeners.get(type)?.delete(listener);
			return realRemove(type, listener, options);
		});
		localStorage.clear();
		setHostname(PROD_HOST);
		setWebdriver(false);
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "visible",
		});
		useAuth.mockReturnValue({ user: null, loading: false });
		fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 204 });
		globalThis.fetch = fetchSpy;
	});

	afterEach(() => {
		addEventSpy?.mockRestore();
		removeEventSpy?.mockRestore();
		vi.restoreAllMocks();
		vi.useRealTimers();
		Object.defineProperty(window, "location", {
			configurable: true,
			value: originalLocation,
		});
		setWebdriver(false);
	});

	it("renders null", () => {
		const { container } = render(<VisitTracker />);
		expect(container).toBeEmptyDOMElement();
	});

	it("does not ping on non-production hostnames", () => {
		setHostname("localhost");
		render(<VisitTracker />);
		dispatchTrustedEvent("pointerdown");
		act(() => {
			vi.advanceTimersByTime(10000);
		});
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("does not ping when navigator.webdriver is true", () => {
		setWebdriver(true);
		render(<VisitTracker />);
		dispatchTrustedEvent("pointerdown");
		act(() => {
			vi.advanceTimersByTime(10000);
		});
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("waits for auth to finish loading before tracking", () => {
		useAuth.mockReturnValue({ user: null, loading: true });
		const { rerender } = render(<VisitTracker />);
		dispatchTrustedEvent("pointerdown");
		act(() => {
			vi.advanceTimersByTime(10000);
		});
		expect(fetchSpy).not.toHaveBeenCalled();

		useAuth.mockReturnValue({ user: null, loading: false });
		rerender(<VisitTracker />);
		dispatchTrustedEvent("keydown");
		act(() => {
			vi.advanceTimersByTime(5000);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it("ignores untrusted synthetic events and waits for both a trusted event and 5s visible time", () => {
		render(<VisitTracker />);

		// Untrusted event does not count
		window.dispatchEvent(new Event("scroll"));
		act(() => {
			vi.advanceTimersByTime(6000);
		});
		expect(fetchSpy).not.toHaveBeenCalled();

		// Trusted event after 5s visible time triggers immediate ping
		dispatchTrustedEvent("scroll");
		expect(fetchSpy).toHaveBeenCalledTimes(1);

		const [url, options] = fetchSpy.mock.calls[0];
		expect(url).toMatch(/\/api\/visits$/);
		expect(options.method).toBe("POST");
		const parsed = JSON.parse(options.body);
		expect(parsed.visitor).toMatch(UUID_V4_RE);
	});

	it("pings every 30s while visible, pauses when hidden, and stops on unmount", () => {
		const { unmount } = render(<VisitTracker />);
		dispatchTrustedEvent("pointerdown");

		// Not yet 5s
		act(() => {
			vi.advanceTimersByTime(4999);
		});
		expect(fetchSpy).not.toHaveBeenCalled();

		// Hits 5s -> initial ping
		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(1);

		// 30s later -> second ping
		act(() => {
			vi.advanceTimersByTime(30000);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(2);

		// Hide tab -> no pings while hidden
		act(() => {
			setVisibility("hidden");
			vi.advanceTimersByTime(90000);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(2);

		// Return to visible after >=30s -> pings immediately and resumes 30s cadence
		act(() => {
			setVisibility("visible");
		});
		expect(fetchSpy).toHaveBeenCalledTimes(3);

		// Unmount stops future pings
		unmount();
		act(() => {
			vi.advanceTimersByTime(60000);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(3);
	});

	it("keeps a single in-memory visitor ID when localStorage throws", () => {
		const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new Error("QuotaExceededError");
		});
		const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("QuotaExceededError");
		});

		render(<VisitTracker />);
		dispatchTrustedEvent("wheel");
		act(() => {
			vi.advanceTimersByTime(5000);
		});
		act(() => {
			vi.advanceTimersByTime(30000);
		});

		expect(fetchSpy).toHaveBeenCalledTimes(2);
		const firstId = JSON.parse(fetchSpy.mock.calls[0][1].body).visitor;
		const secondId = JSON.parse(fetchSpy.mock.calls[1][1].body).visitor;
		expect(firstId).toMatch(UUID_V4_RE);
		expect(secondId).toBe(firstId);

		getSpy.mockRestore();
		setSpy.mockRestore();
	});

	it("opts out admin browsers with one authenticated deletion ping and never pings again even signed out", () => {
		const existingId = "11111111-1111-4111-a111-111111111111";
		localStorage.setItem("mbc-visitor-id", existingId);
		localStorage.setItem("accessToken", "admin-jwt-token");
		useAuth.mockReturnValue({ user: { id: "a1", role: "admin" }, loading: false });

		const { unmount } = render(<VisitTracker />);

		expect(fetchSpy).toHaveBeenCalledTimes(1);
		const [, options] = fetchSpy.mock.calls[0];
		expect(options.headers.Authorization).toBe("Bearer admin-jwt-token");
		expect(JSON.parse(options.body)).toEqual({ visitor: existingId });
		expect(localStorage.getItem("mbc-no-count")).toBe("1");

		// No subsequent pings while still mounted
		dispatchTrustedEvent("pointerdown");
		act(() => {
			vi.advanceTimersByTime(60000);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(1);

		// Remount signed out: flag prevents any future pings
		unmount();
		fetchSpy.mockClear();
		localStorage.removeItem("accessToken");
		useAuth.mockReturnValue({ user: null, loading: false });

		render(<VisitTracker />);
		dispatchTrustedEvent("touchstart");
		act(() => {
			vi.advanceTimersByTime(60000);
		});
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("silently ignores fetch rejections", () => {
		fetchSpy.mockRejectedValue(new Error("Network error"));
		render(<VisitTracker />);
		dispatchTrustedEvent("pointerdown");
		expect(() => {
			act(() => {
				vi.advanceTimersByTime(5000);
			});
		}).not.toThrow();
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});
});
