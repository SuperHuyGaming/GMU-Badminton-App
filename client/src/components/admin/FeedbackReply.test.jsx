import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FeedbackReply from "./FeedbackReply";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

const report = { _id: "r1", title: "Bug", user: { _id: "u1" } };

describe("FeedbackReply", () => {
	beforeEach(() => apiFetch.mockReset());

	it("shows a reply another admin sends while the report is open", () => {
		const { rerender } = render(<FeedbackReply report={report} />);
		expect(screen.getByRole("button", { name: "Send reply" })).toBeInTheDocument();
		rerender(<FeedbackReply report={{ ...report, reply: "Fixed today", repliedAt: "2026-12-20T10:00:00.000Z" }} />);
		expect(screen.getByText(/Fixed today/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Send another reply" })).toBeInTheDocument();
	});

	it("shows this admin's own newer reply over the saved one", async () => {
		apiFetch.mockResolvedValue({ ok: true, json: async () => ({ reply: "Second answer", repliedAt: "2026-12-21T10:00:00.000Z" }) });
		render(<FeedbackReply report={{ ...report, reply: "First answer", repliedAt: "2026-12-20T10:00:00.000Z" }} />);
		fireEvent.change(screen.getByLabelText("Reply to this member"), { target: { value: "Second answer" } });
		fireEvent.click(screen.getByRole("button", { name: "Send another reply" }));
		expect(await screen.findByText(/Replied .*Second answer/)).toBeInTheDocument();
		expect(screen.queryByText(/First answer/)).not.toBeInTheDocument();
	});
});
