import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { BrowserRouter } from "react-router-dom";
import PostCard from "./PostCard";
import apiFetch from "../utils/api";
import { AuthContext } from "../context/AuthContext";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
vi.mock("../utils/socket", () => ({
	default: {
		on: vi.fn(),
		off: vi.fn(),
		emit: vi.fn(),
	},
}));
vi.mock("react-hot-toast", () => ({
	toast: Object.assign(vi.fn(), {
		success: vi.fn(),
		error: vi.fn(),
	}),
}));

const mockUser = { _id: "user-bob", id: "user-bob", name: "Bot Bob" };

const basePost = {
	_id: "post-1",
	authorId: "user-alice",
	authorName: "Bot Alice",
	title: "Evening Doubles",
	content: "See you at RAC",
	reactions: [],
	comments: [],
	createdAt: new Date().toISOString(),
};

describe("PostCard Saved Posts Audit (Bugs #6 fallback & #15 in-flight guard)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("Bug #6 (fallback): maintains internal bookmarked state when isBookmarked prop is omitted", async () => {
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => ({ isBookmarked: true, isSaved: true }),
		});

		render(
			<AuthContext.Provider value={{ user: mockUser, token: "tok" }}>
				<BrowserRouter>
					<PostCard post={basePost} currentUser={mockUser} />
				</BrowserRouter>
			</AuthContext.Provider>
		);

		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: /^Save Post$/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith("/api/forum/post-1/bookmark", expect.objectContaining({ method: "PUT" }));
		});

		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		await waitFor(() => {
			expect(screen.getByRole("menuitem", { name: /Unsave Post/i })).toBeInTheDocument();
		});
	});

	it("Bug #15 (client): guards toggleBookmark against duplicate concurrent requests while in flight", async () => {
		let resolveRequest;
		apiFetch.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveRequest = resolve;
				})
		);

		render(
			<AuthContext.Provider value={{ user: mockUser, token: "tok" }}>
				<BrowserRouter>
					<PostCard post={basePost} currentUser={mockUser} isBookmarked={false} />
				</BrowserRouter>
			</AuthContext.Provider>
		);

		// Trigger first bookmark click (stays in flight)
		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: /^Save Post$/i }));

		// Re-open menu and click again while first PUT is still pending
		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: /^Save Post$/i }));

		expect(apiFetch).toHaveBeenCalledTimes(1);

		resolveRequest({
			ok: true,
			json: async () => ({ isBookmarked: true, isSaved: true }),
		});
		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledTimes(1);
		});
	});
});
