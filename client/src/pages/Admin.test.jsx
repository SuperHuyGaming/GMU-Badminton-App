import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Admin from "./Admin";
import apiFetch from "../utils/api";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("../components/admin/FeedbackManager", () => ({ default: ({ kind }) => <div>reports: {kind}</div> }));
vi.mock("../components/admin/VisitorStats", () => ({ default: () => <div data-testid="visitor-stats" /> }));
vi.mock("./admin/TournamentApprovals", () => ({ default: () => <div>tournament approvals page</div> }));

const ok = (body) => ({ ok: true, json: async () => body });
// apiFetch throws when the server refuses.
const fail = (message, status = 500) => () => {
	throw Object.assign(new Error(message), { status, data: { message } });
};
const summary = { tournaments: 0, moderation: 3, reportedMessages: 0, feedback: 2, errors: 0 };
const sam = { _id: "u2", name: "Sam Lee", email: "sam@gmu.edu", role: "user", createdAt: "2026-11-02T12:00:00Z" };
const pageOf = (items, total = items.length) => ok({ items, total, page: 1, limit: 25 });

// Answers "METHOD /path" (query string ignored) from `routes`.
const serve = (routes) =>
	apiFetch.mockImplementation(async (url, opts) => {
		const answer = { "GET /api/admin/summary": ok(summary), ...routes }[`${opts?.method || "GET"} ${url.split("?")[0]}`];
		if (!answer) throw new Error(`unexpected request ${url}`);
		return typeof answer === "function" ? answer(url) : answer;
	});

const open = (path) =>
	render(
		<MemoryRouter initialEntries={[path]}>
			<Routes>
				<Route path="/admin" element={<Admin />} />
				<Route path="/admin/:section" element={<Admin />} />
			</Routes>
		</MemoryRouter>
	);

const urls = () => apiFetch.mock.calls.map(([url]) => url);

describe("Admin", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		window.matchMedia = (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} });
	});

	it("shows an error, not zeros, when the counts can't be loaded", async () => {
		serve({ "GET /api/admin/summary": fail("down") });
		open("/admin");
		expect(await screen.findByText("Could not load what needs review.")).toBeInTheDocument();
		expect(screen.queryByText("Needs review")).not.toBeInTheDocument();
	});

	it("opens on the overview: visitors, and what needs review, without loading any list", async () => {
		serve({});
		open("/admin");
		expect(screen.getByTestId("visitor-stats")).toBeInTheDocument();
		const region = await screen.findByRole("region", { name: "Needs review" });
		await waitFor(() => expect(within(region).getByRole("link", { name: "3 Moderation queue" })).toHaveAttribute("href", "/admin/moderation"));
		expect(urls()).toEqual(["/api/admin/summary"]);
	});

	it.each([
		["tournaments", "tournament approvals page"],
		["feedback", "reports: feedback"],
		["errors", "reports: errors"],
	])("opens /admin/%s", async (id, text) => {
		serve({});
		open(`/admin/${id}`);
		expect(await screen.findByText(text)).toBeInTheDocument();
	});

	it("searches users on the server and goes back to page 1", async () => {
		serve({ "GET /api/admin/users": (url) => ok({ items: [sam], total: 60, page: Number(new URLSearchParams(url.split("?")[1]).get("page")), limit: 25 }) });
		open("/admin/users");
		await screen.findByText("Sam Lee");
		fireEvent.click(screen.getByRole("button", { name: "Go to page 3" }));
		expect(await screen.findByText("51–60 of 60")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("Search name or email"), { target: { value: "sam" } });
		await waitFor(() => expect(urls()).toContain("/api/admin/users?page=1&limit=25&q=sam"));
		expect(urls().some((u) => u.includes("page=3") && u.includes("q=sam"))).toBe(false);
	});

	it("doesn't leave old rows under a new page or filter that failed to load", async () => {
		serve({
			"GET /api/admin/users": (url) => (url.includes("page=1&") ? ok({ items: [sam], total: 60, page: 1, limit: 25 }) : fail("down")()),
		});
		open("/admin/users");
		await screen.findByText("Sam Lee");
		fireEvent.click(screen.getByRole("button", { name: "Go to page 2" }));
		expect(await screen.findByText("Could not load this list.")).toBeInTheDocument();
		expect(screen.queryByText("Sam Lee")).not.toBeInTheDocument();
	});

	it("starts at page 1 again when a search is cleared", async () => {
		serve({ "GET /api/admin/users": () => ok({ items: [sam], total: 60, page: 1, limit: 25 }) });
		open("/admin/users");
		await screen.findByText("Sam Lee");
		fireEvent.click(screen.getByRole("button", { name: "Go to page 3" }));
		await screen.findByText("51–60 of 60");
		const box = screen.getByLabelText("Search name or email");
		fireEvent.change(box, { target: { value: "sam" } });
		await waitFor(() => expect(urls().at(-1)).toContain("q=sam"));
		fireEvent.change(box, { target: { value: "" } });
		await waitFor(() => expect(urls().at(-1)).toBe("/api/admin/users?page=1&limit=25"));
	});

	it("updates the counts after an action", async () => {
		serve({ "GET /api/admin/posts": pageOf([{ _id: "p1", title: "Friday games", status: "active" }]), "DELETE /api/admin/posts/p1": ok({}) });
		open("/admin/posts");
		fireEvent.click(await screen.findByRole("button", { name: "Hide" }));
		fireEvent.click(await screen.findByRole("button", { name: "Hide post" }));
		await waitFor(() => expect(urls().filter((u) => u === "/api/admin/summary")).toHaveLength(2));
	});

	it("offers a retry instead of an empty list when users can't be loaded", async () => {
		serve({ "GET /api/admin/users": fail("down") });
		open("/admin/users");
		expect(await screen.findByText("Could not load this list.")).toBeInTheDocument();
		expect(screen.queryByText("No users")).not.toBeInTheDocument();
		serve({ "GET /api/admin/users": pageOf([sam]) });
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(await screen.findByText("Sam Lee")).toBeInTheDocument();
	});

	it.each([
		["refuses", fail("Server error deleting user"), "Server error deleting user"],
		["can't be reached", () => { throw new Error("Failed to fetch"); }, "Could not reach the server. Please try again."],
	])("keeps the user and says why when the server %s", async (_name, answer, message) => {
		serve({ "GET /api/admin/users": pageOf([sam]), "DELETE /api/admin/users/u2": answer });
		open("/admin/users");
		const row = (await screen.findByText("Sam Lee")).closest("tr");
		fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("Private messages stay with the other person");
		fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
		expect(await within(dialog).findByText(message)).toBeInTheDocument();
		expect(screen.getByText("Sam Lee")).toBeInTheDocument();
	});

	it("says a post is hidden, not deleted, and can restore it", async () => {
		const post = { _id: "p1", title: "Friday games", authorName: "Sam", status: "active" };
		serve({
			"GET /api/admin/posts": (url) => pageOf([{ ...post, status: url.includes("status=hidden") ? "deleted" : "active" }]),
			"PUT /api/admin/posts/p1/restore": ok({}),
		});
		open("/admin/posts");
		fireEvent.click(await screen.findByRole("button", { name: "Hide" }));
		expect(await screen.findByRole("dialog")).toHaveTextContent("You can restore it later");
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		fireEvent.click(screen.getByText("Hidden"));
		fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/p1/restore", { method: "PUT" }));
	});

	it("keeps an item in the queue when approving fails, and shows its flagged comments", async () => {
		const post = { _id: "p1", title: "Friday games", authorName: "Sam", status: "active", comments: [{ _id: "c1", authorName: "Bo", content: "bad words", isFlagged: true }, { _id: "c2", content: "nice" }] };
		serve({ "GET /api/admin/flagged": ok([post]), "PUT /api/admin/flagged/p1/approve": fail("no") });
		open("/admin/moderation");
		expect(await screen.findByText("bad words")).toBeInTheDocument();
		expect(screen.queryByText("nice")).not.toBeInTheDocument();
		const approve = screen.getByRole("button", { name: "Approve (not spam)" });
		fireEvent.click(approve);
		await waitFor(() => expect(approve).toBeEnabled());
		expect(screen.getAllByText("Friday games").length).toBeGreaterThan(0);

		serve({ "PUT /api/admin/flagged/p1/approve": ok({}) });
		fireEvent.click(approve);
		expect(await screen.findByText("No spam detected")).toBeInTheDocument();
	});

	it("opens the next item after a decision", async () => {
		const posts = ["One", "Two", "Three"].map((title, i) => ({ _id: `p${i}`, title, isFlagged: true, content: `text of ${title}` }));
		serve({ "GET /api/admin/flagged": ok(posts), "PUT /api/admin/flagged/p1/approve": ok({}) });
		open("/admin/moderation");
		expect(await screen.findByText("text of One")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: /Two/ }));
		expect(screen.getByText("text of Two")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Approve (not spam)" }));
		expect(await screen.findByText("text of Three")).toBeInTheDocument();
		expect(screen.queryByText("Two")).not.toBeInTheDocument();
	});

	it("shows only the list on a phone until an item is tapped", async () => {
		window.matchMedia = (query) => ({ matches: query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {} });
		serve({ "GET /api/admin/flagged": ok([{ _id: "p1", title: "One", isFlagged: true, content: "text of One" }]) });
		open("/admin/moderation");
		fireEvent.click(await screen.findByRole("button", { name: /One/ }));
		expect(await screen.findByText("text of One")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Back to the list" }));
		await waitFor(() => expect(screen.queryByText("text of One")).not.toBeInTheDocument());
	});

	it("loads a private message's text only when it is opened", async () => {
		const message = { _id: "m1", sender: { name: "Ann" }, receiver: { name: "Bo" }, timestamp: "2026-12-01T12:00:00Z" };
		serve({ "GET /api/admin/all-messages": pageOf([message]), "GET /api/admin/messages/m1": ok({ _id: "m1", content: "see you at the gym" }) });
		open("/admin/chat-logs");
		const button = await screen.findByRole("button", { name: /Open message: Ann → Bo/ });
		expect(urls()).not.toContain("/api/admin/messages/m1");
		fireEvent.click(button);
		expect(await screen.findByText("see you at the gym")).toBeInTheDocument();
	});

	it("never says a queue is clear when it couldn't be loaded", async () => {
		serve({ "GET /api/admin/flagged-messages": fail("down") });
		open("/admin/reported-messages");
		expect(await screen.findByText("Could not load this queue.")).toBeInTheDocument();
		expect(screen.queryByText("No reported messages")).not.toBeInTheDocument();
	});

	it("covers the whole last day when filtering chat logs by date", async () => {
		serve({ "GET /api/admin/all-messages": pageOf([]) });
		open("/admin/chat-logs");
		fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-12-08" } });
		const nextMidnight = encodeURIComponent(new Date(2026, 11, 9).toISOString());
		await waitFor(() => expect(urls()).toContain(`/api/admin/all-messages?page=1&limit=25&to=${nextMidnight}`));
		expect(await screen.findByText("No matches")).toBeInTheDocument();
	});
});
