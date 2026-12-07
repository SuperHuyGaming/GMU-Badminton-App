import { render, screen, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import VisitorStats from "./VisitorStats";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({
	default: vi.fn(),
}));

describe("VisitorStats", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "visible",
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("shows loading state then renders counts and counting-since date", async () => {
		let resolveFetch;
		apiFetch.mockReturnValue(
			new Promise((resolve) => {
				resolveFetch = resolve;
			})
		);

		render(<VisitorStats />);
		expect(screen.getByLabelText("Loading visitor stats")).toBeInTheDocument();

		await act(async () => {
			resolveFetch({
				ok: true,
				json: async () => ({
					online: 3,
					today: 18,
					last7Days: 94,
					total: 412,
					since: "2026-06-15T12:00:00.000Z",
				}),
			});
		});

		expect(apiFetch).toHaveBeenCalledWith("/api/admin/visits");
		expect(screen.getByText("Online now")).toBeInTheDocument();
		expect(screen.getByText("3")).toBeInTheDocument();
		expect(screen.getByText("Today")).toBeInTheDocument();
		expect(screen.getByText("18")).toBeInTheDocument();
		expect(screen.getByText("Last 7 days")).toBeInTheDocument();
		expect(screen.getByText("94")).toBeInTheDocument();
		expect(screen.getByText("All time")).toBeInTheDocument();
		expect(screen.getByText("412")).toBeInTheDocument();
		expect(
			screen.getByText("Counting since Jun 15, 2026. Bots and admins are not counted.")
		).toBeInTheDocument();
	});

	it("handles null since when no visits have been recorded yet", async () => {
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => ({
				online: 0,
				today: 0,
				last7Days: 0,
				total: 0,
				since: null,
			}),
		});

		render(<VisitorStats />);
		expect(
			await screen.findByText("No visits recorded yet. Bots and admins are not counted.")
		).toBeInTheDocument();
	});

	it("shows error state with a Retry button that reloads data", async () => {
		apiFetch.mockRejectedValueOnce(new Error("Server error"));
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				online: 1,
				today: 5,
				last7Days: 12,
				total: 30,
				since: "2026-07-01T12:00:00.000Z",
			}),
		});

		render(<VisitorStats />);

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent("Server error");

		fireEvent.click(screen.getByRole("button", { name: "Retry" }));

		expect(await screen.findByText("30")).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("refreshes every 30s while visible and pauses while hidden", async () => {
		vi.useFakeTimers();
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => ({
				online: 2,
				today: 4,
				last7Days: 10,
				total: 25,
				since: "2026-07-01T12:00:00.000Z",
			}),
		});

		render(<VisitorStats />);
		await act(async () => {
			await Promise.resolve();
		});
		expect(apiFetch).toHaveBeenCalledTimes(1);

		await act(async () => {
			vi.advanceTimersByTime(30000);
			await Promise.resolve();
		});
		expect(apiFetch).toHaveBeenCalledTimes(2);

		// Hidden tab pauses refreshes
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "hidden",
		});
		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});
		await act(async () => {
			vi.advanceTimersByTime(90000);
			await Promise.resolve();
		});
		expect(apiFetch).toHaveBeenCalledTimes(2);

		// Becoming visible triggers a refresh
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "visible",
		});
		await act(async () => {
			document.dispatchEvent(new Event("visibilitychange"));
			await Promise.resolve();
		});
		expect(apiFetch).toHaveBeenCalledTimes(3);
	});
});
