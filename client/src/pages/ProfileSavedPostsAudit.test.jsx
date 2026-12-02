import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Profile from "./Profile";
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
vi.mock("react-hot-toast", () => {
	const fn = vi.fn();
	fn.success = vi.fn();
	fn.error = vi.fn();
	return { default: fn, toast: fn };
});

const currentUser = { id: "user-alice", _id: "user-alice", name: "Bot Alice", role: "user" };

const renderProfile = (initialPath) => {
	const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return render(
		<QueryClientProvider client={qc}>
			<AuthContext.Provider value={{ user: currentUser, setUser: vi.fn(), setToastMessage: vi.fn() }}>
				<MemoryRouter initialEntries={[initialPath]}>
					<Routes>
						<Route path="/profile/:id?" element={<Profile />} />
					</Routes>
				</MemoryRouter>
			</AuthContext.Provider>
		</QueryClientProvider>
	);
};

describe("Profile.jsx Saved Posts Audit (Bug #6)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("shows Unsave Post for an already-bookmarked post on own profile and flips label when toggling Save/Unsave", async () => {
		apiFetch.mockImplementation(async (url, opts) => {
			if (url === "/api/profile") {
				return {
					ok: true,
					json: async () => ({
						_id: "user-alice",
						name: "Bot Alice",
						friends: [],
						bookmarkedPosts: ["post-saved"],
						savedPosts: ["post-saved"],
					}),
				};
			}
			if (url === "/api/forum/user/user-alice") {
				return {
					ok: true,
					json: async () => ([
						{ _id: "post-saved", authorId: "user-alice", authorName: "Bot Alice", title: "Already Saved", content: "Body 1", reactions: [], comments: [] },
						{ _id: "post-unsaved", authorId: "user-alice", authorName: "Bot Alice", title: "Not Yet Saved", content: "Body 2", reactions: [], comments: [] },
					]),
				};
			}
			if (url === "/api/forum/post-unsaved/bookmark" && opts?.method === "PUT") {
				return {
					ok: true,
					json: async () => ({ isBookmarked: true, isSaved: true, bookmarkedPosts: ["post-saved", "post-unsaved"], savedPosts: ["post-saved", "post-unsaved"] }),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderProfile("/profile");

		await waitFor(() => {
			expect(screen.getByText("Already Saved")).toBeInTheDocument();
			expect(screen.getByText("Not Yet Saved")).toBeInTheDocument();
		});

		const moreButtons = screen.getAllByRole("button", { name: "More options" });

		// First card is already bookmarked -> menu must show "Unsave Post"
		fireEvent.click(moreButtons[0]);
		await waitFor(() => {
			expect(screen.getByRole("menuitem", { name: /Unsave Post/i })).toBeInTheDocument();
		});
		fireEvent.keyDown(document.activeElement, { key: "Escape" });

		// Second card is unsaved -> clicking Save Post flips its menu label to "Unsave Post"
		fireEvent.click(moreButtons[1]);
		const saveItem = await screen.findByRole("menuitem", { name: /^Save Post$/i });
		fireEvent.click(saveItem);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith("/api/forum/post-unsaved/bookmark", expect.objectContaining({ method: "PUT" }));
		});

		fireEvent.click(moreButtons[1]);
		await waitFor(() => {
			expect(screen.getByRole("menuitem", { name: /Unsave Post/i })).toBeInTheDocument();
		});
	});

	it("shows Unsave Post on another user's profile when the signed-in viewer has saved that post", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/profile") {
				return {
					ok: true,
					json: async () => ({
						_id: "user-alice",
						name: "Bot Alice",
						bookmarkedPosts: ["bob-post-1"],
						savedPosts: ["bob-post-1"],
					}),
				};
			}
			if (url === "/api/profile/user-bob") {
				// Public profile of Bob does NOT expose bookmarkedPosts/savedPosts
				return {
					ok: true,
					json: async () => ({
						_id: "user-bob",
						name: "Bot Bob",
						friends: ["user-alice"],
					}),
				};
			}
			if (url === "/api/forum/user/user-bob") {
				return {
					ok: true,
					json: async () => ([
						{ _id: "bob-post-1", authorId: "user-bob", authorName: "Bot Bob", title: "Bob Rally Post", content: "Body", reactions: [], comments: [] },
					]),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderProfile("/profile/user-bob");

		await waitFor(() => {
			expect(screen.getByText("Bob Rally Post")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		await waitFor(() => {
			expect(screen.getByRole("menuitem", { name: /Unsave Post/i })).toBeInTheDocument();
		});
	});
});
