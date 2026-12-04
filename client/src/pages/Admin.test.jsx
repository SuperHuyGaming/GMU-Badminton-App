import { render, screen, fireEvent } from "@testing-library/react";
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

describe("Admin page", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => [],
		});
	});

	it("renders Spam check tab and shows SpamCheckPanel when selected", async () => {
		render(
			<MemoryRouter>
				<Admin />
			</MemoryRouter>
		);

		const spamTab = screen.getByRole("tab", { name: /spam check/i });
		expect(spamTab).toBeInTheDocument();

		fireEvent.click(spamTab);

		expect(await screen.findByRole("button", { name: /run spam check/i })).toBeInTheDocument();
	});
});
