import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Admin from "./Admin";
import apiFetch from "../utils/api";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("../components/admin/FeedbackManager", () => ({ default: ({ kind }) => <div>reports: {kind}</div> }));
vi.mock("../components/admin/VisitorStats", () => ({ default: () => <div data-testid="visitor-stats" /> }));
vi.mock("./Dashboard", () => ({ default: ({ viewAs }) => <div>home of {viewAs.name}</div> }));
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
				<Route path="/admin/:section/:recordId" element={<Admin />} />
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
		["problems", "reports: errors"],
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
		fireEvent.click(within(row).getByRole("button", { name: "More for Sam Lee" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Delete account" }));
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

	it("clears a wrong spam mark from a comment", async () => {
		serve({ "GET /api/admin/comments": pageOf([{ _id: "reply-r1", kind: "reply", postId: "p1", text: "fine", authorName: "Sam", spam: ["link-spam"] }]), "PUT /api/admin/comments/r1/not-spam": ok({}) });
		open("/admin/comments");
		fireEvent.click(await screen.findByText("Possible spam"));
		fireEvent.click(await screen.findByRole("button", { name: "Not spam: fine" }));
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/admin/comments/r1/not-spam", { method: "PUT" }));
	});

	it("says who hid a post and why, and restores several at once", async () => {
		const posts = ["p1", "p2"].map((_id) => ({ _id, title: `Post ${_id}`, status: "deleted", hiddenBy: "Ada", hiddenReason: "spam" }));
		serve({ "GET /api/admin/posts": pageOf(posts), "PUT /api/admin/posts/restore": ok({ restored: 2 }) });
		open("/admin/posts");
		fireEvent.click(screen.getByText("Hidden"));
		expect(await screen.findAllByText("Hidden by Ada: spam")).toHaveLength(2);
		fireEvent.click(screen.getByRole("button", { name: "Select all on this page" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Select Post p2" }));
		fireEvent.click(screen.getByRole("button", { name: "Restore selected (1)" }));
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Restore" }));
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/restore", { method: "PUT", body: JSON.stringify({ ids: ["p1"] }) }));
	});

	it("keeps an item in the queue when approving fails, and shows its flagged comments", async () => {
		const post = { _id: "p1", title: "Friday games", authorName: "Sam", status: "active", comments: [{ _id: "c1", authorName: "Bo", content: "bad words", isFlagged: true }, { _id: "c2", content: "nice" }] };
		serve({ "GET /api/admin/flagged": pageOf([post]), "PUT /api/admin/flagged/p1/approve": fail("no") });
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
		serve({ "GET /api/admin/flagged": pageOf(posts), "PUT /api/admin/flagged/p1/approve": ok({}) });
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
		serve({ "GET /api/admin/flagged": pageOf([{ _id: "p1", title: "One", isFlagged: true, content: "text of One" }]) });
		open("/admin/moderation");
		fireEvent.click(await screen.findByRole("button", { name: /One/ }));
		expect(await screen.findByText("text of One")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Back to the list" }));
		await waitFor(() => expect(screen.queryByText("text of One")).not.toBeInTheDocument());
	});

	const ann = { _id: "a1", name: "Ann" };
	const bo = { _id: "b1", name: "Bo" };
	const chat = { _id: "a1-b1", people: [ann, bo], count: 2, reported: 0, lastAt: "2026-12-01T12:00:00Z" };
	const said = { _id: "m1", sender: "a1", receiver: "b1", content: "see you at the gym", timestamp: "2026-12-01T12:00:00Z" };
	const giveReason = (text) => fireEvent.change(screen.getByLabelText("Why do you need to read it?"), { target: { value: text } });

	it("opens a private chat only after a reason is given", async () => {
		serve({
			"GET /api/admin/chats": pageOf([chat]),
			"POST /api/admin/chats/open": ok({ id: "pass1" }),
			"GET /api/admin/chats/open/pass1": ok({ messages: [said, { ...said, _id: "m2", content: "I &lt;3 this" }], hasMore: false }),
		});
		open("/admin/chat-logs");
		fireEvent.click(await screen.findByRole("button", { name: "Open chat: Ann and Bo" }));
		const go = screen.getByRole("button", { name: "Open chat" });
		giveReason("   hi  ");
		expect(go).toBeDisabled();
		giveReason("Ann asked for help");
		fireEvent.click(go);
		expect(await screen.findByText("see you at the gym")).toBeInTheDocument();
		expect(screen.getByText("I <3 this")).toBeInTheDocument();
		const [, sent] = apiFetch.mock.calls.find(([url]) => url === "/api/admin/chats/open");
		expect(JSON.parse(sent.body)).toEqual({ people: ["a1", "b1"], reason: "Ann asked for help" });
	});

	it.each([
		["the server refuses", fail("These two people have no messages.", 404), "These two people have no messages."],
		["there is no connection", { ok: false, status: 0 }, "Could not open this chat. Please try again."],
	])("keeps the reason and says why when %s", async (_name, answer, message) => {
		serve({ "GET /api/admin/chats": pageOf([chat]), "POST /api/admin/chats/open": answer });
		open("/admin/chat-logs");
		fireEvent.click(await screen.findByRole("button", { name: "Open chat: Ann and Bo" }));
		giveReason("Ann asked for help");
		fireEvent.click(screen.getByRole("button", { name: "Open chat" }));
		expect(await screen.findByText(message)).toBeInTheDocument();
		expect(screen.getByLabelText("Why do you need to read it?")).toHaveValue("Ann asked for help");
	});

	it("finds the chat between two people", async () => {
		serve({ "GET /api/admin/chats": (url) => pageOf(url.includes("with=") ? [] : [chat]), "GET /api/admin/users": pageOf([sam, { _id: "u3", name: "Kim Vo", email: "kim@gmu.edu" }]) });
		open("/admin/chat-logs");
		const pick = async (label, name) => {
			fireEvent.mouseDown(screen.getByLabelText(label));
			fireEvent.click(await screen.findByRole("option", { name }));
		};
		await pick("Person 1", /Sam Lee/);
		await waitFor(() => expect(urls()).toContain("/api/admin/chats?page=1&limit=25&user=u2"));
		await pick("Person 2", /Kim Vo/);
		await waitFor(() => expect(urls()).toContain("/api/admin/chats?page=1&limit=25&user=u2&with=u3"));
		expect(await screen.findByText("Sam Lee and Kim Vo have never chatted")).toBeInTheDocument();
	});

	it("keeps crash reports and members' reports on one page", async () => {
		serve({ "GET /api/error-reports/admin": pageOf([{ _id: "e1", message: "It broke", count: 1 }]) });
		open("/admin/problems");
		expect(await screen.findByText("reports: errors")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Automatic" }));
		expect(await screen.findByText("It broke")).toBeInTheDocument();
	});

	it("shows a post with its comments and replies without leaving the list", async () => {
		serve({
			"GET /api/admin/posts": pageOf([{ _id: "p1", title: "Friday games", status: "active" }]),
			"GET /api/admin/posts/p1": ok({ _id: "p1", title: "Friday games", text: "who is in?", images: [], comments: [{ _id: "c1", authorName: "Ann", text: "me", replies: [{ _id: "r1", authorName: "Bo", text: "see you" }] }] }),
		});
		open("/admin/posts");
		fireEvent.click(await screen.findByRole("button", { name: "Friday games" }));
		const dialog = await screen.findByRole("dialog");
		expect(await within(dialog).findByText("see you")).toBeInTheDocument();
		expect(within(dialog).getByText("2 comments")).toBeInTheDocument();
		fireEvent.click(within(dialog).getByRole("button", { name: "Close post" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});

	it.each([[true, "_blank"], [false, null]])("opens a member in a new tab on a computer only (%s)", async (computer, target) => {
		window.matchMedia = (query) => ({ matches: computer && query.includes("min-width"), media: query, addEventListener() {}, removeEventListener() {} });
		serve({ "GET /api/admin/users": pageOf([sam]) });
		open("/admin/users");
		expect((await screen.findByRole("link", { name: /^View Sam Lee/ })).getAttribute("target")).toBe(target);
	});

	it("shows who looked at which chat and why", async () => {
		serve({ "GET /api/admin/chats": pageOf([]), "GET /api/admin/chats/access-log": pageOf([{ _id: "l1", adminName: "Ada", people: [ann, bo], group: null, reason: "threats", openedAt: "2026-12-01T12:00:00Z" }]) });
		open("/admin/chat-logs");
		fireEvent.click(await screen.findByText("Who looked", { selector: ".MuiChip-label" }));
		expect(await screen.findByText("threats")).toBeInTheDocument();
	});

	it("shows group names in the access log and never leaves the chat cell empty", async () => {
		serve({
			"GET /api/admin/chats": pageOf([]),
			"GET /api/admin/chats/access-log": pageOf([
				{ _id: "l1", adminName: "Ada", people: [ann, bo], group: null, reason: "threats", openedAt: "2026-12-01T12:00:00Z" },
				{ _id: "l2", adminName: "Ada", people: [], group: { _id: "g1", name: "Smash crew" }, reason: "reported group", openedAt: "2026-12-02T12:00:00Z" },
				{ _id: "l3", adminName: "Ada", people: [], group: { _id: "g2", name: "Deleted group" }, reason: "old report", openedAt: "2026-12-03T12:00:00Z" },
				{ _id: "l4", adminName: "Ada", people: [], group: null, reason: "legacy entry", openedAt: "2026-12-04T12:00:00Z" },
			]),
		});
		open("/admin/chat-logs");
		fireEvent.click(await screen.findByText("Who looked", { selector: ".MuiChip-label" }));
		expect(await screen.findByText("Group: Smash crew")).toBeInTheDocument();
		expect(screen.getByText("Group: Deleted group")).toBeInTheDocument();
		expect(screen.getByText("Ann and Bo")).toBeInTheDocument();
		expect(screen.getByText("Unknown chat")).toBeInTheDocument();
	});

	it("shows a reported message only by opening its chat", async () => {
		serve({ "GET /api/admin/flagged-messages": pageOf([{ _id: "m1", sender: ann, receiver: bo, flagReason: "Reported by user", timestamp: "2026-12-01T12:00:00Z" }]) });
		open("/admin/reported-messages");
		fireEvent.click(await screen.findByRole("button", { name: "Read the chat" }));
		expect(await screen.findByLabelText("Why do you need to read it?")).toBeInTheDocument();
	});

	it("shows one member's home, activity and chats", async () => {
		serve({
			"GET /api/admin/members/u2": ok({ ...sam, postCount: 1, friendCount: 2 }),
			"GET /api/admin/members/u2/feed": ok({ feed: [{ _id: "f1", authorName: "Ann", title: "Doubles tonight" }], hasMore: false }),
			"GET /api/admin/members/u2/activity": pageOf([{ _id: "comment-c1", kind: "comment", text: "count me in", postId: "p1", postTitle: "Friday games" }]),
			"GET /api/admin/chats": pageOf([chat]),
		});
		open("/admin/users/u2");
		expect(await screen.findByText("home of Sam Lee")).toBeInTheDocument();
		expect(await screen.findByText("Doubles tonight")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Activity" }));
		expect(await screen.findByText("count me in")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Chats" }));
		expect(await screen.findByText("Ann and Bo")).toBeInTheDocument();
		expect(urls().some((u) => u.startsWith("/api/admin/chats?") && u.includes("user=u2"))).toBe(true);
	});

	it("names the browser tab after the section or the member", async () => {
		serve({ "GET /api/admin/users": pageOf([{ ...sam, name: " " }]), "GET /api/admin/members/u2": ok({ ...sam, postCount: 0, friendCount: 0 }), "GET /api/admin/members/u2/activity": pageOf([]) });
		const { unmount } = open("/admin/users");
		expect(await screen.findByText("No name")).toBeInTheDocument();
		expect(document.title).toBe("Users | Admin");
		unmount();
		open("/admin/users/u2?tab=activity");
		await waitFor(() => expect(document.title).toBe("Sam Lee | Admin"));
	});

	it("keeps the filters behind a button on a phone", async () => {
		window.matchMedia = (query) => ({ matches: query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {} });
		serve({ "GET /api/admin/users": pageOf([sam]) });
		open("/admin/users");
		await screen.findByText("Sam Lee");
		expect(screen.queryByText("Admins only")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		fireEvent.click(screen.getByText("Admins only"));
		expect(await screen.findByRole("button", { name: "Filters, 1 on" })).toBeInTheDocument();
	});

	it("says when a member's account is gone", async () => {
		serve({ "GET /api/admin/members/u2": fail("User not found", 404) });
		open("/admin/users/u2");
		expect(await screen.findByText("This account no longer exists.")).toBeInTheDocument();
	});

	it("lists comments with a link to who wrote them", async () => {
		serve({ "GET /api/admin/comments": pageOf([{ _id: "comment-c1", kind: "comment", text: "count me in", authorId: "u2", authorName: "Sam Lee", postId: "p1", postTitle: "Friday games" }]) });
		open("/admin/comments");
		expect(await screen.findByText("count me in")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Sam Lee" })).toHaveAttribute("href", "/admin/users/u2");
	});

	it("never says a queue is clear when it couldn't be loaded", async () => {
		serve({ "GET /api/admin/flagged-messages": fail("down") });
		open("/admin/reported-messages");
		expect(await screen.findByText("Could not load this queue.")).toBeInTheDocument();
		expect(screen.queryByText("No reported messages")).not.toBeInTheDocument();
	});

	it("covers the whole last day when filtering chat logs by date", async () => {
		serve({ "GET /api/admin/chats": pageOf([]) });
		open("/admin/chat-logs");
		fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-12-08" } });
		const nextMidnight = encodeURIComponent(new Date(2026, 11, 9).toISOString());
		await waitFor(() => expect(urls()).toContain(`/api/admin/chats?page=1&limit=25&to=${nextMidnight}`));
		expect(await screen.findByText("No matches")).toBeInTheDocument();
	});
});
