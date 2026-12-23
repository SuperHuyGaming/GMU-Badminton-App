import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { toast } from "react-hot-toast";
import TournamentApprovals from "./TournamentApprovals";
import apiFetch from "../../utils/api";
import { getLocalToday } from "./tournamentApprovalUtils";

vi.mock("../../utils/api", () => ({
	default: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
	toast: {
		success: vi.fn(),
		error: vi.fn(),
	},
}));

function offsetCalendarDay(daysFromToday) {
	const d = new Date();
	d.setDate(d.getDate() + daysFromToday);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

function futureIso(daysAhead) {
	return `${offsetCalendarDay(daysAhead)}T00:00:00.000Z`;
}

function pastIso(daysAgo) {
	return `${offsetCalendarDay(-daysAgo)}T00:00:00.000Z`;
}

const buildMockProposals = () => [
	{
		_id: "prop-high-1",
		tournamentName: "Mason Open 2026",
		date: futureIso(30),
		location: "RAC Gym, Fairfax, VA",
		entryFee: "$25",
		registrationLink: "https://masonbadminton.com/register/open",
		skillLevels: ["Intermediate", "Advanced"],
		registrationDeadline: futureIso(25),
		sourceUrl: "https://instagram.com/p/mason-open-2026",
		confidenceScore: 94,
		status: "pending",
		rawCaption:
			"🏸 Mason Open 2026 is officially live! Nov 20 at RAC Gym. $25 entry fee. Register at link in bio.",
		scrapedImageUrls: ["https://images.unsplash.com/photo-1626224583764-f87db24ac4ea"],
		sourceLinks: ["https://masonbadminton.com/register/open"],
		createdAt: "2026-10-01T12:00:00.000Z",
	},
	{
		_id: "prop-low-2",
		tournamentName: "DMV Fall Racket Fest",
		date: futureIso(45),
		location: "TBD",
		entryFee: "",
		registrationLink: "",
		skillLevels: ["Open"],
		registrationDeadline: null,
		sourceUrl: "https://instagram.com/p/dmv-fall-racket",
		confidenceScore: 62,
		status: "pending",
		rawCaption: "Tentative fall tournament coming up in DMV area. Details soon.",
		scrapedImageUrls: [],
		sourceLinks: [],
		createdAt: "2026-10-02T08:00:00.000Z",
	},
];

const renderComponent = () =>
	render(
		<MemoryRouter>
			<TournamentApprovals />
		</MemoryRouter>
	);

describe("TournamentApprovals Admin Page Component", () => {
	let originalMatchMedia;

	beforeEach(() => {
		vi.clearAllMocks();
		originalMatchMedia = window.matchMedia;
		window.matchMedia = (query) => ({
			matches: false,
			media: query,
			addEventListener() {},
			removeEventListener() {},
			addListener() {},
			removeListener() {},
		});
	});

	afterEach(() => {
		window.matchMedia = originalMatchMedia;
		vi.restoreAllMocks();
	});

	it("1. Review queue renders proposals fetched from API", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => mockProposals,
		});

		renderComponent();

		expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
			expect(screen.getByText("DMV Fall Racket Fest")).toBeInTheDocument();
		});

		expect(screen.getByText("RAC Gym, Fairfax, VA")).toBeInTheDocument();
		expect(screen.getByText("$25")).toBeInTheDocument();
		expect(screen.getByText("94%")).toBeInTheDocument();
		expect(screen.getByText("Likely right")).toBeInTheDocument();
		expect(screen.getByText("62%")).toBeInTheDocument();
		expect(screen.getByText("Double-check")).toBeInTheDocument();
	});

	it("2. Low certainty (< 80) proposal renders warning highlight", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => mockProposals,
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("DMV Fall Racket Fest")).toBeInTheDocument();
		});

		expect(
			screen.getByText(/Some entries below have low certainty \(under 80%/i)
		).toBeInTheDocument();
		expect(screen.getByText("Needs a closer look")).toBeInTheDocument();
	});

	it("3. Review dialog opens on click, displaying original flyer/caption and pre-filled form", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => mockProposals,
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		});

		const reviewButtons = screen.getAllByRole("button", { name: /Review/i });
		fireEvent.click(reviewButtons[0]);

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(screen.getByText("Original post")).toBeInTheDocument();
		expect(
			screen.getByText(/🏸 Mason Open 2026 is officially live!/i)
		).toBeInTheDocument();

		const flyerImg = screen.getByAltText("Tournament flyer");
		expect(flyerImg).toBeInTheDocument();
		expect(flyerImg).toHaveAttribute(
			"src",
			"https://images.unsplash.com/photo-1626224583764-f87db24ac4ea"
		);

		expect(screen.getByText("Tournament details")).toBeInTheDocument();
		expect(screen.getByDisplayValue("Mason Open 2026")).toBeInTheDocument();
		expect(screen.getByDisplayValue("RAC Gym, Fairfax, VA")).toBeInTheDocument();
		expect(screen.getByDisplayValue("$25")).toBeInTheDocument();
		expect(
			screen.getByDisplayValue("https://masonbadminton.com/register/open")
		).toBeInTheDocument();
		expect(screen.getByDisplayValue("Intermediate, Advanced")).toBeInTheDocument();
	});

	it("4. Approve button on upcoming item triggers POST /approve/:id immediately, toast success, and queue removal", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [...mockProposals],
				};
			}
			if (url.includes("/api/admin/tournaments/approve/prop-high-1")) {
				return {
					ok: true,
					json: async () => ({
						message: "Tournament approved and published successfully",
						tournament: { _id: "tourney-1", tournamentName: "Mason Open 2026" },
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		});

		const approveButtons = screen.getAllByRole("button", { name: /Approve/i });
		fireEvent.click(approveButtons[0]);

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/approve/prop-high-1",
				expect.objectContaining({ method: "POST" })
			);
			expect(toast.success).toHaveBeenCalledWith(
				"Tournament approved and published successfully"
			);
		});

		await waitFor(() => {
			expect(screen.queryByText("Mason Open 2026")).not.toBeInTheDocument();
		});
		expect(screen.getByText("DMV Fall Racket Fest")).toBeInTheDocument();
	});

	it("4b. Approve failure handles !res.ok and displays error toast without removing proposal", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [...mockProposals],
				};
			}
			if (url.includes("/api/admin/tournaments/approve/prop-high-1")) {
				return {
					ok: false,
					status: 500,
					json: async () => ({
						message: "Backend database timeout during approval",
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		});

		const approveButtons = screen.getAllByRole("button", { name: /Approve/i });
		fireEvent.click(approveButtons[0]);

		await waitFor(() => {
			expect(toast.error).toHaveBeenCalledWith("Backend database timeout during approval");
		});

		expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		expect(toast.success).not.toHaveBeenCalled();
	});

	it("4c. When another admin already decided, says so and shows what is still waiting", async () => {
		const mockProposals = buildMockProposals();
		let decided = false;
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => (decided ? mockProposals.filter((p) => p._id !== "prop-high-1") : [...mockProposals]) };
			}
			if (url.includes("/api/admin/tournaments/approve/prop-high-1")) {
				decided = true;
				const message = "This tournament was already rejected.";
				throw Object.assign(new Error(message), { status: 409, data: { message } });
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();
		await waitFor(() => expect(screen.getByText("Mason Open 2026")).toBeInTheDocument());
		fireEvent.click(screen.getAllByRole("button", { name: /Approve/i })[0]);

		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This tournament was already rejected."));
		await waitFor(() => expect(screen.queryByText("Mason Open 2026")).not.toBeInTheDocument());
	});

	it("5. Reject button opens ConfirmDialog, triggers POST /reject/:id, toast success, and queue removal", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [...mockProposals],
				};
			}
			if (url.includes("/api/admin/tournaments/reject/prop-low-2")) {
				return {
					ok: true,
					json: async () => ({
						message: "Tournament proposal rejected",
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("DMV Fall Racket Fest")).toBeInTheDocument();
		});

		const rejectButtons = screen.getAllByRole("button", { name: /Reject/i });
		fireEvent.click(rejectButtons[1]);

		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText("Reject this tournament?")).toBeInTheDocument();

		const reasonInput = within(dialog).getByLabelText(/Reason for rejecting \(optional\)/i);
		fireEvent.change(reasonInput, {
			target: { value: "Duplicate event posting" },
		});

		const confirmButton = within(dialog).getByRole("button", { name: /^Reject$/i });
		fireEvent.click(confirmButton);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/reject/prop-low-2",
				expect.objectContaining({
					method: "POST",
					body: JSON.stringify({ reason: "Duplicate event posting" }),
				})
			);
			expect(toast.success).toHaveBeenCalledWith("Tournament proposal rejected");
		});

		await waitFor(() => {
			expect(screen.queryByText("DMV Fall Racket Fest")).not.toBeInTheDocument();
		});
	});

	it("6. Save changes triggers PUT /:id with updated form data and updates state", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [...mockProposals],
				};
			}
			if (url.includes("/api/admin/tournaments/prop-low-2") && options?.method === "PUT") {
				const body = JSON.parse(options.body);
				return {
					ok: true,
					json: async () => ({
						message: "Tournament details updated successfully.",
						proposedTournament: {
							...mockProposals[1],
							...body,
						},
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("DMV Fall Racket Fest")).toBeInTheDocument();
		});

		const reviewButtons = screen.getAllByRole("button", { name: /Review/i });
		fireEvent.click(reviewButtons[1]);

		const locationInput = screen.getByLabelText(/^Location$/i);
		fireEvent.change(locationInput, {
			target: { value: "Capital Badminton Center" },
		});

		const feeInput = screen.getByLabelText(/Entry fee/i);
		fireEvent.change(feeInput, {
			target: { value: "$35" },
		});

		fireEvent.click(screen.getByRole("button", { name: /Save changes/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/prop-low-2",
				expect.objectContaining({
					method: "PUT",
					body: expect.stringContaining("Capital Badminton Center"),
				})
			);
			expect(toast.success).toHaveBeenCalledWith("Tournament details updated successfully.");
		});

		fireEvent.click(screen.getByLabelText("Close"));

		await waitFor(() => {
			expect(screen.getByText("Capital Badminton Center")).toBeInTheDocument();
		});
	});

	it("6b. Admin can edit flyer image link and original post text in review dialog", async () => {
		const mockProposals = buildMockProposals();
		let sentBody = null;
		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [...mockProposals],
				};
			}
			if (url.includes("/api/admin/tournaments/prop-high-1") && options?.method === "PUT") {
				sentBody = JSON.parse(options.body);
				return {
					ok: true,
					json: async () => ({
						message: "Tournament details updated successfully.",
						proposedTournament: {
							...mockProposals[0],
							...sentBody,
						},
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		});

		const reviewButtons = screen.getAllByRole("button", { name: /Review/i });
		fireEvent.click(reviewButtons[0]);

		fireEvent.change(screen.getByLabelText(/Flyer image link/i), {
			target: { value: "https://example.com/custom-flyer.png" },
		});

		fireEvent.change(screen.getByLabelText(/Original post text/i), {
			target: { value: "Updated caption: Open to all regional badminton enthusiasts!" },
		});

		fireEvent.click(screen.getByRole("button", { name: /Save changes/i }));

		await waitFor(() => {
			expect(sentBody).not.toBeNull();
			expect(sentBody.flyerImageUrl).toBe("https://example.com/custom-flyer.png");
			expect(sentBody.rawCaption).toBe(
				"Updated caption: Open to all regional badminton enthusiasts!"
			);
			expect(sentBody.scrapedImageUrls).toContain("https://example.com/custom-flyer.png");
		});
	});

	it("7. Add tournament button opens ManualTournamentDialog, submits, and calls API", async () => {
		const mockProposals = buildMockProposals();
		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [...mockProposals],
				};
			}
			if (url === "/api/admin/tournaments/manual" && options?.method === "POST") {
				return {
					ok: true,
					json: async () => ({
						message: "Tournament created successfully!",
						tournament: { _id: "manual-tourney-1" },
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Tournament approvals")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByRole("button", { name: /Add tournament/i }));

		expect(screen.getByText("Add a tournament")).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText(/Tournament name/i), {
			target: { value: "GMU Spring Invitational 2026" },
		});

		fireEvent.change(screen.getByLabelText(/^Location$/i), {
			target: { value: "EagleBank Arena" },
		});

		fireEvent.click(screen.getByRole("button", { name: /Publish tournament/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/manual",
				expect.objectContaining({
					method: "POST",
					body: expect.stringContaining("GMU Spring Invitational 2026"),
				})
			);
			expect(toast.success).toHaveBeenCalledWith("Tournament created successfully!");
		});
	});

	it("8. Empty queue state renders plain-English copy when no proposals exist", async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => [],
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("No tournaments waiting for review")).toBeInTheDocument();
		});

		expect(
			screen.getByText(/All found tournaments have been reviewed/i)
		).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: /Refresh/i }).length).toBeGreaterThan(0);
	});

	it("9. Clicking Find new tournaments calls /run-hunt and refreshes proposals", async () => {
		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [],
				};
			}
			if (
				url === "/api/admin/tournaments/discovery-queue/run-hunt" &&
				options?.method === "POST"
			) {
				return {
					ok: true,
					json: async () => ({
						message: "Autonomous Tournament Hunter completed cycle",
						result: {
							summary: {
								addedToQueue: 2,
								newProposalsCreated: 1,
							},
						},
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("No tournaments waiting for review")).toBeInTheDocument();
		});

		const hunterButtons = screen.getAllByRole("button", { name: /Find new tournaments/i });
		expect(hunterButtons.length).toBeGreaterThan(0);
		fireEvent.click(hunterButtons[0]);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/discovery-queue/run-hunt",
				expect.objectContaining({ method: "POST" })
			);
			expect(toast.success).toHaveBeenCalledWith(
				"Search complete: 2 found online, 1 ready for review."
			);
		});
	});

	it("10. Found online tab renders plain-English source & status labels and supports batch processing", async () => {
		const mockDiscoveryItems = [
			{
				_id: "disc-1",
				url: "https://www.tournamentsoftware.com/tournament/mid-atlantic",
				source: "tournamentsoftware",
				status: "PENDING_AI_REVIEW",
				discoveredAt: "2026-10-12T10:00:00.000Z",
			},
			{
				_id: "disc-2",
				url: "https://example.com/search-hit",
				sourceType: "GOOGLE_SEARCH",
				status: "APPROVED_BY_AI",
				discoveredAt: "2026-10-12T11:00:00.000Z",
			},
			{
				_id: "disc-3",
				url: "https://example.com/skipped-hit",
				sourceType: "FACEBOOK",
				status: "REJECTED_BY_AI",
				discoveredAt: "2026-10-12T12:00:00.000Z",
			},
		];

		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => [] };
			}
			if (
				url.startsWith("/api/admin/tournaments/discovery-queue") &&
				!url.includes("process") &&
				!url.includes("run-hunt")
			) {
				return {
					ok: true,
					json: async () => ({
						items: mockDiscoveryItems,
						totalCount: 3,
					}),
				};
			}
			if (
				url === "/api/admin/tournaments/discovery-queue/process" &&
				options?.method === "POST"
			) {
				return {
					ok: true,
					json: async () => ({
						message: "Discovery queue processing complete",
						result: {
							processed: 3,
							approved: 1,
							rejected: 2,
							duplicates: 0,
							pausedDueToHeapPressure: false,
						},
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByRole("tab", { name: /Found online/i })).toBeInTheDocument();
		});

		fireEvent.click(screen.getByRole("tab", { name: /Found online/i }));

		await waitFor(() => {
			expect(
				screen.getByText("https://www.tournamentsoftware.com/tournament/mid-atlantic")
			).toBeInTheDocument();
		});

		expect(screen.getByText("TournamentSoftware")).toBeInTheDocument();
		expect(screen.getByText("Google search")).toBeInTheDocument();
		expect(screen.getByText("Facebook")).toBeInTheDocument();

		const table = screen.getByRole("table", { name: "Found online list" });
		expect(within(table).getByText("Waiting to be checked")).toBeInTheDocument();
		expect(within(table).getByText("Sent for review")).toBeInTheDocument();
		expect(within(table).getByText("Skipped automatically")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Check next batch \(25\)/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/discovery-queue/process",
				expect.objectContaining({ method: "POST" })
			);
			expect(toast.success).toHaveBeenCalledWith(
				"Checked 3 web pages (1 ready for review)."
			);
		});
	});

	it("11. Renders warning alert and Use backup link button when proposal has expired linkStatus", async () => {
		const expiredProposal = {
			...buildMockProposals()[0],
			_id: "prop-expired-1",
			tournamentName: "NVBC Fall Smash 2026",
			linkStatus: "expired",
			linkStatusCode: 404,
			registrationLink: "https://novabadmintonacademy.com/events/smash-open-2026",
			fallbackRegistrationUrl: "https://novabadmintonacademy.com/",
		};

		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => [expiredProposal],
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("NVBC Fall Smash 2026")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByRole("button", { name: /Review/i }));

		expect(screen.getByTestId("expired-link-alert")).toBeInTheDocument();
		expect(screen.getByText(/Registration link looks broken/i)).toBeInTheDocument();

		const regLinkInput = screen.getByLabelText(/Registration link/i);
		expect(regLinkInput).toHaveValue("https://novabadmintonacademy.com/events/smash-open-2026");

		const fallbackBtn = screen.getByTestId("btn-use-verified-fallback");
		expect(fallbackBtn).toBeInTheDocument();
		fireEvent.click(fallbackBtn);

		expect(regLinkInput).toHaveValue("https://novabadmintonacademy.com/");
	});

	it("12. Renders disabled fallback button when proposal has expired linkStatus without fallbackRegistrationUrl", async () => {
		const expiredProposalNoFallback = {
			...buildMockProposals()[0],
			_id: "prop-expired-no-fallback",
			tournamentName: "DMV Spring Open 2026",
			linkStatus: "expired",
			linkStatusCode: 410,
			registrationLink: "https://badmintonclub.org/old-event",
			fallbackRegistrationUrl: "",
		};

		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => [expiredProposalNoFallback],
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("DMV Spring Open 2026")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByRole("button", { name: /Review/i }));

		expect(screen.getByTestId("expired-link-alert")).toBeInTheDocument();
		const fallbackBtn = screen.getByTestId("btn-use-verified-fallback");
		expect(fallbackBtn).toBeDisabled();
		expect(screen.getByText(/No backup link is saved for this tournament/i)).toBeInTheDocument();
	});

	it("13. In review dialog, clicking Approve and publish automatically saves edited flyer and caption before approving", async () => {
		const mockProposals = buildMockProposals();
		const calls = [];
		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					json: async () => [...mockProposals],
				};
			}
			if (url.includes("/api/admin/tournaments/prop-high-1") && options?.method === "PUT") {
				const body = JSON.parse(options.body);
				calls.push({ method: "PUT", url, body });
				return {
					ok: true,
					json: async () => ({
						message: "Tournament details updated successfully.",
						proposedTournament: {
							...mockProposals[0],
							...body,
						},
					}),
				};
			}
			if (
				url.includes("/api/admin/tournaments/approve/prop-high-1") &&
				options?.method === "POST"
			) {
				calls.push({ method: "POST", url });
				return {
					ok: true,
					json: async () => ({
						message: "Tournament approved and published!",
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		});

		const reviewButtons = screen.getAllByRole("button", { name: /Review/i });
		fireEvent.click(reviewButtons[0]);

		fireEvent.change(screen.getByLabelText(/Flyer image link/i), {
			target: { value: "https://example.com/updated-flyer.jpg" },
		});

		fireEvent.change(screen.getByLabelText(/Original post text/i), {
			target: { value: "Updated OCR caption with verified prize pool" },
		});

		fireEvent.click(screen.getByRole("button", { name: /Approve and publish/i }));

		await waitFor(() => {
			expect(calls.length).toBe(2);
			expect(calls[0].method).toBe("PUT");
			expect(calls[0].body.flyerImageUrl).toBe("https://example.com/updated-flyer.jpg");
			expect(calls[0].body.rawCaption).toBe("Updated OCR caption with verified prize pool");
			expect(calls[1].method).toBe("POST");
			expect(calls[1].url).toBe("/api/admin/tournaments/approve/prop-high-1");
		});

		await waitFor(() => {
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
			expect(screen.queryByText("Mason Open 2026")).not.toBeInTheDocument();
		});
	});

	it("14. Reset tournament lists opens ConfirmDialog, never calls window.confirm, calls POST /wipe-and-restart, and shows plain-English toast", async () => {
		const confirmSpy = vi.spyOn(window, "confirm");

		apiFetch.mockImplementation(async (url, opts) => {
			if (url === "/api/admin/tournaments/wipe-and-restart" && opts?.method === "POST") {
				return {
					ok: true,
					json: async () => ({
						message: "wiped and restarted successfully",
						result: {
							clearedDiscoveryQueue: 5,
							clearedProposedTournaments: 2,
							purgedTournaments: 1,
						},
					}),
				};
			}
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => [] };
			}
			return { ok: true, json: async () => [] };
		});

		renderComponent();

		const resetBtn = await screen.findByRole("button", { name: /Reset tournament lists/i });
		await waitFor(() => expect(resetBtn).toBeEnabled());
		fireEvent.click(resetBtn);

		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText("Reset tournament lists?")).toBeInTheDocument();
		expect(
			within(dialog).getByText(/erases all waiting tournament proposals/i)
		).toBeInTheDocument();
		expect(confirmSpy).not.toHaveBeenCalled();

		fireEvent.click(within(dialog).getByRole("button", { name: /^Reset lists$/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/wipe-and-restart",
				expect.objectContaining({ method: "POST" })
			);
			expect(toast.success).toHaveBeenCalledWith(
				"Lists reset: cleared 5 found online, 2 waiting, removed 1 old or invalid."
			);
		});
		expect(confirmSpy).not.toHaveBeenCalled();
	});

	it("15. Timezone-independent date-only UTC rendering, date inputs, local discovery timestamp, and yyyy-mm-dd save", async () => {
		const origToLocaleString = Date.prototype.toLocaleString;
		const toLocaleStringOptions = [];

		vi.spyOn(Date.prototype, "toLocaleString").mockImplementation(function (locales, options) {
			toLocaleStringOptions.push(options);
			return origToLocaleString.call(this, locales || "en-US", {
				...options,
				timeZone: options?.timeZone || "America/New_York",
			});
		});

		let savedBody = null;
		const fixedProposal = {
			...buildMockProposals()[0],
			_id: "prop-tz-1",
			tournamentName: "Timezone Check Open",
			date: "2026-11-21T00:00:00.000Z",
			registrationDeadline: "2026-11-15T00:00:00.000Z",
		};

		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => [fixedProposal] };
			}
			if (url.includes("/api/admin/tournaments/prop-tz-1") && options?.method === "PUT") {
				savedBody = JSON.parse(options.body);
				return {
					ok: true,
					json: async () => ({
						message: "Saved",
						proposedTournament: { ...fixedProposal, ...savedBody },
					}),
				};
			}
			if (url.startsWith("/api/admin/tournaments/discovery-queue")) {
				return {
					ok: true,
					json: async () => ({
						items: [
							{
								_id: "disc-tz-1",
								url: "https://example.com/tz",
								sourceType: "GOOGLE_SEARCH",
								status: "PENDING_AI_REVIEW",
								discoveredAt: "2026-11-21T02:00:00.000Z",
							},
						],
						totalCount: 1,
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Timezone Check Open")).toBeInTheDocument();
		});

		// The saved day, whatever time zone this runs in.
		expect(screen.getByText("Nov 21, 2026")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Review/i }));
		expect(screen.getByLabelText(/Tournament date/i)).toHaveValue("2026-11-21");
		expect(screen.getByLabelText(/Registration deadline/i)).toHaveValue("2026-11-15");

		fireEvent.click(screen.getByRole("button", { name: /Save changes/i }));
		await waitFor(() => {
			expect(savedBody).not.toBeNull();
			expect(savedBody.date).toBe("2026-11-21T00:00:00.000Z");
			expect(savedBody.registrationDeadline).toBe("2026-11-15T00:00:00.000Z");
		});

		// Close is off until the save ends.
		await waitFor(() => expect(screen.getByLabelText("Close")).toBeEnabled());
		fireEvent.click(screen.getByLabelText("Close"));
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		});
		fireEvent.click(screen.getByRole("tab", { name: /Found online/i }));

		await waitFor(() => {
			expect(screen.getByText("https://example.com/tz")).toBeInTheDocument();
		});
		// Local discovery timestamp must NOT force timeZone: "UTC"
		expect(toLocaleStringOptions.length).toBeGreaterThan(0);
		expect(toLocaleStringOptions.every((opts) => opts?.timeZone !== "UTC")).toBe(true);
	});

	it("16. Past, today, and no-date-yet sorting, labels, and approval confirmations", async () => {
		const todayDay = getLocalToday(new Date());
		const pastProposal = {
			...buildMockProposals()[0],
			_id: "prop-past-1",
			tournamentName: "Old Spring Open",
			date: pastIso(10),
		};
		const missingDateProposal = {
			...buildMockProposals()[0],
			_id: "prop-missing-1",
			tournamentName: "Mystery Date Cup",
			date: null,
		};
		const todayProposal = {
			...buildMockProposals()[0],
			_id: "prop-today-1",
			tournamentName: "Today Classic",
			date: `${todayDay}T00:00:00.000Z`,
		};

		const approvedUrls = [];
		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return {
					ok: true,
					// Returned intentionally out of order: past first, missing second, today last
					json: async () => [pastProposal, missingDateProposal, todayProposal],
				};
			}
			if (url.includes("/api/admin/tournaments/approve/") && options?.method === "POST") {
				approvedUrls.push(url);
				return { ok: true, json: async () => ({ message: "Approved" }) };
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Today Classic")).toBeInTheDocument();
		});

		const rows = screen.getAllByRole("row");
		// Row 0 = header; Row 1 = today (upcoming), Row 2 = missing date, Row 3 = past
		expect(within(rows[1]).getByText("Today Classic")).toBeInTheDocument();
		expect(within(rows[1]).queryByText("Already over")).not.toBeInTheDocument();
		expect(within(rows[2]).getByText("Mystery Date Cup")).toBeInTheDocument();
		expect(within(rows[2]).getByText("No date yet")).toBeInTheDocument();
		expect(within(rows[3]).getByText("Old Spring Open")).toBeInTheDocument();
		expect(within(rows[3]).getByText("Already over")).toBeInTheDocument();

		// Approving a past item opens ConfirmDialog before calling POST /approve
		fireEvent.click(screen.getByRole("button", { name: "Approve Old Spring Open" }));
		expect(approvedUrls).toHaveLength(0);
		let dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText("Publish past tournament?")).toBeInTheDocument();
		fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		});

		// Approving a missing-date item opens ConfirmDialog before calling POST /approve
		fireEvent.click(screen.getByRole("button", { name: "Approve Mystery Date Cup" }));
		expect(approvedUrls).toHaveLength(0);
		dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText("Publish tournament without a date?")).toBeInTheDocument();
		fireEvent.click(within(dialog).getByRole("button", { name: "Publish anyway" }));

		await waitFor(() => {
			expect(approvedUrls).toEqual(["/api/admin/tournaments/approve/prop-missing-1"]);
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		});

		// In Review dialog, changing an upcoming proposal's date to a past date triggers ConfirmDialog
		fireEvent.click(screen.getByRole("button", { name: "Review Today Classic" }));
		fireEvent.change(screen.getByLabelText(/Tournament date/i), {
			target: { value: offsetCalendarDay(-5) },
		});
		fireEvent.click(screen.getByRole("button", { name: /Approve and publish/i }));

		expect(approvedUrls).toHaveLength(1);
		expect(screen.getByText("Publish past tournament?")).toBeInTheDocument();
	});

	it("17. Bulk approve with past and missing dates shows exact counts in ConfirmDialog, and bulk reject uses ConfirmDialog", async () => {
		const confirmSpy = vi.spyOn(window, "confirm");
		const pastProposal = {
			...buildMockProposals()[0],
			_id: "prop-past-bulk",
			tournamentName: "Past Bulk Open",
			date: pastIso(5),
		};
		const missingProposal = {
			...buildMockProposals()[0],
			_id: "prop-missing-bulk",
			tournamentName: "Missing Bulk Open",
			date: "",
		};

		apiFetch.mockImplementation(async (url, options) => {
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => [pastProposal, missingProposal] };
			}
			if (url.includes("/api/admin/tournaments/reject/") && options?.method === "POST") {
				return { ok: true, json: async () => ({ message: "Rejected" }) };
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await waitFor(() => {
			expect(screen.getByText("Past Bulk Open")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByLabelText("Select all pending tournaments"));

		fireEvent.click(screen.getByRole("button", { name: /Approve selected \(2\)/i }));
		const approveDialog = screen.getByRole("dialog");
		expect(
			within(approveDialog).getByText(/1 tournament is already over and 1 tournament has no date yet/i)
		).toBeInTheDocument();
		expect(confirmSpy).not.toHaveBeenCalled();

		fireEvent.click(within(approveDialog).getByRole("button", { name: "Cancel" }));

		fireEvent.click(screen.getByRole("button", { name: /Reject selected \(2\)/i }));
		const rejectDialog = screen.getByRole("dialog");
		expect(within(rejectDialog).getByText("Reject selected tournaments?")).toBeInTheDocument();
		fireEvent.click(within(rejectDialog).getByRole("button", { name: /^Reject 2$/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/reject/prop-past-bulk",
				expect.objectContaining({ method: "POST" })
			);
			expect(apiFetch).toHaveBeenCalledWith(
				"/api/admin/tournaments/reject/prop-missing-bulk",
				expect.objectContaining({ method: "POST" })
			);
		});
		expect(confirmSpy).not.toHaveBeenCalled();
	});

	it("18. Offline (status: 0) resilience on fetch and approve keeps proposal in list and shows error alert", async () => {
		apiFetch.mockResolvedValueOnce({ ok: false, status: 0 });

		renderComponent();

		await waitFor(() => {
			expect(
				screen.getByText("Could not reach the server. Please try again.")
			).toBeInTheDocument();
		});
		expect(screen.queryByText("No tournaments waiting for review")).not.toBeInTheDocument();

		// Retry succeeds with an upcoming proposal, then approve fails offline
		const upcomingProposal = buildMockProposals()[0];
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => [upcomingProposal] };
			}
			if (url.includes("/api/admin/tournaments/approve/")) {
				return { ok: false, status: 0 };
			}
			return { ok: true, json: async () => ({}) };
		});

		fireEvent.click(screen.getByRole("button", { name: "Try again" }));

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByRole("button", { name: /Approve/i }));

		await waitFor(() => {
			expect(toast.error).toHaveBeenCalledWith(
				"Could not reach the server. Please try again."
			);
		});
		expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
	});

	it("19. Responsive phone view renders <ul>/<li> rows for both tabs", async () => {
		window.matchMedia = (query) => ({
			matches: query.includes("max-width"),
			media: query,
			addEventListener() {},
			removeEventListener() {},
			addListener() {},
			removeListener() {},
		});

		const mockProposals = buildMockProposals();
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => mockProposals };
			}
			if (url.startsWith("/api/admin/tournaments/discovery-queue")) {
				return {
					ok: true,
					json: async () => ({
						items: [
							{
								_id: "disc-mobile-1",
								url: "https://example.com/mobile-event",
								sourceType: "GOOGLE_SEARCH",
								status: "PENDING_AI_REVIEW",
								discoveredAt: "2026-10-12T10:00:00.000Z",
							},
						],
						totalCount: 1,
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		// The back arrow now lives in the sticky top bar (Navbar), not in the page.
		expect(screen.queryByRole("link", { name: /^Admin$/i })).not.toBeInTheDocument();

		await waitFor(() => {
			expect(screen.getByText("Mason Open 2026")).toBeInTheDocument();
		});

		expect(screen.queryByRole("table")).not.toBeInTheDocument();
		const proposalsList = screen.getByRole("list", { name: "Pending tournament approvals" });
		expect(within(proposalsList).getAllByRole("listitem")).toHaveLength(2);
		expect(screen.getAllByRole("button", { name: /Review/i })).toHaveLength(2);
		expect(screen.getAllByRole("button", { name: /Approve/i })).toHaveLength(2);
		expect(screen.getAllByRole("button", { name: /Reject/i })).toHaveLength(2);

		fireEvent.click(screen.getByRole("tab", { name: /Found online/i }));

		await waitFor(() => {
			expect(screen.getByText("https://example.com/mobile-event")).toBeInTheDocument();
		});
		expect(screen.queryByRole("table")).not.toBeInTheDocument();
		const discoveryList = screen.getByRole("list", { name: "Found online list" });
		expect(within(discoveryList).getAllByRole("listitem")).toHaveLength(1);
	});

	it("does not turn non-HTTP source or discovery addresses into clickable links", async () => {
		const proposalWithNonHttp = {
			...buildMockProposals()[0],
			_id: "prop-nonhttp",
			tournamentName: "Checked Link Open 2027",
			sourceUrl: "ftp://example.com/post",
			sourceLinks: ["ftp://example.com/other", "https://masonbadminton.com/valid"],
		};

		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") {
				return { ok: true, json: async () => [proposalWithNonHttp] };
			}
			if (url.startsWith("/api/admin/tournaments/discovery-queue")) {
				return {
					ok: true,
					json: async () => ({
						items: [
							{
								_id: "disc-nonhttp",
								url: "ftp://example.com/discovered",
								sourceType: "GOOGLE_SEARCH",
								status: "PENDING_AI_REVIEW",
								discoveredAt: "2026-10-12T10:00:00.000Z",
							},
						],
						totalCount: 1,
					}),
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderComponent();

		await screen.findByText("Checked Link Open 2027");
		expect(screen.queryByRole("link", { name: /example\.com/i })).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Review Checked Link Open 2027/i }));
		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).queryByRole("link", { name: /ftp:\/\/example\.com/i })).not.toBeInTheDocument();
		expect(within(dialog).getByRole("link", { name: "https://masonbadminton.com/valid" })).toHaveAttribute(
			"href",
			"https://masonbadminton.com/valid"
		);

		fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
		fireEvent.click(await screen.findByRole("tab", { name: /Found online/i }));
		await screen.findByText("ftp://example.com/discovered");
		expect(screen.queryByRole("link", { name: "ftp://example.com/discovered" })).not.toBeInTheDocument();
	});

	it("filters flyer previews through toSafeImageSrc and restricts uploads to PNG, JPEG, WebP, and GIF", async () => {
		const unsafeFlyerProposal = {
			...buildMockProposals()[0],
			_id: "prop-unsafe-flyer",
			tournamentName: "Flyer Safety Open 2027",
			flyerImageUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
			scrapedImageUrls: ["data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="],
		};

		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => [unsafeFlyerProposal],
		});

		renderComponent();

		await screen.findByText("Flyer Safety Open 2027");
		fireEvent.click(screen.getByRole("button", { name: /Review Flyer Safety Open 2027/i }));
		const dialog = await screen.findByRole("dialog");

		// Unsafe SVG data URI is not rendered as an <img>
		expect(within(dialog).queryByAltText("Tournament flyer")).not.toBeInTheDocument();

		// Safe raster data URI renders as an <img>
		const safePng = "data:image/png;base64,iVBORw0KGgo=";
		const flyerInput = within(dialog).getByLabelText(/Flyer image link/i);
		fireEvent.change(flyerInput, { target: { value: safePng } });
		expect(within(dialog).getByAltText("Tournament flyer")).toHaveAttribute("src", safePng);

		// File input only accepts PNG, JPEG, WebP, and GIF
		const fileInput = dialog.querySelector('input[type="file"]');
		expect(fileInput).toHaveAttribute("accept", "image/png,image/jpeg,image/webp,image/gif");

		// Uploading an SVG file is rejected without replacing the flyer
		const svgFile = new File(["<svg/>"], "flyer.svg", { type: "image/svg+xml" });
		fireEvent.change(fileInput, { target: { files: [svgFile] } });
		expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/PNG, JPEG, WebP, or GIF/i));
		expect(flyerInput).toHaveValue(safePng);
	});
});

describe("ProposalReviewDialog flyer upload", () => {
	it("uploads the flyer and keeps only its address", async () => {
		const proposal = { ...buildMockProposals()[0], _id: "prop-flyer", tournamentName: "Flyer Open 2027" };
		const uploaded = "https://res.cloudinary.com/x/flyer.jpg";
		apiFetch.mockImplementation(async (url) => {
			if (url === "/api/admin/tournaments/proposed") return { ok: true, json: async () => [proposal] };
			if (url === "/api/upload/image") return { ok: true, json: async () => ({ imageUrl: uploaded }) };
			return { ok: true, json: async () => ({}) };
		});
		render(<MemoryRouter><TournamentApprovals /></MemoryRouter>);
		await screen.findByText("Flyer Open 2027");
		fireEvent.click(screen.getByRole("button", { name: /Review Flyer Open 2027/i }));
		const dialog = await screen.findByRole("dialog");
		const file = new File(["x"], "flyer.png", { type: "image/png" });
		fireEvent.change(dialog.querySelector('input[type="file"]'), { target: { files: [file] } });
		await waitFor(() => expect(within(dialog).getByLabelText(/Flyer image link/i)).toHaveValue(uploaded));
		const [, options] = apiFetch.mock.calls.find(([url]) => url === "/api/upload/image");
		expect(options.body.get("type")).toBe("postAttachment");
	});
});
