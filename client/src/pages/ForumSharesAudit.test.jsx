import { render, screen, waitFor, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { BrowserRouter } from "react-router-dom";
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
	default: ({ post }) => (
		<div data-testid={`share-audit-card-${post._id}`}>
			<span data-testid={`orig-id-${post._id}`}>{post.originalPostId || ""}</span>
			<span data-testid={`orig-content-${post._id}`}>{post.originalPost?.content || ""}</span>
			<span data-testid={`shared-thought-${post._id}`}>{post.sharedThought || ""}</span>
			<span data-testid={`share-count-${post._id}`}>{String(post.shareCount ?? "")}</span>
		</div>
	),
}));

const mockUser = { id: "user-bob", name: "Bot Bob", role: "user" };

describe("Forum.jsx shares/reposts prop forwarding & live privacy audit (Bugs #2, #3, #4)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		socketHandlers = {};
		window.history.pushState({}, "Test", "/community");
		window.scrollTo = vi.fn();
	});

	it("forwards originalPostId, originalPost, sharedThought, and shareCount from /api/feed and updates shareCount / clears originalPost live", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith("/api/feed?")) {
				return {
					ok: true,
					json: async () => ({
						feed: [
							{
								_id: "feed-repost-1",
								referenceId: "repost-1",
								type: "post",
								title: "Repost by Bot Bob",
								content: "My quote",
								sharedThought: "My quote",
								originalPostId: "orig-1",
								originalPost: {
									_id: "orig-1",
									authorName: "Bot Alice",
									content: "Original body text",
								},
								shareCount: 3,
								authorId: "user-bob",
								authorName: "Bot Bob",
								createdAt: new Date().toISOString(),
							},
						],
						hasMore: false,
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		render(
			<AuthContext.Provider value={{ user: mockUser, token: "tok" }}>
				<BrowserRouter>
					<Forum />
				</BrowserRouter>
			</AuthContext.Provider>
		);

		await waitFor(() => {
			expect(screen.getByTestId("share-audit-card-repost-1")).toBeInTheDocument();
		});

		expect(screen.getByTestId("orig-id-repost-1")).toHaveTextContent("orig-1");
		expect(screen.getByTestId("orig-content-repost-1")).toHaveTextContent("Original body text");
		expect(screen.getByTestId("shared-thought-repost-1")).toHaveTextContent("My quote");
		expect(screen.getByTestId("share-count-repost-1")).toHaveTextContent("3");

		// Live postUpdated updates shareCount in feed state
		act(() => {
			socketHandlers.postUpdated({ _id: "repost-1", shareCount: 5 });
		});
		await waitFor(() => {
			expect(screen.getByTestId("share-count-repost-1")).toHaveTextContent("5");
		});

		// Live postDeleted for orig-1 clears originalPost on repost-1 without deleting repost-1
		act(() => {
			socketHandlers.postDeleted("orig-1");
		});
		await waitFor(() => {
			expect(screen.getByTestId("share-audit-card-repost-1")).toBeInTheDocument();
			expect(screen.getByTestId("orig-content-repost-1")).toHaveTextContent("");
		});
	});
});
