import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import CrashReportsSection from "./CrashReportsSection";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

const ok = (body) => ({ ok: true, json: async () => body });
const fail = (message, status = 500) => () => {
	throw Object.assign(new Error(message), { status, data: { message } });
};
const pageOf = (items, total = items.length) => ok({ items, total, page: 1, limit: 25 });

const serve = (routes) =>
	apiFetch.mockImplementation(async (url, opts) => {
		const key = `${opts?.method || "GET"} ${url.split("?")[0]}`;
		const answer = routes[key];
		if (!answer) throw new Error(`unexpected request ${key} (${url})`);
		return typeof answer === "function" ? answer(url, opts) : answer;
	});

const openCrash = {
	_id: "660000000000000000000301",
	message: "Cannot read properties of undefined",
	page: "/courts",
	source: "render",
	count: 40,
	status: "open",
	firstSeen: "2026-12-01T12:00:00Z",
	lastSeen: "2026-12-08T14:30:00Z",
};

const resolvedCrash = {
	_id: "660000000000000000000302",
	message: "Old tournament crash",
	page: "/tournaments",
	source: "window",
	count: 1,
	status: "resolved",
	firstSeen: "2026-12-02T12:00:00Z",
	lastSeen: "2026-12-03T12:00:00Z",
};

describe("CrashReportsSection", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		window.matchMedia = (query) => ({
			matches: false,
			media: query,
			addEventListener() {},
			removeEventListener() {},
		});
	});

	it("lists open crashes with plain columns, switches Open/Resolved chips, searches, and retries on list failure", async () => {
		serve({ "GET /api/error-reports/admin": fail("Server unavailable") });
		render(<CrashReportsSection />);

		expect(await screen.findByText("Could not load this list.")).toBeInTheDocument();

		serve({
			"GET /api/error-reports/admin": (url) =>
				url.includes("status=resolved") ? pageOf([resolvedCrash]) : pageOf([openCrash]),
		});
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));

		expect(await screen.findByText("Cannot read properties of undefined")).toBeInTheDocument();
		expect(screen.getByText("/courts")).toBeInTheDocument();
		expect(screen.getByText("Seen 40 times")).toBeInTheDocument();
		expect(screen.getByText("What went wrong")).toBeInTheDocument();
		expect(screen.getByText("Page")).toBeInTheDocument();
		expect(screen.getByText("Times seen")).toBeInTheDocument();
		expect(screen.getByText("Last seen")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Resolved" }));
		expect(await screen.findByText("Old tournament crash")).toBeInTheDocument();
		expect(screen.getByText("Seen 1 time")).toBeInTheDocument();
		expect(apiFetch.mock.calls.at(-1)[0]).toContain("status=resolved");

		fireEvent.change(screen.getByLabelText("Search crashes or pages"), { target: { value: "courts" } });
		await waitFor(() =>
			expect(apiFetch.mock.calls.some(([url]) => url.includes("q=courts"))).toBe(true)
		);
	});

	it("opens a Details dialog that loads the stack on demand, retries on load failure, and renders errors as plain text only", async () => {
		const htmlMessage = '<img src=x onerror="alert(1)"> failed';
		const htmlStack = 'Error: <script>alert(1)</script>\n    at CourtCard (https://site.test/app.js:12:4)';
		const xssCrash = { ...openCrash, message: htmlMessage };

		serve({
			"GET /api/error-reports/admin": pageOf([xssCrash]),
			[`GET /api/error-reports/admin/${xssCrash._id}`]: fail("Timeout"),
		});

		render(<CrashReportsSection />);
		const detailsBtn = await screen.findByRole("button", { name: /Details/i });
		expect(document.querySelector("img")).toBeNull();
		expect(screen.getByText(htmlMessage)).toBeInTheDocument();

		fireEvent.click(detailsBtn);
		const dialog = await screen.findByRole("dialog");
		expect(await within(dialog).findByText(/Could not load/i)).toBeInTheDocument();

		serve({
			"GET /api/error-reports/admin": pageOf([xssCrash]),
			[`GET /api/error-reports/admin/${xssCrash._id}`]: ok({ ...xssCrash, stack: htmlStack }),
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));

		expect(await within(dialog).findByText(/at CourtCard/)).toBeInTheDocument();
		expect(within(dialog).getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
		expect(document.querySelector("script")).toBeNull();
		expect(document.querySelector("img")).toBeNull();
	});

	it("marks an open report resolved, shows an error and allows retry if PATCH fails, and reopens a resolved report", async () => {
		let currentOpen = [openCrash];
		let currentResolved = [resolvedCrash];

		serve({
			"GET /api/error-reports/admin": (url) =>
				url.includes("status=resolved") ? pageOf(currentResolved) : pageOf(currentOpen),
			[`GET /api/error-reports/admin/${openCrash._id}`]: ok({ ...openCrash, stack: "Error: stack" }),
			[`PATCH /api/error-reports/admin/${openCrash._id}`]: fail("Database busy"),
		});

		render(<CrashReportsSection />);
		fireEvent.click(await screen.findByRole("button", { name: /Details/i }));
		const dialog = await screen.findByRole("dialog");
		await within(dialog).findByText("Error: stack");

		// First attempt fails -> error message shown, dialog stays open, retry allowed
		const resolveBtn = within(dialog).getByRole("button", { name: "Mark resolved" });
		fireEvent.click(resolveBtn);
		expect(await within(dialog).findByText(/Database busy|Could not update/i)).toBeInTheDocument();
		expect(resolveBtn).toBeEnabled();

		// Second attempt succeeds -> closes dialog and reloads list
		serve({
			"GET /api/error-reports/admin": (url) =>
				url.includes("status=resolved") ? pageOf(currentResolved) : pageOf(currentOpen),
			[`GET /api/error-reports/admin/${resolvedCrash._id}`]: ok({ ...resolvedCrash, stack: "Error: old" }),
			[`PATCH /api/error-reports/admin/${openCrash._id}`]: (_url, opts) => {
				expect(JSON.parse(opts.body)).toEqual({ status: "resolved" });
				currentOpen = [];
				currentResolved = [{ ...openCrash, status: "resolved" }, resolvedCrash];
				return ok({ ...openCrash, status: "resolved" });
			},
			[`PATCH /api/error-reports/admin/${resolvedCrash._id}`]: (_url, opts) => {
				expect(JSON.parse(opts.body)).toEqual({ status: "open" });
				return ok({ ...resolvedCrash, status: "open" });
			},
		});

		fireEvent.click(resolveBtn);
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
		expect(await screen.findByText("No open crash reports")).toBeInTheDocument();

		// Switch to Resolved and reopen one
		fireEvent.click(screen.getByRole("button", { name: "Resolved" }));
		const detailsBtns = await screen.findAllByRole("button", { name: /Details/i });
		fireEvent.click(detailsBtns[1]);
		const resolvedDialog = await screen.findByRole("dialog");
		await within(resolvedDialog).findByText("Error: old");
		fireEvent.click(within(resolvedDialog).getByRole("button", { name: "Reopen" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
		expect(apiFetch).toHaveBeenCalledWith(
			`/api/error-reports/admin/${resolvedCrash._id}`,
			expect.objectContaining({
				method: "PATCH",
				body: JSON.stringify({ status: "open" }),
			})
		);
	});
});
