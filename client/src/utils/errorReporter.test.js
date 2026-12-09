import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { reportError, installErrorReporter, resetErrorReporter } from "./errorReporter";

describe("errorReporter", () => {
	let fetchMock;

	beforeEach(() => {
		fetchMock = vi.fn(() => Promise.resolve({ ok: true, status: 204 }));
		vi.stubGlobal("fetch", fetchMock);
		vi.unstubAllEnvs();
		window.history.replaceState({}, "", "/courts?secret=1#hash");
		resetErrorReporter();
	});

	afterEach(() => {
		resetErrorReporter();
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it("does nothing in test/dev unless explicitly enabled", () => {
		reportError({ error: new Error("Silent in test"), source: "render" });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("sends a plain keepalive POST with no auth header and builds URL from VITE_API_URL", () => {
		vi.stubEnv("VITE_API_URL", "api.example.com/");
		resetErrorReporter({ enabled: true });

		const err = new Error("Boom on courts");
		reportError({ error: err, source: "render" });

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, options] = fetchMock.mock.calls[0];
		expect(url).toBe("https://api.example.com/api/error-reports");
		expect(options.method).toBe("POST");
		expect(options.keepalive).toBe(true);
		expect(options.headers).toEqual({ "Content-Type": "application/json" });
		expect(options.headers.Authorization).toBeUndefined();

		const body = JSON.parse(options.body);
		expect(body).toMatchObject({
			message: "Boom on courts",
			page: "/courts",
			source: "render",
		});
		expect(typeof body.stack).toBe("string");
	});

	it("sends the same error only once per page load and caps total reports at 5", () => {
		resetErrorReporter({ enabled: true });

		const dup = new Error("Same crash");
		reportError({ error: dup, source: "render" });
		reportError({ error: dup, source: "render" });
		expect(fetchMock).toHaveBeenCalledTimes(1);

		for (let i = 2; i <= 8; i++) {
			reportError({ error: new Error(`Distinct crash ${i}`), source: "window" });
		}
		expect(fetchMock).toHaveBeenCalledTimes(5);
	});

	it("never throws and never reports its own fetch failure", async () => {
		resetErrorReporter({ enabled: true });

		fetchMock.mockImplementationOnce(() => Promise.reject(new Error("Network down")));
		expect(() => reportError({ error: new Error("First crash"), source: "window" })).not.toThrow();

		fetchMock.mockImplementationOnce(() => {
			throw new Error("Sync fetch crash");
		});
		expect(() => reportError({ error: new Error("Second crash"), source: "window" })).not.toThrow();

		// Malformed / throwing error objects never throw
		const hostile = {
			get message() {
				throw new Error("Hostile getter");
			},
		};
		expect(() => reportError({ error: hostile, source: "window" })).not.toThrow();
		expect(() => reportError({ error: null, source: "window" })).not.toThrow();

		// Let any microtasks settle without unhandled rejections
		await new Promise((r) => setTimeout(r, 0));
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("ignores ResizeObserver, Script error, AbortError, browser-extension URLs, and chunk load failures", () => {
		resetErrorReporter({ enabled: true });

		const abortErr = new Error("The user aborted a request.");
		abortErr.name = "AbortError";

		const extErr = new Error("Extension oops");
		extErr.stack = "Error: Extension oops\n    at inject (chrome-extension://abcdef/content.js:1:1)";

		const mozErr = new Error("Firefox extension");
		mozErr.stack = "fn@moz-extension://1234/script.js:10:2";

		const chunkErr = new Error("Loading chunk 42 failed.");
		chunkErr.name = "ChunkLoadError";

		const noisyErrors = [
			new Error("ResizeObserver loop completed with undelivered notifications."),
			new Error("ResizeObserver loop limit exceeded"),
			new Error("Script error."),
			abortErr,
			extErr,
			mozErr,
			chunkErr,
			new Error("Failed to fetch dynamically imported module: https://site.test/assets/Admin-abc.js"),
			new Error("Importing a module script failed."),
			new Error("error loading dynamically imported module: https://site.test/assets/Feed-123.js"),
			new Error("Unable to preload CSS for /assets/style.css"),
		];

		for (const err of noisyErrors) {
			reportError({ error: err, source: "window" });
		}
		expect(fetchMock).not.toHaveBeenCalled();

		// Ignored noise must not consume the 5-per-page-load cap
		for (let i = 1; i <= 5; i++) {
			reportError({ error: new Error(`Real crash ${i}`), source: "window" });
		}
		expect(fetchMock).toHaveBeenCalledTimes(5);
	});

	it("installs window error and unhandledrejection listeners and is safe to call twice", () => {
		resetErrorReporter({ enabled: true });
		const addSpy = vi.spyOn(window, "addEventListener");
		installErrorReporter();
		installErrorReporter();
		expect(addSpy).toHaveBeenCalledTimes(2);
		addSpy.mockRestore();

		const errEvent = Object.assign(new Event("error"), {
			message: "Uncaught window failure",
			error: new Error("Uncaught window failure"),
			filename: "https://site.test/assets/app.js",
		});
		window.dispatchEvent(errEvent);

		// Browser extension filename should be ignored
		const extEvent = Object.assign(new Event("error"), {
			message: "Something weird",
			filename: "chrome-extension://xyz/injected.js",
		});
		window.dispatchEvent(extEvent);

		const rejectionEvent = Object.assign(new Event("unhandledrejection"), {
			reason: new Error("Unhandled promise boom"),
		});
		window.dispatchEvent(rejectionEvent);

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
			message: "Uncaught window failure",
			source: "window",
		});
		expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
			message: "Unhandled promise boom",
			source: "promise",
		});
	});
});
