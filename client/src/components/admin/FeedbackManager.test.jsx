// client/src/components/admin/FeedbackManager.test.jsx
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import FeedbackManager from "./FeedbackManager";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({
	default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock("../../utils/socket", () => ({
	default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
}));

const ok = (body) => ({ ok: true, json: async () => body });
const fail = (message = "Server error", status = 500) => () => {
	throw Object.assign(new Error(message), { status, data: { message } });
};

const deferred = () => {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const setViewport = (phone) => {
	window.matchMedia = (query) => ({
		matches: phone ? query.includes("max-width") : false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
	});
};

const baseCounts = { total: 3, pending: 2, inProgress: 0, resolved: 1, dismissed: 0 };

const row1 = {
	_id: "fb_101",
	type: "feature",
	severity: "medium",
	title: "Add export to iCal",
	description: "Sync club matches with Google Calendar.",
	userName: "Dana Smash",
	userEmail: "dana@gmu.edu",
	pageUrl: "/tournaments",
	status: "pending",
	adminNotes: "",
	imageCount: 1,
	createdAt: "2026-12-01T14:00:00.000Z",
};

const row2 = {
	_id: "fb_102",
	type: "feedback",
	severity: "medium",
	title: "Court map clarity",
	description: "Show court numbers on the mobile layout.",
	userName: "Charlie Shuttler",
	userEmail: "charlie@gmu.edu",
	pageUrl: "/courts",
	status: "pending",
	adminNotes: "Checking layout",
	imageCount: 0,
	createdAt: "2026-12-02T14:00:00.000Z",
};

const rowResolved = {
	_id: "fb_103",
	type: "feature",
	severity: "medium",
	title: "Dark mode toggle",
	description: "Add dark mode to the profile page.",
	userName: "Sam Lee",
	userEmail: "sam@gmu.edu",
	pageUrl: "/profile",
	status: "resolved",
	adminNotes: "Shipped",
	imageCount: 0,
	createdAt: "2026-11-28T10:00:00.000Z",
};

const detailFor = {
	fb_101: {
		...row1,
		images: ["https://example.com/calendar.png"],
		user: { _id: "u1", name: "Dana Smash", email: "dana@gmu.edu" },
	},
	fb_102: {
		...row2,
		images: [],
		user: { _id: "u2", name: "Charlie Shuttler", email: "charlie@gmu.edu" },
	},
	fb_103: {
		...rowResolved,
		images: [],
		user: { _id: "u3", name: "Sam Lee", email: "sam@gmu.edu" },
	},
};

const serveDefault = (overrides = {}) => {
	apiFetch.mockImplementation(async (url, opts) => {
		const method = opts?.method || "GET";
		const path = url.split("?")[0];
		const key = `${method} ${path}`;
		if (overrides[key]) {
			const handler = overrides[key];
			return typeof handler === "function" ? handler(url, opts) : handler;
		}
		if (method === "GET" && path === "/api/feedback/admin") {
			const params = new URLSearchParams(url.split("?")[1]);
			const status = params.get("status");
			const rows = status === "resolved" ? [rowResolved] : status === "all" ? [row1, row2, rowResolved] : [row1, row2];
			return ok({ feedback: rows, total: rows.length, page: Number(params.get("page") || 1), limit: 25, counts: baseCounts });
		}
		if (method === "GET" && path.startsWith("/api/feedback/admin/")) {
			const id = path.split("/").pop();
			if (detailFor[id]) return ok({ feedback: detailFor[id] });
			throw Object.assign(new Error("Not found"), { status: 404 });
		}
		if (method === "PATCH" && path.startsWith("/api/feedback/admin/")) {
			const id = path.split("/").pop();
			const body = JSON.parse(opts.body);
			return ok({ success: true, feedback: { ...(detailFor[id] || { _id: id }), ...body } });
		}
		throw new Error(`Unexpected request: ${method} ${url}`);
	});
};

describe("FeedbackManager", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		setViewport(false);
		serveDefault();
	});

	it("defaults to Pending, renders split inbox without a dialog on desktop, and loads full details from GET /admin/:id", async () => {
		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);

		// Default filter is Pending and type chips show for feedback.
		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/feedback/admin?page=1&limit=25&type=feature%2Cfeedback&scope=feature%2Cfeedback&status=pending"
			);
		});

		const firstRow = await screen.findByRole("button", { name: /Add export to iCal/i });
		expect(firstRow).toHaveAttribute("aria-current", "true");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		// Status chips show counts and type chips are present.
		expect(screen.getByRole("button", { name: "Pending (2)" })).toHaveAttribute("aria-pressed", "true");
		expect(screen.getByRole("button", { name: "Resolved (1)" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Feature" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Feedback" })).toBeInTheDocument();

		// Detail pane loaded from GET /api/feedback/admin/fb_101 with pictures and metadata.
		expect(await screen.findByAltText("Screenshot 1")).toHaveAttribute("src", "https://example.com/calendar.png");
		expect(screen.getByText(/dana@gmu\.edu/)).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith("/api/feedback/admin/fb_101");

		// Clicking thumbnail opens MediaLightbox.
		fireEvent.click(screen.getByRole("button", { name: "Open picture 1" }));
		expect(await screen.findByRole("button", { name: "Close fullscreen gallery" })).toBeInTheDocument();
	});

	it("hides type chips on kind='errors' and scopes queries to bugs", async () => {
		render(<FeedbackManager kind="errors" promptDelete={vi.fn()} />);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/feedback/admin?page=1&limit=25&type=bug&scope=bug&status=pending"
			);
		});

		expect(screen.queryByRole("button", { name: "All Types" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Feature" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Feedback" })).not.toBeInTheDocument();
	});

	it("searches on the server, paginates, and resets to page 1 when searching", async () => {
		serveDefault({
			"GET /api/feedback/admin": (url) => {
				const params = new URLSearchParams(url.split("?")[1]);
				return ok({
					feedback: [row1],
					total: 40,
					page: Number(params.get("page") || 1),
					limit: 25,
					counts: { ...baseCounts, pending: 40, total: 40 },
				});
			},
		});

		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);
		await screen.findByText("1–25 of 40");

		fireEvent.click(screen.getByRole("button", { name: "Go to page 2" }));
		expect(await screen.findByText("26–40 of 40")).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText("Search title, description, or reporter"), {
			target: { value: "calendar" },
		});
		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("page=1&limit=25"));
			expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("q=calendar"));
		});
	});

	it("advances to the next report when a quick status button removes the selected report from the current filter", async () => {
		const onChanged = vi.fn();
		let pendingRows = [row1, row2];
		serveDefault({
			"GET /api/feedback/admin": () =>
				ok({ feedback: pendingRows, total: pendingRows.length, page: 1, limit: 25, counts: baseCounts }),
			"PATCH /api/feedback/admin/fb_101": (_url, opts) => {
				pendingRows = [row2];
				return ok({ success: true, feedback: { ...detailFor.fb_101, ...JSON.parse(opts.body) } });
			},
		});

		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} onChanged={onChanged} />);
		await screen.findByAltText("Screenshot 1");

		fireEvent.click(screen.getByRole("button", { name: "Resolve" }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/feedback/admin/fb_101",
				expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "resolved" }) })
			);
		});
		expect(onChanged).toHaveBeenCalled();

		// Automatically selected fb_102 and loaded its details.
		await waitFor(() => {
			expect(screen.getByRole("button", { name: /Court map clarity/i })).toHaveAttribute("aria-current", "true");
			expect(apiFetch).toHaveBeenCalledWith("/api/feedback/admin/fb_102");
		});
		expect(screen.queryByRole("button", { name: /Add export to iCal/i })).not.toBeInTheDocument();
	});

	it("shows Reopen on resolved reports and calls promptDelete on Delete", async () => {
		const promptDelete = vi.fn();
		render(<FeedbackManager kind="feedback" promptDelete={promptDelete} />);
		await screen.findByAltText("Screenshot 1");

		fireEvent.click(screen.getByRole("button", { name: "Resolved (1)" }));
		await screen.findByRole("button", { name: /Dark mode toggle/i });
		const reopenBtn = await screen.findByRole("button", { name: "Reopen" });
		expect(reopenBtn).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Delete report" }));
		expect(promptDelete).toHaveBeenCalledWith("feedback", "fb_103");
	});

	it("shows an error with Try again when details fail to load, and recovers on retry", async () => {
		serveDefault({
			"GET /api/feedback/admin/fb_101": fail("Database unavailable", 500),
		});

		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);
		expect(await screen.findByText("Could not load report details.")).toBeInTheDocument();

		serveDefault();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(await screen.findByAltText("Screenshot 1")).toBeInTheDocument();
	});

	it("never looks like an empty inbox when the list fails to load", async () => {
		apiFetch.mockImplementation(async () => {
			throw Object.assign(new Error("down"), { status: 500 });
		});

		render(<FeedbackManager kind="errors" promptDelete={vi.fn()} />);
		expect(await screen.findByText("Could not load the reports.")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
		expect(screen.queryByText(/No .*reports/i)).not.toBeInTheDocument();
	});

	it("drops a slow old list response so it does not replace a newer filter", async () => {
		const slowPending = deferred();
		serveDefault({
			"GET /api/feedback/admin": (url) => {
				if (url.includes("status=pending")) return slowPending.promise;
				return ok({ feedback: [rowResolved], total: 1, page: 1, limit: 25, counts: baseCounts });
			},
		});

		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);

		// Switch to Resolved before Pending finishes loading.
		fireEvent.click(screen.getByRole("button", { name: "Resolved" }));
		expect(await screen.findByRole("button", { name: /Dark mode toggle/i })).toBeInTheDocument();

		// Resolve the slow Pending response; Resolved list must remain visible.
		await act(async () => {
			slowPending.resolve(ok({ feedback: [row1, row2], total: 2, page: 1, limit: 25, counts: baseCounts }));
		});
		expect(screen.getByRole("button", { name: /Dark mode toggle/i })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Add export to iCal/i })).not.toBeInTheDocument();
	});

	it("drops a slow old detail response so it does not replace a newer selection", async () => {
		const slowFirst = deferred();
		serveDefault({
			"GET /api/feedback/admin/fb_101": () => slowFirst.promise,
		});

		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);
		const secondRow = await screen.findByRole("button", { name: /Court map clarity/i });

		// Select second report before first report's detail fetch finishes.
		fireEvent.click(secondRow);
		expect(await screen.findByText(/charlie@gmu\.edu/)).toBeInTheDocument();

		// Now resolve the slow first response; the second report must stay shown.
		await act(async () => {
			slowFirst.resolve(ok({ feedback: detailFor.fb_101 }));
		});
		expect(screen.getByText(/charlie@gmu\.edu/)).toBeInTheDocument();
		expect(screen.queryByAltText("Screenshot 1")).not.toBeInTheDocument();
	});

	it("supports In progress and Dismiss quick buttons", async () => {
		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);
		await screen.findByAltText("Screenshot 1");

		fireEvent.click(screen.getByRole("button", { name: "In progress" }));
		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/feedback/admin/fb_101",
				expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "in_progress" }) })
			);
		});

		// fb_102 is now selected; test Dismiss on it.
		await screen.findByText(/charlie@gmu\.edu/);
		fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/feedback/admin/fb_102",
				expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "dismissed" }) })
			);
		});
	});

	it("keeps unsaved admin notes when the list refreshes in the background", async () => {
		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);
		const notesInput = await screen.findByLabelText("Admin notes");

		fireEvent.change(notesInput, { target: { value: "Investigating calendar timezone bug" } });
		expect(notesInput).toHaveValue("Investigating calendar timezone bug");

		// Trigger a background list refresh via socket event.
		const createdHandler = socket.on.mock.calls.find(([ev]) => ev === "feedbackCreated")?.[1];
		expect(createdHandler).toBeTypeOf("function");
		await act(async () => {
			createdHandler({ _id: "fb_999", type: "feature", title: "New item", imageCount: 0 });
		});

		await waitFor(() => {
			const listCalls = apiFetch.mock.calls.filter(([u]) => u.startsWith("/api/feedback/admin?"));
			expect(listCalls.length).toBeGreaterThanOrEqual(2);
		});

		// Unsaved notes remain untouched.
		expect(screen.getByLabelText("Admin notes")).toHaveValue("Investigating calendar timezone bug");

		// Saving notes sends PATCH and preserves the saved value.
		fireEvent.click(screen.getByRole("button", { name: "Save notes" }));
		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/feedback/admin/fb_101",
				expect.objectContaining({
					method: "PATCH",
					body: JSON.stringify({ adminNotes: "Investigating calendar timezone bug" }),
				})
			);
		});
	});

	it("opens full-screen details with a Back button on phone when a row is tapped", async () => {
		setViewport(true);
		render(<FeedbackManager kind="feedback" promptDelete={vi.fn()} />);

		const firstRow = await screen.findByRole("button", { name: /Add export to iCal/i });
		// Phone starts on the list with no details dialog open.
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		fireEvent.click(firstRow);
		const dialog = await screen.findByRole("dialog", { name: "Report details" });
		expect(within(dialog).getByRole("button", { name: "Back" })).toBeInTheDocument();
		expect(await within(dialog).findByAltText("Screenshot 1")).toBeInTheDocument();

		fireEvent.click(within(dialog).getByRole("button", { name: "Back" }));
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		});
	});
});
