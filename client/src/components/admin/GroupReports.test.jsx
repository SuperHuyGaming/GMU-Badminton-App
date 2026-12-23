import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import apiFetch from "../../utils/api";
import { dateAndTime } from "./adminFormat";
import { FlaggedGroupMessages, ReportedGroups } from "./ReviewQueue";

const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const flagged = { _id: "m1", group: { _id: "g1", name: "Crew" }, sender: { _id: "a", name: "Anna Lee" }, timestamp: "2026-12-10T10:00:00Z", flagReason: "toxic" };
const reported = {
	_id: "g1",
	name: "Crew",
	memberCount: 3,
	reportCount: 1,
	lastReportAt: "2026-12-10T11:00:00Z",
	reports: [{ by: { _id: "b", name: "Ben Cho" }, reason: "Harassing me &lt;again&gt;", at: "2026-12-10T11:00:00Z" }],
};
const photo = "https://res.cloudinary.com/demo/image/upload/v1/x.jpg";

let calls;
beforeEach(() => {
	vi.clearAllMocks();
	calls = [];
	apiFetch.mockImplementation(async (url, opts = {}) => {
		calls.push([url, opts.method || "GET", opts.body]);
		if (url.startsWith("/api/admin/groups/flagged")) return ok({ items: [flagged], total: 1 });
		if (url.startsWith("/api/admin/groups/reported")) return ok({ items: [reported], total: 1 });
		if (url === "/api/admin/groups/open") return ok({ id: "pass1" }, 201);
		if (url.startsWith("/api/admin/groups/open/pass1"))
			return ok({
				group: { _id: "g1", name: "Crew" },
				messages: [
					{ _id: "m1", kind: "text", content: "you are nasty", sender: { _id: "a", name: "Anna Lee" }, timestamp: "2026-12-10T10:00:00Z", isFlagged: true, flagReason: "toxic" },
					{ _id: "m2", kind: "photo", content: "", photoUrl: photo, sender: { _id: "a", name: "Anna Lee" }, timestamp: "2026-12-10T10:01:00Z" },
				],
				hasMore: false,
			});
		return ok({ message: "ok" });
	});
});

const renderIn = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("admin: reported group messages", () => {
	it("lists them without text, and dismisses a report", async () => {
		renderIn(<FlaggedGroupMessages />);
		const list = await screen.findByRole("list", { name: "Reported group messages" });
		expect(within(list).getAllByText("Anna Lee in Crew").length).toBeGreaterThan(0);
		expect(screen.queryByText("you are nasty")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Dismiss report" }));
		await waitFor(() => expect(calls).toContainEqual(["/api/admin/groups/messages/m1/dismiss", "PUT", undefined]));
	});

	it("asks why before opening the group, then shows its messages and photos", async () => {
		renderIn(<FlaggedGroupMessages />);
		fireEvent.click(await screen.findByRole("button", { name: "Read the group" }));
		const open = screen.getByRole("button", { name: "Open group" });
		expect(open).toBeDisabled();
		fireEvent.change(screen.getByLabelText("Why do you need to read it?"), { target: { value: "Reported for harassment" } });
		fireEvent.click(open);
		expect(await screen.findByText("you are nasty")).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Photo from Anna Lee" })).toHaveAttribute("src", photo);
		expect(JSON.parse(calls.find(([u]) => u === "/api/admin/groups/open")[2])).toEqual({ groupId: "g1", reason: "Reported for harassment" });
		// It stays open (moving from the reason step to the messages is not a Back press).
		await new Promise((r) => setTimeout(r, 100));
		expect(screen.getByText("you are nasty")).toBeInTheDocument();
	});

	it("scrolls the reported message into view and labels it with a Reported chip", async () => {
		const scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		renderIn(<FlaggedGroupMessages />);
		fireEvent.click(await screen.findByRole("button", { name: "Read the group" }));
		fireEvent.change(screen.getByLabelText("Why do you need to read it?"), { target: { value: "Reported for harassment" } });
		fireEvent.click(screen.getByRole("button", { name: "Open group" }));

		const reportedMsg = await screen.findByText("you are nasty");
		const markedRow = reportedMsg.closest("li");
		expect(markedRow).toHaveAttribute("data-marked", "true");
		expect(within(markedRow).getByText("Reported")).toBeInTheDocument();
		await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" }));
	});

	it("opens around the reported message (however many came after it) and can show newer ones", async () => {
		const normal = apiFetch.getMockImplementation();
		apiFetch.mockImplementation(async (url, opts) => {
			if (url === "/api/admin/groups/open/pass1?around=m1") {
				calls.push([url]);
				return ok({ group: { _id: "g1", name: "Crew" }, messages: [{ _id: "m1", kind: "text", content: "you are nasty", sender: { _id: "a", name: "Anna Lee" }, timestamp: "2026-12-10T10:00:00Z", isFlagged: true }], hasMore: false, hasNewer: true });
			}
			if (url === "/api/admin/groups/open/pass1?after=m1") {
				return ok({ group: { _id: "g1", name: "Crew" }, messages: [{ _id: "m3", kind: "text", content: "much later", sender: { _id: "b", name: "Ben Cho" }, timestamp: "2026-12-10T12:00:00Z" }], hasNewer: false });
			}
			return normal(url, opts);
		});
		Element.prototype.scrollIntoView = vi.fn();
		renderIn(<FlaggedGroupMessages />);
		fireEvent.click(await screen.findByRole("button", { name: "Read the group" }));
		fireEvent.change(screen.getByLabelText("Why do you need to read it?"), { target: { value: "Reported for harassment" } });
		fireEvent.click(screen.getByRole("button", { name: "Open group" }));

		expect(await screen.findByText("you are nasty")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Show newer messages" }));
		expect(await screen.findByText("much later")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Show newer messages" })).not.toBeInTheDocument();
	});

	it("tries the same page again after it fails", async () => {
		const normal = apiFetch.getMockImplementation();
		let down = true;
		apiFetch.mockImplementation(async (url, opts) => {
			if (url === "/api/admin/groups/open/pass1?around=m1" && down) {
				down = false;
				return ok({ message: "Something went wrong" }, 500);
			}
			return normal(url, opts);
		});
		renderIn(<FlaggedGroupMessages />);
		fireEvent.click(await screen.findByRole("button", { name: "Read the group" }));
		fireEvent.change(screen.getByLabelText("Why do you need to read it?"), { target: { value: "Reported for harassment" } });
		fireEvent.click(screen.getByRole("button", { name: "Open group" }));
		fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
		expect(await screen.findByText("you are nasty")).toBeInTheDocument();
		expect(calls.at(-1)[0]).toBe("/api/admin/groups/open/pass1?around=m1");
	});

	it("keeps the scroll position after censoring a message", async () => {
		renderIn(<FlaggedGroupMessages />);
		fireEvent.click(await screen.findByRole("button", { name: "Read the group" }));
		fireEvent.change(screen.getByLabelText("Why do you need to read it?"), { target: { value: "Reported for harassment" } });
		fireEvent.click(screen.getByRole("button", { name: "Open group" }));

		await screen.findByText("you are nasty");
		const list = screen.getByRole("list", { name: "Messages" });
		const scroller = list.parentElement;
		Object.defineProperty(scroller, "scrollHeight", { value: 1000, configurable: true });
		scroller.scrollTop = 120;

		const reportedRow = screen.getByText("you are nasty").closest("li");
		fireEvent.click(within(reportedRow).getByRole("button", { name: /Censor message from Anna Lee/ }));
		fireEvent.click(await screen.findByRole("button", { name: "Censor" }));

		expect(await screen.findByText("Censored")).toBeInTheDocument();
		expect(scroller.scrollTop).toBe(120);
	});
});

describe("admin: reported groups", () => {
	it("shows who reported, when, and why, and dismisses the reports", async () => {
		renderIn(<ReportedGroups />);
		const list = await screen.findByRole("list", { name: "Reported groups" });
		expect(within(list).getByText(dateAndTime(reported.lastReportAt))).toBeInTheDocument();
		expect(screen.getByText(/Ben Cho: Harassing me <again>/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Censor message" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Dismiss reports" }));
		await waitFor(() => expect(calls).toContainEqual(["/api/admin/groups/g1/reports/dismiss", "PUT", undefined]));
	});

	it("shows an empty message when a reported group has no messages yet", async () => {
		apiFetch.mockImplementation(async (url, opts = {}) => {
			calls.push([url, opts.method || "GET", opts.body]);
			if (url.startsWith("/api/admin/groups/reported")) return ok({ items: [reported], total: 1 });
			if (url === "/api/admin/groups/open") return ok({ id: "pass1" }, 201);
			if (url.startsWith("/api/admin/groups/open/pass1")) return ok({ group: { _id: "g1", name: "Crew" }, messages: [], hasMore: false });
			return ok({ message: "ok" });
		});
		renderIn(<ReportedGroups />);
		fireEvent.click(await screen.findByRole("button", { name: "Read the group" }));
		fireEvent.change(screen.getByLabelText("Why do you need to read it?"), { target: { value: "Checking reported group" } });
		fireEvent.click(screen.getByRole("button", { name: "Open group" }));

		expect(await screen.findByText("No messages in this group yet.")).toBeInTheDocument();
	});
});
