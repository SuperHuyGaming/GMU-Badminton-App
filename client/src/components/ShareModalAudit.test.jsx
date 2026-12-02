import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ShareModal from "./ShareModal";
import apiFetch from "../utils/api";
import { toast } from "react-hot-toast";

let mockIsPhone = false;
vi.mock("@mui/material", async () => {
	const actual = await vi.importActual("@mui/material");
	return {
		...actual,
		useMediaQuery: () => mockIsPhone,
	};
});

vi.mock("../utils/api", () => ({
	default: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
	toast: Object.assign(vi.fn(), {
		success: vi.fn(),
		error: vi.fn(),
	}),
}));

describe("ShareModal Audit Tests (Bugs #1, #2, #7, #8, #10, #12)", () => {
	const mockPost = {
		_id: "post-101",
		authorId: "author-1",
		authorName: "Bot Alice",
		authorPic: "https://cdn.example.com/alice.jpg",
		title: "Public Doubles Session",
		content: "Come play at RAC tonight!",
		category: "find_partner",
		visibility: "PUBLIC",
		imageUrls: ["https://cdn.example.com/court.jpg"],
	};

	const mockUser = {
		id: "user-2",
		name: "Bot Bob",
		profilePic: "https://cdn.example.com/bob.jpg",
	};

	beforeEach(() => {
		vi.clearAllMocks();
		mockIsPhone = false;
	});

	it("Bug #1: disables Share to Feed for non-public (FRIENDS_ONLY / ONLY_ME) posts", () => {
		const { rerender } = render(
			<ShareModal open={true} onClose={vi.fn()} post={{ ...mockPost, visibility: "FRIENDS_ONLY" }} currentUser={mockUser} />
		);
		expect(screen.getByTestId("share-to-feed-btn")).toBeDisabled();

		rerender(
			<ShareModal open={true} onClose={vi.fn()} post={{ ...mockPost, visibility: "ONLY_ME" }} currentUser={mockUser} />
		);
		expect(screen.getByTestId("share-to-feed-btn")).toBeDisabled();
	});

	it("Bug #2 & #7: sends sharedThought, stays within 200-char title limit, and does not copy original title into repost title", async () => {
		const longTitle = "SecretTitle".repeat(20).slice(0, 200);
		apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ _id: "r1" }) });

		render(
			<ShareModal open={true} onClose={vi.fn()} post={{ ...mockPost, title: longTitle }} currentUser={mockUser} />
		);

		fireEvent.change(screen.getByTestId("share-thoughts-input"), { target: { value: "My quote note" } });
		fireEvent.click(screen.getByTestId("share-to-feed-btn"));

		await waitFor(() => expect(apiFetch).toHaveBeenCalled());
		const body = JSON.parse(apiFetch.mock.calls[0][1].body);
		expect(body.title.length).toBeLessThanOrEqual(200);
		expect(body.title).not.toContain("SecretTitle");
		expect(body.sharedThought).toBe("My quote note");
	});

	it("Bug #8: unwraps a repost card to preview and submit the root original post", async () => {
		const repostCard = {
			_id: "repost-202",
			authorId: "user-3",
			authorName: "Bot Charlie",
			title: "Repost by Bot Charlie",
			content: "Charlie thought",
			visibility: "PUBLIC",
			originalPostId: "post-101",
			originalPost: mockPost,
		};
		apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ _id: "repost-203" }) });

		render(<ShareModal open={true} onClose={vi.fn()} post={repostCard} currentUser={mockUser} />);

		expect(screen.getByText("Bot Alice")).toBeInTheDocument();
		expect(screen.getByText("Public Doubles Session")).toBeInTheDocument();

		fireEvent.click(screen.getByTestId("share-to-feed-btn"));
		await waitFor(() => expect(apiFetch).toHaveBeenCalled());
		const body = JSON.parse(apiFetch.mock.calls[0][1].body);
		expect(body.originalPostId).toBe("post-101");
	});

	it("Bug #10a: does not toast copy success when navigator.clipboard is unavailable", async () => {
		const origClipboard = navigator.clipboard;
		const origExecCommand = document.execCommand;
		Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
		document.execCommand = vi.fn().mockReturnValue(false);

		try {
			render(<ShareModal open={true} onClose={vi.fn()} post={mockPost} currentUser={mockUser} />);
			fireEvent.click(screen.getByTestId("copy-link-btn"));

			await waitFor(() => {
				expect(toast.success).not.toHaveBeenCalled();
				expect(toast).toHaveBeenCalledWith(expect.stringContaining("/post/post-101"));
			});
		} finally {
			Object.defineProperty(navigator, "clipboard", { value: origClipboard, configurable: true });
			document.execCommand = origExecCommand;
		}
	});

	it("Bug #10b: informs the user instead of toasting shared when repost is quarantined", async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({ quarantined: true, pendingReview: true, message: "Post submitted for review." }),
		});

		render(<ShareModal open={true} onClose={vi.fn()} post={mockPost} currentUser={mockUser} />);
		fireEvent.click(screen.getByTestId("share-to-feed-btn"));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalled();
			expect(toast.success).not.toHaveBeenCalled();
			expect(toast).toHaveBeenCalledWith(expect.stringMatching(/review/i));
		});
	});

	it("Bug #10c: resets draft thoughts when closing or switching posts", () => {
		const { rerender } = render(
			<ShareModal open={true} onClose={vi.fn()} post={mockPost} currentUser={mockUser} />
		);

		const input = screen.getByTestId("share-thoughts-input");
		fireEvent.change(input, { target: { value: "Stale draft text" } });
		expect(input.value).toBe("Stale draft text");

		rerender(<ShareModal open={false} onClose={vi.fn()} post={mockPost} currentUser={mockUser} />);
		rerender(<ShareModal open={true} onClose={vi.fn()} post={mockPost} currentUser={mockUser} />);
		expect(screen.getByTestId("share-thoughts-input").value).toBe("");
	});

	it("Bug #12: renders readable category label instead of raw enum and removes rounded corners + adds safe-area bottom inset on phones", () => {
		mockIsPhone = true;
		render(<ShareModal open={true} onClose={vi.fn()} post={mockPost} currentUser={mockUser} />);

		expect(screen.getByText("Find Players")).toBeInTheDocument();
		expect(screen.queryByText("find_partner")).not.toBeInTheDocument();

		const dialog = screen.getByRole("dialog");
		const dialogStyle = window.getComputedStyle(dialog);
		expect(dialogStyle.borderRadius).toBe("0px");

		const actionsEl = screen.getByTestId("share-to-feed-btn").closest(".MuiDialogActions-root");
		expect(actionsEl).toBeTruthy();
		expect(window.getComputedStyle(actionsEl).paddingBottom).toContain("safe-area-inset-bottom");
	});
});
