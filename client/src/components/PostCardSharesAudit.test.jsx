import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { BrowserRouter } from "react-router-dom";
import PostCard from "./PostCard";
import { AuthContext } from "../context/AuthContext";
import socket from "../utils/socket";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
	const actual = await vi.importActual("react-router-dom");
	return {
		...actual,
		useNavigate: () => mockNavigate,
	};
});

vi.mock("../utils/api", () => ({ default: vi.fn() }));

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

vi.mock("react-hot-toast", () => ({
	toast: Object.assign(vi.fn(), {
		success: vi.fn(),
		error: vi.fn(),
	}),
}));

describe("PostCard Shares & Reposts Audit Tests (Bugs #2, #4, #7, #11)", () => {
	const mockUser = {
		_id: "user-bob",
		id: "user-bob",
		name: "Bot Bob",
	};

	const renderCard = (post) =>
		render(
			<AuthContext.Provider value={{ user: mockUser, token: "tok" }}>
				<BrowserRouter>
					<PostCard post={post} currentUser={mockUser} />
				</BrowserRouter>
			</AuthContext.Provider>
		);

	beforeEach(() => {
		vi.clearAllMocks();
		socketHandlers = {};
	});

	it("Bug #4: renders shareCount and updates live when postUpdated arrives over socket", async () => {
		const post = {
			_id: "post-1",
			authorId: "user-alice",
			authorName: "Bot Alice",
			title: "Public Post",
			content: "Doubles tonight!",
			shareCount: 2,
			reactions: [],
			comments: [],
			createdAt: new Date().toISOString(),
		};

		renderCard(post);
		expect(screen.getByText(/2 shares/i)).toBeInTheDocument();

		act(() => {
			socketHandlers.postUpdated({ _id: "post-1", shareCount: 3 });
		});

		await waitFor(() => {
			expect(screen.getByText(/3 shares/i)).toBeInTheDocument();
		});
	});

	it("Bug #7: renders sharedThought on quote reposts when provided", () => {
		const repost = {
			_id: "repost-1",
			authorId: "user-bob",
			authorName: "Bot Bob",
			title: "Repost by Bot Bob",
			content: "Shared a post by Bot Alice",
			sharedThought: "Do not miss this rally!",
			originalPostId: "orig-1",
			originalPost: {
				_id: "orig-1",
				authorName: "Bot Alice",
				title: "Friday Rally",
				content: "Courts 1-3 reserved",
			},
			reactions: [],
			comments: [],
			createdAt: new Date().toISOString(),
		};

		renderCard(repost);
		expect(screen.getByText("Do not miss this rally!")).toBeInTheDocument();
	});

	it("Bug #11: renders non-clickable unavailable notice when originalPost is missing and navigates to /post/:id when present", () => {
		const unavailableRepost = {
			_id: "repost-missing",
			authorId: "user-bob",
			authorName: "Bot Bob",
			title: "Repost by Bot Bob",
			content: "Bob quote",
			originalPostId: "orig-gone",
			originalPost: null,
			reactions: [],
			comments: [],
			createdAt: new Date().toISOString(),
		};

		const { unmount } = renderCard(unavailableRepost);
		const missingCard = screen.getByTestId("post-quote-card");
		expect(within(missingCard).getByText(/original post is no longer available/i)).toBeInTheDocument();
		expect(within(missingCard).queryByText("Club Member")).not.toBeInTheDocument();
		fireEvent.click(missingCard);
		expect(mockNavigate).not.toHaveBeenCalled();
		unmount();

		const availableRepost = {
			...unavailableRepost,
			_id: "repost-live",
			originalPostId: "orig-live",
			originalPost: {
				_id: "orig-live",
				authorName: "Bot Alice",
				authorPic: "https://cdn.example.com/alice.jpg",
				title: "Live Original",
				content: "Still public",
			},
		};
		renderCard(availableRepost);
		fireEvent.click(screen.getByTestId("post-quote-card"));
		expect(mockNavigate).toHaveBeenCalledWith("/post/orig-live");
	});

	it("Bug #2 (live): clears originalPost content when postDeleted fires for the original post ID", async () => {
		const repost = {
			_id: "repost-live-2",
			authorId: "user-bob",
			authorName: "Bot Bob",
			title: "Repost by Bot Bob",
			content: "My quote",
			originalPostId: "orig-secret",
			originalPost: {
				_id: "orig-secret",
				authorName: "Bot Alice",
				title: "Now Private Title",
				content: "Sensitive original body",
			},
			reactions: [],
			comments: [],
			createdAt: new Date().toISOString(),
		};

		renderCard(repost);
		expect(screen.getByText("Sensitive original body")).toBeInTheDocument();
		expect(socket.on).toHaveBeenCalledWith("postDeleted", expect.any(Function));

		act(() => {
			socketHandlers.postDeleted("orig-secret");
		});

		await waitFor(() => {
			expect(screen.queryByText("Sensitive original body")).not.toBeInTheDocument();
			expect(screen.queryByText("Now Private Title")).not.toBeInTheDocument();
			expect(screen.getByText(/original post is no longer available/i)).toBeInTheDocument();
		});
	});
});
