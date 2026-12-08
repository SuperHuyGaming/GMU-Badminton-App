// client/src/components/admin/FeedbackManager.test.jsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import FeedbackManager from "./FeedbackManager";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({
	default: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
	default: {
		success: vi.fn(),
		error: vi.fn(),
	},
}));

vi.mock("../../utils/socket", () => ({
	default: {
		on: vi.fn(),
		off: vi.fn(),
		emit: vi.fn(),
	},
}));

describe("FeedbackManager Component", () => {
	const mockFeedback = [
		{
			_id: "fb_101",
			type: "bug",
			severity: "critical",
			title: "Authentication loop on login",
			description: "Users are redirected back to login page when clicking submit.",
			userName: "Charlie Shuttler",
			userEmail: "charlie@gmu.edu",
			pageUrl: "/auth",
			status: "pending",
			adminNotes: "",
			images: ["https://example.com/login-loop.png"],
			createdAt: new Date().toISOString(),
		},
		{
			_id: "fb_102",
			type: "feature",
			severity: "medium",
			title: "Add export to iCal feature",
			description: "Allow players to sync tournament schedules with Google Calendar.",
			userName: "Dana Smash",
			userEmail: "dana@gmu.edu",
			pageUrl: "/tournaments",
			status: "resolved",
			adminNotes: "Implemented via /api/calendar route.",
			images: [],
			createdAt: new Date().toISOString(),
		},
	];

	beforeEach(() => {
		vi.clearAllMocks();
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => ({
				feedback: mockFeedback,
				counts: {
					total: 2,
					pending: 1,
					inProgress: 0,
					resolved: 1,
					dismissed: 0,
				},
			}),
		});
	});

	it("renders title, filter chips, submission rows, and photo badge", async () => {
		render(<FeedbackManager promptDelete={vi.fn()} />);

		await waitFor(() => {
			expect(screen.getByText("Authentication loop on login")).toBeInTheDocument();
			expect(screen.getByText("Add export to iCal feature")).toBeInTheDocument();
		});

		expect(screen.getByText("Charlie Shuttler")).toBeInTheDocument();
		expect(screen.getByText("/auth")).toBeInTheDocument();

		// Check for attached picture indicator
		expect(screen.getByText("1")).toBeInTheDocument();
	});

	it("filters feedback by clicking category chips", async () => {
		render(<FeedbackManager promptDelete={vi.fn()} />);

		await waitFor(() => {
			expect(screen.getByText("Authentication loop on login")).toBeInTheDocument();
		});

		const typeChip = screen.getByRole("button", { name: "Feature" });
		fireEvent.click(typeChip);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				expect.stringContaining("type=feature&scope=feature,feedback")
			);
		});
	});

	it("opens detailed inspection modal and displays attached pictures", async () => {
		render(<FeedbackManager promptDelete={vi.fn()} />);

		await waitFor(() => {
			expect(screen.getByText("Authentication loop on login")).toBeInTheDocument();
		});

		const viewButtons = screen.getAllByLabelText("View report details");
		fireEvent.click(viewButtons[0]);

		expect(screen.getByText("Detailed Report")).toBeInTheDocument();
		expect(
			screen.getAllByText("Users are redirected back to login page when clicking submit.")
		).toHaveLength(2);

		// Verify attached pictures are displayed
		expect(screen.getByText(/Attached Pictures/i)).toBeInTheDocument();
		const screenshotImg = screen.getByAltText("Screenshot 1");
		expect(screenshotImg).toBeInTheDocument();
		expect(screenshotImg).toHaveAttribute("src", "https://example.com/login-loop.png");

		expect(screen.getByPlaceholderText(/Add internal debugging notes/i)).toBeInTheDocument();
	});

	it("triggers promptDelete callback when delete icon is clicked", async () => {
		const mockPromptDelete = vi.fn();
		render(<FeedbackManager promptDelete={mockPromptDelete} />);

		await waitFor(() => {
			expect(screen.getByText("Authentication loop on login")).toBeInTheDocument();
		});

		const deleteButtons = screen.getAllByLabelText("Delete report");
		fireEvent.click(deleteButtons[0]);

		expect(mockPromptDelete).toHaveBeenCalledWith("feedback", "fb_101");
	});

	it("renders 'Reset Filters' button when filters are active and resets both filters to all", async () => {
		render(<FeedbackManager promptDelete={vi.fn()} />);

		await waitFor(() => {
			expect(screen.getByText("Authentication loop on login")).toBeInTheDocument();
		});

		// Initially both filters are "all", so Reset Filters should not be rendered
		expect(screen.queryByRole("button", { name: "Reset Filters" })).not.toBeInTheDocument();

		// Click a type chip
		const typeChip = screen.getByRole("button", { name: "Feature" });
		fireEvent.click(typeChip);

		// "Reset Filters" button should now be rendered
		const resetBtn = await screen.findByRole("button", { name: "Reset Filters" });
		expect(resetBtn).toBeInTheDocument();

		// Click Reset Filters
		fireEvent.click(resetBtn);

		// "Reset Filters" button should disappear
		await waitFor(() => {
			expect(screen.queryByRole("button", { name: "Reset Filters" })).not.toBeInTheDocument();
		});
	});

	it("asks only for bugs on the error reports page, and says so when they can't be loaded", async () => {
		apiFetch.mockRejectedValue(Object.assign(new Error("down"), { status: 500 }));
		render(<FeedbackManager kind="errors" promptDelete={vi.fn()} />);
		expect(await screen.findByText("Could not load the reports.")).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith("/api/feedback/admin?status=all&type=bug&scope=bug");
		expect(screen.queryByText("No feedback reports")).not.toBeInTheDocument();
	});
});
