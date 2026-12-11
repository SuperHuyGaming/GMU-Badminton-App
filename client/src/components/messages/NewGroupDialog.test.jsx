import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

import apiFetch from "../../utils/api";
import NewGroupDialog from "./NewGroupDialog";

const friends = [
	{ _id: "a", name: "Anna Lee", profilePic: "" },
	{ _id: "b", name: "Ben Cho", profilePic: "" },
	{ _id: "c", name: "Cara Diaz", profilePic: "" },
];

const originalMatchMedia = window.matchMedia;

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
	Object.defineProperty(window, "matchMedia", { writable: true, configurable: true, value: originalMatchMedia });
});

const renderDialog = (props = {}) => render(<NewGroupDialog open friends={friends} onClose={vi.fn()} onCreated={vi.fn()} {...props} />);

describe("New group dialog", () => {
	it("needs at least two friends before it can create", () => {
		renderDialog();
		const create = screen.getByRole("button", { name: "Create group" });
		expect(create).toBeDisabled();
		fireEvent.click(screen.getByRole("checkbox", { name: "Anna Lee" }));
		expect(create).toBeDisabled();
		fireEvent.click(screen.getByRole("checkbox", { name: "Ben Cho" }));
		expect(create).toBeEnabled();
	});

	it("creates the group with the name and friends you picked", async () => {
		const onCreated = vi.fn();
		apiFetch.mockResolvedValue({ ok: true, status: 201, json: async () => ({ _id: "g1", name: "Crew" }) });
		renderDialog({ onCreated });
		fireEvent.change(screen.getByRole("textbox", { name: /Group name/ }), { target: { value: "Crew" } });
		fireEvent.click(screen.getByRole("checkbox", { name: "Anna Lee" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Cara Diaz" }));
		fireEvent.click(screen.getByRole("button", { name: "Create group" }));
		await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ _id: "g1", name: "Crew" }));
		expect(JSON.parse(apiFetch.mock.calls[0][1].body)).toEqual({ name: "Crew", memberIds: ["a", "c"] });
	});

	it("shows the server's reason when it can't create", async () => {
		apiFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: "You can only add your friends." }) });
		renderDialog();
		fireEvent.click(screen.getByRole("checkbox", { name: "Anna Lee" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Ben Cho" }));
		fireEvent.click(screen.getByRole("button", { name: "Create group" }));
		expect(await screen.findByText("You can only add your friends.")).toBeInTheDocument();
	});

	it("explains what to do when you have fewer than two friends", () => {
		renderDialog({ friends: friends.slice(0, 1) });
		expect(screen.getByText(/at least two friends/)).toBeInTheDocument();
	});

	it("filters friends by search and lets you remove picks with chips", () => {
		renderDialog();
		const search = screen.getByRole("textbox", { name: "Search friends" });
		fireEvent.change(search, { target: { value: "cara" } });
		expect(screen.getByRole("checkbox", { name: "Cara Diaz" })).toBeInTheDocument();
		expect(screen.queryByRole("checkbox", { name: "Anna Lee" })).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("checkbox", { name: "Cara Diaz" }));
		fireEvent.change(search, { target: { value: "" } });
		fireEvent.click(screen.getByRole("checkbox", { name: "Anna Lee" }));

		const create = screen.getByRole("button", { name: "Create group" });
		expect(create).toBeEnabled();

		fireEvent.click(screen.getByRole("button", { name: "Remove Cara Diaz" }));
		expect(create).toBeDisabled();
		expect(screen.getByRole("checkbox", { name: "Cara Diaz" })).not.toBeChecked();
	});

	it("stops picking at 29 friends and shows the 30-person limit message", () => {
		const manyFriends = Array.from({ length: 30 }, (_, i) => ({
			_id: `f${i + 1}`,
			name: `Player ${i + 1}`,
			profilePic: "",
		}));
		renderDialog({ friends: manyFriends });

		for (let i = 1; i <= 29; i += 1) {
			fireEvent.click(screen.getByRole("checkbox", { name: `Player ${i}` }));
		}

		expect(screen.getByText("Groups can have up to 30 people.")).toBeInTheDocument();
		expect(screen.getByRole("checkbox", { name: "Player 30" })).toBeDisabled();
		expect(screen.getByRole("checkbox", { name: "Player 1" })).toBeEnabled();
	});

	it("shows a loading state until friends have loaded", () => {
		renderDialog({ friends: [], friendsLoaded: false });
		expect(screen.getByRole("status", { name: "Loading friends" })).toBeInTheDocument();
		expect(screen.queryByText(/at least two friends/)).not.toBeInTheDocument();
	});

	it("shows an error with Try again when friends failed to load", () => {
		const onRetry = vi.fn();
		renderDialog({ friends: [], friendsLoaded: false, friendsError: "Could not load friends.", onRetryFriends: onRetry });
		expect(screen.getByText("Could not load friends.")).toBeInTheDocument();
		expect(screen.queryByText(/at least two friends/)).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(onRetry).toHaveBeenCalledTimes(1);
	});

	it("resets name, picked friends, and error when closed or cancelled", async () => {
		apiFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: "Server hiccup" }) });
		const onClose = vi.fn();
		const { rerender } = renderDialog({ onClose });

		fireEvent.change(screen.getByRole("textbox", { name: /Group name/ }), { target: { value: "Crew" } });
		fireEvent.click(screen.getByRole("checkbox", { name: "Anna Lee" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Ben Cho" }));
		fireEvent.click(screen.getByRole("button", { name: "Create group" }));
		expect(await screen.findByText("Server hiccup")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(onClose).toHaveBeenCalledTimes(1);

		rerender(<NewGroupDialog open={false} friends={friends} onClose={onClose} onCreated={vi.fn()} />);
		rerender(<NewGroupDialog open friends={friends} onClose={onClose} onCreated={vi.fn()} />);

		expect(screen.getByRole("textbox", { name: /Group name/ })).toHaveValue("");
		expect(screen.getByRole("checkbox", { name: "Anna Lee" })).not.toBeChecked();
		expect(screen.getByRole("checkbox", { name: "Ben Cho" })).not.toBeChecked();
		expect(screen.getByRole("button", { name: "Create group" })).toBeDisabled();
		expect(screen.queryByText("Server hiccup")).not.toBeInTheDocument();
	});

	it("uses full-screen phone layout below the md breakpoint (600-899px)", () => {
		Object.defineProperty(window, "matchMedia", {
			writable: true,
			configurable: true,
			value: vi.fn().mockImplementation((query) => {
				const max = query.match(/max-width:\s*([\d.]+)px/);
				return {
					matches: max ? 750 <= Number(max[1]) : false,
					media: query,
					addListener: vi.fn(),
					removeListener: vi.fn(),
					addEventListener: vi.fn(),
					removeEventListener: vi.fn(),
					dispatchEvent: vi.fn(),
				};
			}),
		});
		renderDialog();
		expect(screen.getByRole("dialog")).toHaveClass("MuiDialog-paperFullScreen");
	});
});
