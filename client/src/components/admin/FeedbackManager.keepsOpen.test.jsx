import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import FeedbackManager from "./FeedbackManager";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("../../utils/socket", () => ({ default: { on: vi.fn(), off: vi.fn() } }));

const report = (id) => ({ _id: id, type: "bug", status: "pending", title: `Report ${id}`, description: `Text ${id}`, adminNotes: "" });
let listed;

beforeEach(() => {
	vi.clearAllMocks();
	window.matchMedia = (media) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} });
	listed = [report("a"), report("b")];
	apiFetch.mockImplementation(async (url, opts) => {
		const id = url.match(/admin\/(\w+)/)?.[1];
		const body = id || opts ? { feedback: report(id) } : { feedback: listed, total: listed.length, counts: {} };
		return { ok: true, json: async () => body };
	});
});

const notes = () => screen.getByRole("textbox", { name: "Admin notes" });

it("keeps the open report and its typed note when a refresh moves it off the page", async () => {
	render(<FeedbackManager kind="errors" />);
	await screen.findByRole("heading", { name: "Report a" });
	fireEvent.change(notes(), { target: { value: "looking into it" } });
	listed = [report("new"), report("b")];
	const created = socket.on.mock.calls.filter(([name]) => name === "feedbackCreated").at(-1)[1];
	act(() => created(report("new")));
	await screen.findByText("Report new");
	expect(screen.getByRole("heading", { name: "Report a" })).toBeInTheDocument();
	expect(notes()).toHaveValue("looking into it");
});

it("saves a typed note along with the decision", async () => {
	render(<FeedbackManager kind="errors" />);
	await screen.findByRole("heading", { name: "Report a" });
	fireEvent.change(notes(), { target: { value: "fixed" } });
	fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
	await waitFor(() =>
		expect(apiFetch).toHaveBeenCalledWith("/api/feedback/admin/a", expect.objectContaining({ body: JSON.stringify({ status: "resolved", adminNotes: "fixed" }) }))
	);
	expect(await screen.findByRole("heading", { name: "Report b" })).toBeInTheDocument();
});
