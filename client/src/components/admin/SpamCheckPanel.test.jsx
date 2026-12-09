import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import SpamCheckPanel from "./SpamCheckPanel";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

const ok = (body) => ({ ok: true, json: async () => body });
const items = [
	{ kind: "post", id: "p1", postId: "p1", authorName: "Crypto Bot", reasons: ["crypto-spam"], excerpt: "Buy BTC now", createdAt: "2026-03-10T14:30:00Z" },
	{ kind: "comment", id: "c1", postId: "p2", authorName: "Sam", reasons: ["link-spam"], excerpt: "so many links", createdAt: "2026-03-09T14:30:00Z" },
];

const run = () => {
	render(<MemoryRouter><SpamCheckPanel /></MemoryRouter>);
	fireEvent.click(screen.getByRole("button", { name: "Run spam check" }));
};

describe("SpamCheckPanel", () => {
	beforeEach(() => vi.clearAllMocks());

	it("checks nothing until asked, then lists what it found and links comments to their post", async () => {
		apiFetch.mockResolvedValue(ok({ items, skippedDeleted: 5 }));
		render(<MemoryRouter><SpamCheckPanel /></MemoryRouter>);
		expect(apiFetch).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Run spam check" }));
		expect(await screen.findByText("Buy BTC now")).toBeInTheDocument();
		expect(screen.getByText("2 possible spam. 5 hidden posts were skipped.")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "View post" })).toHaveAttribute("href", "/post/p2");
	});

	it("hides a post after asking why, and can restore it", async () => {
		apiFetch.mockResolvedValue(ok({ items, skippedDeleted: 0 }));
		run();
		fireEvent.click(await screen.findByRole("button", { name: "Hide post" }));
		const dialog = await screen.findByRole("dialog");
		expect(apiFetch).toHaveBeenCalledTimes(1);
		fireEvent.change(within(dialog).getByLabelText("Why? (optional, for other admins)"), { target: { value: "crypto" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Hide post" }));
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/p1", { method: "DELETE", body: JSON.stringify({ reason: "crypto" }) }));
		// Waits for the dialog to close: until then the page behind it is hidden from assistive tools.
		fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/p1/restore", { method: "PUT" }));
		expect(await screen.findByRole("button", { name: "Hide post" })).toBeInTheDocument();
	});

	it("says when nothing was found", async () => {
		apiFetch.mockResolvedValue(ok({ items: [], skippedDeleted: 0 }));
		run();
		expect(await screen.findByText("No spam found")).toBeInTheDocument();
	});

	it("never says the site is clean when the check failed", async () => {
		apiFetch.mockResolvedValue({ ok: false, status: 0 });
		run();
		expect(await screen.findByRole("alert")).toHaveTextContent("Could not run the spam check");
		expect(screen.queryByText("No spam found")).not.toBeInTheDocument();
	});
});
