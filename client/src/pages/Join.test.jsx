import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Join from "./Join";
import apiFetch from "../utils/api";
import { pendingInviteCode, saveInviteCode } from "../utils/invite";

vi.mock("../utils/api", () => ({ default: vi.fn() }));
let mockUser = null;
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: mockUser }) }));

const renderAt = (code) =>
	render(
		<MemoryRouter initialEntries={[`/join/${code}`]}>
			<Routes>
				<Route path="/join/:code" element={<Join />} />
				<Route path="/auth" element={<p>Sign-up page</p>} />
				<Route path="/" element={<p>Home page</p>} />
			</Routes>
		</MemoryRouter>
	);

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	mockUser = null;
});

describe("Invite welcome page", () => {
	it("shows who invited you, remembers the invite, and leads to sign-up", async () => {
		apiFetch.mockResolvedValue({ ok: true, json: async () => ({ firstName: "Huy", profilePic: "" }) });
		renderAt("AbCd2345");
		expect(await screen.findByRole("heading", { name: /Huy invited you/ })).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith("/api/invites/AbCd2345");
		expect(pendingInviteCode()).toBe("AbCd2345");

		fireEvent.click(screen.getByRole("link", { name: /Join GMU Badminton/ }));
		expect(await screen.findByText("Sign-up page")).toBeInTheDocument();
	});

	it("still lets you sign up when the link isn't valid", async () => {
		apiFetch.mockRejectedValue(Object.assign(new Error("Request failed"), { status: 404 })); // the real apiFetch throws
		renderAt("ZZZZZZZZ");
		expect(await screen.findByText(/link isn't valid/)).toBeInTheDocument();
		expect(pendingInviteCode()).toBeNull();
		expect(screen.getByRole("link", { name: /Join GMU Badminton/ })).toBeInTheDocument();
	});

	it("keeps the invite when the server can't be reached, without calling the link invalid", async () => {
		apiFetch.mockRejectedValue(Object.assign(new Error("Request failed"), { status: 503 })); // the real apiFetch throws
		renderAt("AbCd2345");
		expect(await screen.findByRole("heading", { name: "Welcome to GMU Badminton" })).toBeInTheDocument();
		expect(screen.queryByText(/isn't valid/)).not.toBeInTheDocument();
		expect(pendingInviteCode()).toBe("AbCd2345");
	});

	it("sends members who are already signed in home, without keeping the invite", async () => {
		mockUser = { _id: "u1", name: "Anna" };
		apiFetch.mockResolvedValue({ ok: true, json: async () => ({ firstName: "Huy", profilePic: "" }) });
		renderAt("AbCd2345");
		expect(await screen.findByText(/already a member/)).toBeInTheDocument();
		expect(pendingInviteCode()).toBeNull();
	});

	it("drops an older saved invite when this link isn't valid", async () => {
		saveInviteCode("Older234");
		apiFetch.mockRejectedValue(Object.assign(new Error("Request failed"), { status: 404 })); // the real apiFetch throws
		renderAt("ZZZZZZZZ");
		await screen.findByText(/link isn't valid/);
		expect(pendingInviteCode()).toBeNull();
	});
});
