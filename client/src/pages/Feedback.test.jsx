import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Feedback from "./Feedback";
import { FeedbackProvider } from "../context/FeedbackContext";
import { AuthContext } from "../context/AuthContext";
import apiFetch from "../utils/api";
import { feedbackHref, readFromPage } from "../utils/feedbackLink";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderPage = (url) =>
	render(
		<MemoryRouter initialEntries={[url]}>
			<AuthContext.Provider value={{ user: { name: "Bob", email: "bob@example.com" } }}>
				<FeedbackProvider>
					<Feedback />
				</FeedbackProvider>
			</AuthContext.Provider>
		</MemoryRouter>
	);

describe("Feedback page", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		sessionStorage.clear();
	});

	it("sends the report with the page the visitor came from, then confirms and allows another", async () => {
		apiFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
		renderPage(feedbackHref("/tournaments"));

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText(/Subject \/ Title/), { target: { value: "Broken button" } });
		fireEvent.change(screen.getByLabelText(/Detailed Description/), { target: { value: "It does nothing" } });
		fireEvent.click(screen.getByRole("button", { name: "Submit Report" }));

		expect(await screen.findByText(/You can close this tab/)).toBeInTheDocument();
		expect(JSON.parse(apiFetch.mock.calls[0][1].body)).toMatchObject({ title: "Broken button", pageUrl: "/tournaments" });

		fireEvent.click(screen.getByRole("button", { name: "Send another report" }));
		await waitFor(() => expect(screen.getByLabelText(/Subject \/ Title/)).toHaveValue(""));
	});

	it("keeps what was typed when sending fails", async () => {
		apiFetch.mockResolvedValue({ ok: false, json: async () => ({ message: "Try later" }) });
		renderPage("/feedback");
		fireEvent.change(screen.getByLabelText(/Subject \/ Title/), { target: { value: "Broken button" } });
		fireEvent.change(screen.getByLabelText(/Detailed Description/), { target: { value: "It does nothing" } });
		fireEvent.click(screen.getByRole("button", { name: "Submit Report" }));
		expect(await screen.findByText("Try later")).toBeInTheDocument();
		expect(screen.getByLabelText(/Subject \/ Title/)).toHaveValue("Broken button");
	});

	it.each([
		["?from=%2Fmessages", "/messages"],
		["?from=%2Freset-password%3Ftoken%3Dabc", "/reset-password"],
		["?from=https%3A%2F%2Fevil.example", "/feedback"],
		["?from=%2F%2Fevil.example", "/feedback"],
		["", "/feedback"],
	])("reads the page from %s", (search, expected) => {
		expect(readFromPage(search)).toBe(expected);
	});
});
