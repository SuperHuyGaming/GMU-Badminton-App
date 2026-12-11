import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

import apiFetch from "../../utils/api";
import GroupReportDialog from "./GroupReportDialog";

const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => vi.clearAllMocks());

describe("reporting in a group", () => {
	it("reports a message with a reason", async () => {
		apiFetch.mockResolvedValue(ok({ message: "Thanks. An admin will look at it." }));
		const onDone = vi.fn();
		render(<GroupReportDialog target={{ kind: "message", groupId: "g1", messageId: "m1" }} onClose={vi.fn()} onDone={onDone} />);
		expect(screen.getByRole("heading", { name: "Report this message?" })).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("What's wrong? (optional)"), { target: { value: "Rude" } });
		fireEvent.click(screen.getByRole("button", { name: "Report" }));
		await waitFor(() => expect(onDone).toHaveBeenCalledWith("Thanks. An admin will look at it."));
		expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/messages/m1/report", { method: "POST", body: JSON.stringify({ reason: "Rude" }) });
	});

	it("reports the whole group", async () => {
		apiFetch.mockResolvedValue(ok({ message: "Thanks. An admin will look at this group." }));
		const onDone = vi.fn();
		render(<GroupReportDialog target={{ kind: "group", groupId: "g1" }} onClose={vi.fn()} onDone={onDone} />);
		expect(screen.getByRole("heading", { name: "Report this group?" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Report" }));
		await waitFor(() => expect(onDone).toHaveBeenCalled());
		expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/report", expect.objectContaining({ method: "POST" }));
	});

	it("shows the server's reason when it fails, and stays open", async () => {
		apiFetch.mockResolvedValue(ok({ message: "Too many reports, please try again later." }, 429));
		const onDone = vi.fn();
		render(<GroupReportDialog target={{ kind: "group", groupId: "g1" }} onClose={vi.fn()} onDone={onDone} />);
		fireEvent.click(screen.getByRole("button", { name: "Report" }));
		expect(await screen.findByText("Too many reports, please try again later.")).toBeInTheDocument();
		expect(onDone).not.toHaveBeenCalled();
	});
});
