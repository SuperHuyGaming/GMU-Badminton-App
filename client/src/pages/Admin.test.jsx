import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Admin from "./Admin";
import apiFetch from "../utils/api";

vi.mock("../utils/api", () => ({
	default: vi.fn(),
}));

vi.mock("../components/admin/FeedbackManager", () => ({
	default: () => <div data-testid="feedback-manager">FeedbackManager</div>,
}));

vi.mock("../components/admin/VisitorStats", () => ({
	default: () => <div data-testid="visitor-stats">VisitorStats</div>,
}));

describe("Admin page", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => [],
		});
	});

	it("renders VisitorStats on Overview and hides it on Spam check tab", async () => {
		render(
			<MemoryRouter>
				<Admin />
			</MemoryRouter>
		);

		expect(screen.getByTestId("visitor-stats")).toBeInTheDocument();

		const spamTab = screen.getByRole("tab", { name: /spam check/i });
		expect(spamTab).toBeInTheDocument();

		fireEvent.click(spamTab);

		expect(await screen.findByRole("button", { name: /run spam check/i })).toBeInTheDocument();
		expect(screen.queryByTestId("visitor-stats")).not.toBeInTheDocument();
	});

	it("keeps a user in the list and shows why when the server refuses to delete them", async () => {
		const member = { _id: "u2", name: "Sam Lee", email: "sam@gmu.edu", role: "user" };
		apiFetch.mockImplementation(async (url, opts) => {
			if (url === "/api/admin/users/u2" && opts?.method === "DELETE") {
				return { ok: false, status: 500, json: async () => ({ message: "Server error deleting user" }) };
			}
			return { ok: true, json: async () => (url === "/api/admin/users" ? [member] : []) };
		});
		render(
			<MemoryRouter>
				<Admin />
			</MemoryRouter>
		);

		const row = (await screen.findByText("Sam Lee")).closest("tr");
		fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("posts, comments, messages, listings and friend connections");
		fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

		expect(await within(dialog).findByText("Server error deleting user")).toBeInTheDocument();
		expect(screen.getByText("Sam Lee")).toBeInTheDocument();
	});

	it("keeps the dialog open with a message when the server can't be reached", async () => {
		const member = { _id: "u2", name: "Sam Lee", email: "sam@gmu.edu", role: "user" };
		apiFetch.mockImplementation(async (url, opts) => {
			if (opts?.method === "DELETE") throw new Error("Failed to fetch");
			return { ok: true, json: async () => (url === "/api/admin/users" ? [member] : []) };
		});
		render(
			<MemoryRouter>
				<Admin />
			</MemoryRouter>
		);

		const row = (await screen.findByText("Sam Lee")).closest("tr");
		fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

		expect(await within(dialog).findByText("Could not reach the server. Please try again.")).toBeInTheDocument();
		expect(screen.getByText("Sam Lee")).toBeInTheDocument();
	});
});
