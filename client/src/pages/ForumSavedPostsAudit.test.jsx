import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Forum from "./Forum";
import apiFetch from "../utils/api";
import { AuthContext } from "../context/AuthContext";

vi.mock("../utils/api", () => ({ default: vi.fn() }));

vi.mock("react-hot-toast", () => {
	const fn = vi.fn();
	fn.success = vi.fn();
	fn.error = vi.fn();
	return { default: fn, toast: fn };
});

let socketHandlers = {};
vi.mock("../utils/socket", () => ({
	default: {
		on: vi.fn((event, cb) => {
			socketHandlers[event] = cb;
		}),
		off: vi.fn((event) => {
			delete socketHandlers[event];
		}),
		emit: vi.fn(),
	},
}));

vi.mock("../components/PostCard", () => ({
	default: ({ post, isBookmarked, onBookmarkToggle }) => (
		<div data-testid={`saved-audit-card-${post._id}`}>
			<span>{post.title}</span>
			<span data-testid={`saved-flag-${post._id}`}>{String(Boolean(isBookmarked))}</span>
			<button
				type="button"
				data-testid={`unsave-btn-${post._id}`}
				onClick={() => onBookmarkToggle && onBookmarkToggle(false)}
			>
				Unsave
			</button>
		</div>
	),
}));

const mockUser = { id: "user-bob", _id: "user-bob", name: "Bot Bob", role: "user" };

const renderForum = (initialPath = "/community") =>
	render(
		<AuthContext.Provider value={{ user: mockUser, token: "tok" }}>
			<MemoryRouter initialEntries={[initialPath]}>
				<Routes>
					<Route path="/community" element={<Forum />} />
					<Route path="/post/:postId" element={<Forum />} />
				</Routes>
			</MemoryRouter>
		</AuthContext.Provider>
	);

describe("Forum.jsx Saved Posts Audit (Bugs #8, #9, #11, #13, #14)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		socketHandlers = {};
		window.scrollTo = vi.fn();
	});

	it("Bug #8a: unsaving all items on page 1 when hasMore is true loads the next page instead of stranding behind No Saved Posts", async () => {
		const requestedUrls = [];
		apiFetch.mockImplementation(async (url) => {
			requestedUrls.push(url);
			if (url.startsWith("/api/feed?tab=latest")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: ["p1", "p2"] }) };
			}
			if (url.startsWith("/api/feed?tab=saved") && !url.includes("cursor=c1")) {
				return {
					ok: true,
					json: async () => ({
						feed: [{ _id: "c1", referenceId: "p1", type: "post", title: "Saved Page 1", content: "Body 1", authorId: "a1" }],
						hasMore: true,
						nextCursor: "c1",
						bookmarkedPosts: ["p1", "p2"],
						savedPosts: ["p1", "p2"],
					}),
				};
			}
			if (url.startsWith("/api/feed?tab=saved") && url.includes("cursor=c1")) {
				return {
					ok: true,
					json: async () => ({
						feed: [{ _id: "c2", referenceId: "p2", type: "post", title: "Saved Page 2", content: "Body 2", authorId: "a1" }],
						hasMore: false,
						nextCursor: "c2",
						bookmarkedPosts: ["p2"],
						savedPosts: ["p2"],
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderForum();
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("/api/feed?tab=latest")));

		fireEvent.click(screen.getByRole("button", { name: "Saved" }));

		await waitFor(() => {
			expect(screen.getByTestId("saved-audit-card-p1")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByTestId("unsave-btn-p1"));

		await waitFor(() => {
			expect(requestedUrls.some((u) => u.startsWith("/api/feed?tab=saved") && u.includes("cursor=c1"))).toBe(true);
		});
		await waitFor(() => {
			expect(screen.getByTestId("saved-audit-card-p2")).toBeInTheDocument();
		});
		expect(screen.queryByTestId("saved-posts-empty-state")).not.toBeInTheDocument();
	});

	it("Bug #8b: unsaving the last saved post with hasMore=false shows No Saved Posts without You're all caught up", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/feed?tab=latest")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: ["p1"] }) };
			}
			if (url.startsWith("/api/feed?tab=saved")) {
				return {
					ok: true,
					json: async () => ({
						feed: [{ _id: "f1", referenceId: "p1", type: "post", title: "Only Saved Post", content: "Body", authorId: "a1" }],
						hasMore: false,
						nextCursor: "f1",
						bookmarkedPosts: ["p1"],
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderForum();
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("/api/feed?tab=latest")));

		fireEvent.click(screen.getByRole("button", { name: "Saved" }));
		await waitFor(() => expect(screen.getByTestId("saved-audit-card-p1")).toBeInTheDocument());

		fireEvent.click(screen.getByTestId("unsave-btn-p1"));

		await waitFor(() => {
			expect(screen.getByTestId("saved-posts-empty-state")).toBeInTheDocument();
		});
		expect(screen.queryByText(/You're all caught up/i)).not.toBeInTheDocument();
	});

	it("Bug #9 (client): shows saved posts when ID is in savedPosts (not bookmarkedPosts) or when referenceId is populated", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/feed?tab=latest")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: [] }) };
			}
			if (url.startsWith("/api/feed?tab=saved")) {
				return {
					ok: true,
					json: async () => ({
						feed: [
							{ _id: "f1", referenceId: "p1", type: "post", title: "From savedPosts", content: "Body", authorId: "a1" },
							{ _id: "f2", referenceId: { _id: "p2" }, type: "post", title: "Populated Ref", content: "Body", authorId: "a1" },
						],
						hasMore: false,
						bookmarkedPosts: [],
						savedPosts: ["p1", "p2"],
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderForum();
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("/api/feed?tab=latest")));

		fireEvent.click(screen.getByRole("button", { name: "Saved" }));

		await waitFor(() => {
			expect(screen.getByTestId("saved-audit-card-p1")).toBeInTheDocument();
			expect(screen.getByTestId("saved-audit-card-p2")).toBeInTheDocument();
		});
		expect(screen.getByTestId("saved-flag-p1")).toHaveTextContent("true");
		expect(screen.getByTestId("saved-flag-p2")).toHaveTextContent("true");
	});

	it("Bug #11: ignores postCreated pill on Saved tab and strips FRIENDS_ONLY posts immediately on friendRemoved", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/feed?tab=latest")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: ["p-friends", "p-pub"] }) };
			}
			if (url.startsWith("/api/feed?tab=saved")) {
				return {
					ok: true,
					json: async () => ({
						feed: [
							{ _id: "f1", referenceId: "p-friends", type: "post", title: "Alice Friends Only", content: "Friends body", authorId: "user-alice", visibility: "FRIENDS_ONLY" },
							{ _id: "f2", referenceId: "p-pub", type: "post", title: "Alice Public", content: "Public body", authorId: "user-alice", visibility: "PUBLIC" },
						],
						hasMore: false,
						bookmarkedPosts: ["p-friends", "p-pub"],
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderForum();
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("/api/feed?tab=latest")));

		fireEvent.click(screen.getByRole("button", { name: "Saved" }));
		await waitFor(() => expect(screen.getByTestId("saved-audit-card-p-friends")).toBeInTheDocument());

		// Another user's postCreated should NOT display "Load new posts" pill while on Saved tab
		act(() => {
			socketHandlers.postCreated({ _id: "new-post-1", authorId: "user-charlie", title: "Brand New", content: "Hi", category: "general" });
		});
		expect(screen.queryByRole("button", { name: "Load new posts" })).not.toBeInTheDocument();

		// Alice unfriends Bob -> Alice's FRIENDS_ONLY saved post disappears live while PUBLIC remains
		expect(typeof socketHandlers.friendRemoved).toBe("function");
		act(() => {
			socketHandlers.friendRemoved({ friendId: "user-alice" });
		});
		await waitFor(() => {
			expect(screen.queryByTestId("saved-audit-card-p-friends")).not.toBeInTheDocument();
		});
		expect(screen.getByTestId("saved-audit-card-p-pub")).toBeInTheDocument();
	});

	it("Bug #13 (client): switching to Saved Posts from /post/:postId does not prepend the deep-linked post or show You're all caught up", async () => {
		let deepLinkFetchCount = 0;
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/forum/p99") {
				deepLinkFetchCount += 1;
				return {
					ok: true,
					json: async () => ({ _id: "p99", title: "Deep Linked Post", content: "Not saved", authorId: "a1" }),
				};
			}
			if (url.startsWith("/api/feed?tab=latest")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: [] }) };
			}
			if (url.startsWith("/api/feed?tab=saved")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: [] }) };
			}
			return { ok: true, json: async () => ({}) };
		});

		renderForum("/post/p99");
		await waitFor(() => expect(screen.getByTestId("saved-audit-card-p99")).toBeInTheDocument());
		const countBeforeSwitch = deepLinkFetchCount;

		fireEvent.click(screen.getByRole("button", { name: "Saved" }));

		await waitFor(() => {
			expect(screen.getByTestId("saved-posts-empty-state")).toBeInTheDocument();
		});
		expect(screen.queryByTestId("saved-audit-card-p99")).not.toBeInTheDocument();
		expect(screen.queryByText(/You're all caught up/i)).not.toBeInTheDocument();
		expect(deepLinkFetchCount).toBe(countBeforeSwitch);
	});

	it("Bug #14: opening Saved from the filter chip clears active category filter, and active filter empty state precedes No Saved Posts", async () => {
		const savedRequests = [];
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/feed?tab=saved")) {
				savedRequests.push(url);
				if (url.includes("category=gear_exchange")) {
					return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: ["p1"] }) };
				}
				return {
					ok: true,
					json: async () => ({
						feed: [{ _id: "f1", referenceId: "p1", type: "post", title: "General Saved", content: "Body", category: "general", authorId: "a1" }],
						hasMore: false,
						bookmarkedPosts: ["p1"],
					}),
				};
			}
			if (url.startsWith("/api/feed?tab=latest")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: ["p1"] }) };
			}
			return { ok: true, json: async () => ({}) };
		});

		renderForum();
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("/api/feed?tab=latest")));

		// Activate Gear & Equipment category filter on Latest
		fireEvent.click(screen.getByRole("button", { name: "Gear & Equipment" }));
		await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("category=gear_exchange")));

		// Open Saved from the filter chip -> should clear category filter and load all saved posts
		fireEvent.click(screen.getByRole("button", { name: "Saved" }));
		await waitFor(() => {
			expect(screen.getByTestId("saved-audit-card-p1")).toBeInTheDocument();
		});
		expect(savedRequests[savedRequests.length - 1]).not.toContain("category=gear_exchange");

		// Now explicitly filter Saved Posts by Gear & Equipment (0 matches) -> should show category empty state, NOT "No Saved Posts"
		fireEvent.click(screen.getByRole("button", { name: "Gear & Equipment" }));
		await waitFor(() => {
			expect(screen.getByText(/No posts match the selected category filter/i)).toBeInTheDocument();
		});
		expect(screen.queryByTestId("saved-posts-empty-state")).not.toBeInTheDocument();
	});

	it("continues scrolling from the last remaining saved post when the last loaded saved post is unsaved", async () => {
		const origScrollHeight = Object.getOwnPropertyDescriptor(document.documentElement, "scrollHeight");
		const origInnerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");
		const origScrollY = Object.getOwnPropertyDescriptor(window, "scrollY");
		let scrollY = 0;
		Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, get: () => 2000 });
		Object.defineProperty(window, "innerHeight", { configurable: true, get: () => 800 });
		Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });

		const savedCalls = [];
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/feed?tab=latest")) {
				return { ok: true, json: async () => ({ feed: [], hasMore: false, bookmarkedPosts: ["p1", "p2", "p3"] }) };
			}
			if (url.startsWith("/api/feed?tab=saved")) {
				savedCalls.push(url);
				if (!url.includes("cursor=")) {
					return {
						ok: true,
						json: async () => ({
							feed: [
								{ _id: "sf1", referenceId: "p1", type: "post", title: "Saved One", content: "Body 1", authorId: "a1" },
								{ _id: "sf2", referenceId: "p2", type: "post", title: "Saved Two", content: "Body 2", authorId: "a1" },
							],
							hasMore: true,
							nextCursor: "sf2",
							bookmarkedPosts: ["p1", "p2", "p3"],
							savedPosts: ["p1", "p2", "p3"],
						}),
					};
				}
				return {
					ok: true,
					json: async () => ({
						feed: [
							{ _id: "sf3", referenceId: "p3", type: "post", title: "Saved Three", content: "Body 3", authorId: "a1" },
						],
						hasMore: false,
						nextCursor: "sf3",
						bookmarkedPosts: ["p1", "p3"],
						savedPosts: ["p1", "p3"],
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		try {
			renderForum();
			await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining("/api/feed?tab=latest")));

			fireEvent.click(screen.getByRole("button", { name: "Saved" }));
			await screen.findByTestId("saved-audit-card-p2");

			// Unsave the last loaded saved post (sf2 / p2), leaving sf1 / p1
			fireEvent.click(screen.getByTestId("unsave-btn-p2"));
			await waitFor(() => expect(screen.queryByTestId("saved-audit-card-p2")).not.toBeInTheDocument());

			act(() => {
				scrollY = 1200;
				fireEvent.scroll(window);
			});

			await screen.findByTestId("saved-audit-card-p3");
			const page2Url = savedCalls.find((u) => u.includes("cursor="));
			expect(page2Url).toContain("cursor=sf1");
			expect(page2Url).not.toContain("cursor=sf2");
		} finally {
			if (origScrollHeight) Object.defineProperty(document.documentElement, "scrollHeight", origScrollHeight);
			else delete document.documentElement.scrollHeight;
			if (origInnerHeight) Object.defineProperty(window, "innerHeight", origInnerHeight);
			if (origScrollY) Object.defineProperty(window, "scrollY", origScrollY);
		}
	});
});
