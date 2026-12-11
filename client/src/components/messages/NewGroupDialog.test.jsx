import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

import apiFetch from "../../utils/api";
import NewGroupDialog from "./NewGroupDialog";

const friends = [
	{ _id: "a", name: "Anna Lee", profilePic: "" },
	{ _id: "b", name: "Ben Cho", profilePic: "" },
	{ _id: "c", name: "Cara Diaz", profilePic: "" },
];

beforeEach(() => vi.clearAllMocks());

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
});
