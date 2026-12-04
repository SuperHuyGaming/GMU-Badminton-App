import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import SpamCheckPanel from "./SpamCheckPanel";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({
	default: vi.fn(),
}));

function renderPanel() {
	return render(
		<MemoryRouter>
			<SpamCheckPanel />
		</MemoryRouter>
	);
}

describe("SpamCheckPanel", () => {
	const mockReport = {
		items: [
			{
				kind: "post",
				id: "post_1",
				postId: "post_1",
				authorId: "user_1",
				authorName: "Crypto Bot",
				reasons: ["crypto-spam"],
				excerpt: "Buy BTC now for guaranteed returns",
				createdAt: "2026-03-10T14:30:00.000Z",
				visibility: "PUBLIC",
				status: "active",
			},
			{
				kind: "comment",
				id: "comment_1",
				postId: "post_99",
				authorId: "user_2",
				authorName: "Link Spammer",
				reasons: ["link-spam"],
				excerpt: "https://a.com https://b.com https://c.com",
				createdAt: "2026-03-09T12:00:00.000Z",
				visibility: "PUBLIC",
				status: "active",
			},
		],
		accounts: [
			{
				id: "user_1",
				name: "Bot Alice",
				reasons: ["bot-account"],
				hidden: false,
				createdAt: "2026-02-01T10:00:00.000Z",
			},
		],
		skippedDeleted: 3,
		scannedAt: "2026-03-11T08:00:00.000Z",
	};

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("runs spam check and renders summary, flagged items, view link for comments, and accounts", async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => mockReport,
		});

		renderPanel();

		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		expect(await screen.findByText("2 flagged items, 1 accounts, 3 already hidden posts skipped")).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith("/api/admin/spam-report");

		expect(screen.getByText("Crypto Bot")).toBeInTheDocument();
		expect(screen.getByText("Buy BTC now for guaranteed returns")).toBeInTheDocument();
		expect(screen.getByText("crypto-spam")).toBeInTheDocument();

		expect(screen.getByText("Link Spammer")).toBeInTheDocument();
		expect(screen.getByText("link-spam")).toBeInTheDocument();
		const viewLink = screen.getByRole("link", { name: /view post/i });
		expect(viewLink).toHaveAttribute("href", "/post/post_99");

		expect(screen.getByText("Bot Alice")).toBeInTheDocument();
		expect(screen.getByText("bot-account")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /hide from players/i })).toBeInTheDocument();
	});

	it("confirms before hiding a post, calls DELETE, switches to Restore, and calls PUT restore", async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => mockReport,
		});

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		const hideBtn = await screen.findByRole("button", { name: /^hide post$/i });
		fireEvent.click(hideBtn);

		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByText("Hide this post? You can restore it later.")).toBeInTheDocument();

		// DELETE must not have been called yet before confirmation
		expect(apiFetch).toHaveBeenCalledTimes(1);

		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({ message: "Post hidden. It can be restored." }),
		});

		fireEvent.click(within(dialog).getByRole("button", { name: /^hide post$/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/post_1", { method: "DELETE" });
		});

		const restoreBtn = await screen.findByRole("button", { name: /^restore$/i });
		expect(restoreBtn).toBeInTheDocument();

		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({ id: "post_1", status: "active", message: "Post restored." }),
		});

		fireEvent.click(restoreBtn);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/post_1/restore", { method: "PUT" });
		});

		expect(await screen.findByRole("button", { name: /^hide post$/i })).toBeInTheDocument();
	});

	it("toggles account visibility with PUT /api/admin/users/:id/hide (true then false)", async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => mockReport,
		});

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		const hideAccountBtn = await screen.findByRole("button", { name: /hide from players/i });

		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({ id: "user_1", hidden: true }),
		});

		fireEvent.click(hideAccountBtn);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/users/user_1/hide",
				expect.objectContaining({
					method: "PUT",
					body: JSON.stringify({ hidden: true }),
				})
			);
		});

		const showAgainBtn = await screen.findByRole("button", { name: /show again/i });

		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({ id: "user_1", hidden: false }),
		});

		fireEvent.click(showAgainBtn);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/users/user_1/hide",
				expect.objectContaining({
					method: "PUT",
					body: JSON.stringify({ hidden: false }),
				})
			);
		});

		expect(await screen.findByRole("button", { name: /hide from players/i })).toBeInTheDocument();
	});

	it("shows empty state when no spam items or accounts are found", async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				items: [],
				accounts: [],
				skippedDeleted: 5,
				scannedAt: "2026-03-11T08:00:00.000Z",
			}),
		});

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		expect(await screen.findByText("No spam found.")).toBeInTheDocument();
		expect(screen.getByText("0 flagged items, 0 accounts, 5 already hidden posts skipped")).toBeInTheDocument();
	});

	it("shows inline error message if spam check fails", async () => {
		apiFetch.mockRejectedValueOnce(new Error("Server error running spam check"));

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		expect(await screen.findByRole("alert")).toHaveTextContent("Server error running spam check");
	});
});
