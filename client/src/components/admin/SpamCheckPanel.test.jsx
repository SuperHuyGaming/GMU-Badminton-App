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

	const mockHiddenPosts = {
		items: [
			{
				id: "hidden_1",
				title: "Free racket giveaway spam",
				excerpt: "Click this shady link to claim a free racket right now",
				authorId: "user_10",
				authorName: "Promo Bot",
				createdAt: "2026-03-12T15:00:00.000Z",
				hiddenAt: "2026-03-13T09:00:00.000Z",
				visibility: "PUBLIC",
			},
			{
				id: "hidden_2",
				title: "",
				excerpt: "Untitled post excerpt that should still show clearly",
				authorId: "user_11",
				authorName: "Anon Spammer",
				createdAt: "2026-03-08T11:00:00.000Z",
				hiddenAt: null,
				visibility: "PUBLIC",
			},
		],
		total: 2,
	};

	const emptyHiddenPosts = { items: [], total: 0 };

	function mockApiByRoute(overrides = {}) {
		apiFetch.mockImplementation(async (url, options = {}) => {
			const method = (options?.method || "GET").toUpperCase();
			const key = `${method} ${url}`;
			if (key in overrides) {
				const handler = overrides[key];
				return typeof handler === "function" ? handler(url, options) : handler;
			}
			if (key === "GET /api/admin/hidden-posts") {
				return { ok: true, json: async () => emptyHiddenPosts };
			}
			throw new Error(`Unexpected apiFetch call: ${key}`);
		});
	}

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("runs spam check and renders summary, flagged items, view link for comments, and accounts", async () => {
		mockApiByRoute({
			"GET /api/admin/spam-report": {
				ok: true,
				json: async () => mockReport,
			},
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
		let hiddenNow = false;
		mockApiByRoute({
			"GET /api/admin/spam-report": {
				ok: true,
				json: async () => mockReport,
			},
			"GET /api/admin/hidden-posts": () => ({
				ok: true,
				json: async () =>
					hiddenNow
						? {
								items: [
									{
										id: "post_1",
										title: "Buy BTC now",
										excerpt: "Buy BTC now for guaranteed returns",
										authorId: "user_1",
										authorName: "Crypto Bot",
										createdAt: "2026-03-10T14:30:00.000Z",
										hiddenAt: null,
										visibility: "PUBLIC",
									},
								],
								total: 1,
							}
						: emptyHiddenPosts,
			}),
			"DELETE /api/admin/posts/post_1": () => {
				hiddenNow = true;
				return {
					ok: true,
					json: async () => ({ message: "Post hidden. It can be restored." }),
				};
			},
			"PUT /api/admin/posts/post_1/restore": () => {
				hiddenNow = false;
				return {
					ok: true,
					json: async () => ({ id: "post_1", status: "active", message: "Post restored." }),
				};
			},
		});

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		const hideBtn = await screen.findByRole("button", { name: /^hide post$/i });
		fireEvent.click(hideBtn);

		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByText("Hide this post? You can restore it later.")).toBeInTheDocument();

		// DELETE must not have been called yet before confirmation
		expect(apiFetch).not.toHaveBeenCalledWith("/api/admin/posts/post_1", { method: "DELETE" });

		fireEvent.click(within(dialog).getByRole("button", { name: /^hide post$/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/post_1", { method: "DELETE" });
		});

		const restoreButtons = await screen.findAllByRole("button", { name: /^restore$/i });
		expect(restoreButtons.length).toBeGreaterThanOrEqual(1);

		fireEvent.click(restoreButtons[0]);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/post_1/restore", { method: "PUT" });
		});

		expect(await screen.findByRole("button", { name: /^hide post$/i })).toBeInTheDocument();
	});

	it("toggles account visibility with PUT /api/admin/users/:id/hide (true then false)", async () => {
		let accountHidden = false;
		mockApiByRoute({
			"GET /api/admin/spam-report": {
				ok: true,
				json: async () => mockReport,
			},
			"PUT /api/admin/users/user_1/hide": (_url, options) => {
				accountHidden = JSON.parse(options.body).hidden;
				return {
					ok: true,
					json: async () => ({ id: "user_1", hidden: accountHidden }),
				};
			},
		});

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		const hideAccountBtn = await screen.findByRole("button", { name: /hide from players/i });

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
		mockApiByRoute({
			"GET /api/admin/spam-report": {
				ok: true,
				json: async () => ({
					items: [],
					accounts: [],
					skippedDeleted: 5,
					scannedAt: "2026-03-11T08:00:00.000Z",
				}),
			},
		});

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		expect(await screen.findByText("No spam found.")).toBeInTheDocument();
		expect(screen.getByText("0 flagged items, 0 accounts, 5 already hidden posts skipped")).toBeInTheDocument();
	});

	it("shows inline error message if spam check fails", async () => {
		mockApiByRoute({
			"GET /api/admin/spam-report": () => Promise.reject(new Error("Server error running spam check")),
		});

		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));

		expect(await screen.findByRole("alert")).toHaveTextContent("Server error running spam check");
	});

	describe("Hidden posts section", () => {
		it("loads and renders hidden posts from GET /api/admin/hidden-posts on mount", async () => {
			mockApiByRoute({
				"GET /api/admin/hidden-posts": {
					ok: true,
					json: async () => mockHiddenPosts,
				},
			});

			renderPanel();

			const section = await screen.findByRole("region", { name: /hidden posts/i });
			expect(apiFetch).toHaveBeenCalledWith("/api/admin/hidden-posts");

			expect(await within(section).findByText("Free racket giveaway spam")).toBeInTheDocument();
			expect(within(section).getByText("Promo Bot")).toBeInTheDocument();
			expect(within(section).getByText("Untitled post excerpt that should still show clearly")).toBeInTheDocument();
			expect(within(section).getByText("Anon Spammer")).toBeInTheDocument();
			expect(within(section).getAllByRole("button", { name: /^restore$/i })).toHaveLength(2);
		});

		it("calls PUT /api/admin/posts/:id/restore, removes the restored row, and shows success feedback", async () => {
			mockApiByRoute({
				"GET /api/admin/hidden-posts": {
					ok: true,
					json: async () => mockHiddenPosts,
				},
				"PUT /api/admin/posts/hidden_1/restore": {
					ok: true,
					json: async () => ({ id: "hidden_1", status: "active", message: "Post restored." }),
				},
			});

			renderPanel();

			const section = await screen.findByRole("region", { name: /hidden posts/i });
			expect(await within(section).findByText("Free racket giveaway spam")).toBeInTheDocument();

			const restoreButtons = within(section).getAllByRole("button", { name: /^restore$/i });
			fireEvent.click(restoreButtons[0]);

			await waitFor(() => {
				expect(apiFetch).toHaveBeenCalledWith("/api/admin/posts/hidden_1/restore", { method: "PUT" });
			});

			await waitFor(() => {
				expect(within(section).queryByText("Free racket giveaway spam")).not.toBeInTheDocument();
			});
			expect(within(section).getByText("Untitled post excerpt that should still show clearly")).toBeInTheDocument();
			expect(await within(section).findByRole("status")).toHaveTextContent(/post restored/i);
		});

		it("keeps the row and shows an error message when restore fails", async () => {
			mockApiByRoute({
				"GET /api/admin/hidden-posts": {
					ok: true,
					json: async () => mockHiddenPosts,
				},
				"PUT /api/admin/posts/hidden_1/restore": {
					ok: false,
					json: async () => ({ message: "Failed to restore hidden post" }),
				},
			});

			renderPanel();

			const section = await screen.findByRole("region", { name: /hidden posts/i });
			expect(await within(section).findByText("Free racket giveaway spam")).toBeInTheDocument();

			const restoreButtons = within(section).getAllByRole("button", { name: /^restore$/i });
			fireEvent.click(restoreButtons[0]);

			expect(await within(section).findByRole("alert")).toHaveTextContent("Failed to restore hidden post");
			expect(within(section).getByText("Free racket giveaway spam")).toBeInTheDocument();
		});

		it("renders empty state text when there are no hidden posts", async () => {
			mockApiByRoute({
				"GET /api/admin/hidden-posts": {
					ok: true,
					json: async () => emptyHiddenPosts,
				},
			});

			renderPanel();

			const section = await screen.findByRole("region", { name: /hidden posts/i });
			expect(await within(section).findByText("No hidden posts.")).toBeInTheDocument();
		});

		it("refreshes hidden posts after hiding a post from the spam check results", async () => {
			let hiddenPostsState = { items: [], total: 0 };
			mockApiByRoute({
				"GET /api/admin/spam-report": {
					ok: true,
					json: async () => mockReport,
				},
				"GET /api/admin/hidden-posts": () => ({
					ok: true,
					json: async () => hiddenPostsState,
				}),
				"DELETE /api/admin/posts/post_1": () => {
					hiddenPostsState = {
						items: [
							{
								id: "post_1",
								title: "Crypto Promo Post",
								excerpt: "Buy BTC now for guaranteed returns",
								authorId: "user_1",
								authorName: "Crypto Bot",
								createdAt: "2026-03-10T14:30:00.000Z",
								hiddenAt: null,
								visibility: "PUBLIC",
							},
						],
						total: 1,
					};
					return {
						ok: true,
						json: async () => ({ message: "Post hidden. It can be restored." }),
					};
				},
			});

			renderPanel();

			const section = await screen.findByRole("region", { name: /hidden posts/i });
			expect(await within(section).findByText("No hidden posts.")).toBeInTheDocument();

			fireEvent.click(screen.getByRole("button", { name: /run spam check/i }));
			fireEvent.click(await screen.findByRole("button", { name: /^hide post$/i }));

			const dialog = await screen.findByRole("dialog");
			fireEvent.click(within(dialog).getByRole("button", { name: /^hide post$/i }));

			expect(await within(section).findByText("Crypto Promo Post")).toBeInTheDocument();
			expect(within(section).getByText("Crypto Bot")).toBeInTheDocument();
		});
	});
});
