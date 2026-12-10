import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import InviteFriendsButton from "./InviteFriendsButton";
import apiFetch from "../utils/api";

vi.mock("../utils/api", () => ({ default: vi.fn() }));

beforeEach(() => {
	vi.clearAllMocks();
	apiFetch.mockResolvedValue({ ok: true, json: async () => ({ code: "AbCd2345" }) });
	Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue() } });
});

describe("Invite friends", () => {
	it("shows your personal link and a QR code, and copies the link", async () => {
		render(<InviteFriendsButton />);
		fireEvent.click(screen.getByRole("button", { name: /Invite friends/ }));
		const link = `${window.location.origin}/join/AbCd2345`;
		expect(await screen.findByDisplayValue(link)).toBeInTheDocument();
		expect(screen.getByRole("img", { name: /QR code/ })).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
		expect(navigator.clipboard.writeText).toHaveBeenCalledWith(link);
		expect(await screen.findByText("Copied")).toBeInTheDocument();
	});

	it("makes a new link only after you confirm the old one will stop working", async () => {
		apiFetch.mockImplementation(async (url) => ({ ok: true, json: async () => ({ code: url.endsWith("/reset") ? "NewCode23" : "AbCd2345" }) }));
		render(<InviteFriendsButton />);
		fireEvent.click(screen.getByRole("button", { name: /Invite friends/ }));
		await screen.findByDisplayValue(`${window.location.origin}/join/AbCd2345`);

		fireEvent.click(screen.getByRole("button", { name: /Get a new link/ }));
		expect(screen.getByText("Your old link will stop working.")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
		expect(apiFetch).not.toHaveBeenCalledWith("/api/invites/mine/reset", { method: "POST" });

		fireEvent.click(screen.getByRole("button", { name: /Get a new link/ }));
		fireEvent.click(screen.getByRole("button", { name: "Make new link" }));
		expect(await screen.findByDisplayValue(`${window.location.origin}/join/NewCode23`)).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith("/api/invites/mine/reset", { method: "POST" });
	});

	it("says so when the link can't be made", async () => {
		apiFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
		render(<InviteFriendsButton />);
		fireEvent.click(screen.getByRole("button", { name: /Invite friends/ }));
		expect(await screen.findByText(/Couldn't make your invite link/)).toBeInTheDocument();
	});
});
