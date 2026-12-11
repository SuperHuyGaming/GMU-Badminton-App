import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

import apiFetch from "../../utils/api";
import GroupSettings from "./GroupSettings";

const anna = { _id: "a", name: "Anna Lee", profilePic: "" };
const ben = { _id: "b", name: "Ben Cho", profilePic: "" };
const cara = { _id: "c", name: "Cara Diaz", profilePic: "" };
const devon = { _id: "d", name: "Devon Park", profilePic: "" };

const makeGroup = (overrides = {}) => ({
	_id: "g1",
	name: "Tuesday doubles",
	admin: "a",
	lastActivityAt: "2026-12-10T10:00:00Z",
	members: [
		{ user: anna, joinedAt: "2026-12-01T10:00:00Z" },
		{ user: ben, joinedAt: "2026-12-03T10:00:00Z" },
		{ user: cara, joinedAt: "2026-12-02T10:00:00Z" },
	],
	...overrides,
});

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => vi.clearAllMocks());

const renderSettings = (props = {}) =>
	render(
		<MemoryRouter>
			<GroupSettings
				open
				onClose={vi.fn()}
				group={makeGroup()}
				selfId="b"
				muted={false}
				onChanged={vi.fn()}
				onLeft={vi.fn()}
				{...props}
			/>
		</MemoryRouter>,
	);

describe("GroupSettings", () => {
	describe("as a regular member", () => {
		it("hides rename and admin member actions, shows roles and profile links, and shows 'No name' when unnamed", () => {
			renderSettings({ selfId: "b", group: makeGroup({ name: "" }) });

			expect(screen.getByText("Group settings")).toBeInTheDocument();
			expect(screen.getByText("No name")).toBeInTheDocument();
			expect(screen.queryByRole("textbox", { name: "Group name" })).not.toBeInTheDocument();
			expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();

			expect(screen.getByText("Members (3)")).toBeInTheDocument();
			expect(screen.getByText("Admin")).toBeInTheDocument();
			expect(screen.getByText("You")).toBeInTheDocument();

			expect(screen.getByRole("link", { name: "Anna Lee" })).toHaveAttribute("href", "/profile/a");
			expect(screen.getByRole("link", { name: "Ben Cho" })).toHaveAttribute("href", "/profile/b");
			expect(screen.getByRole("link", { name: "Cara Diaz" })).toHaveAttribute("href", "/profile/c");

			expect(screen.queryByRole("button", { name: /Options for/ })).not.toBeInTheDocument();
		});

		it("can mute notifications", async () => {
			apiFetch.mockResolvedValue(ok({ muted: true }));
			renderSettings({ selfId: "b", muted: false });

			const toggle = screen.getByRole("switch", { name: "Mute notifications" });
			expect(toggle).not.toBeChecked();
			fireEvent.click(toggle);

			await waitFor(() =>
				expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/mute", {
					method: "PUT",
					body: JSON.stringify({ muted: true }),
				}),
			);
			expect(toggle).toBeChecked();
		});

		it("can add friends who are not already in the group", async () => {
			const updated = makeGroup({
				members: [...makeGroup().members, { user: devon, joinedAt: "2026-12-10T11:00:00Z" }],
			});
			apiFetch.mockImplementation(async (url, opts = {}) => {
				if (url === "/api/friends/b") return ok({ friends: [anna, devon] });
				if (url === "/api/groups/g1/members" && opts.method === "POST") return ok(updated);
				return { ok: false, status: 404, json: async () => ({}) };
			});

			const onChanged = vi.fn();
			renderSettings({ selfId: "b", onChanged });

			fireEvent.click(screen.getByRole("button", { name: "Add people" }));

			const devonBox = await screen.findByRole("checkbox", { name: "Devon Park" });
			expect(screen.queryByRole("checkbox", { name: "Anna Lee" })).not.toBeInTheDocument();

			const addBtn = screen.getByRole("button", { name: "Add" });
			expect(addBtn).toBeDisabled();

			fireEvent.click(devonBox);
			expect(addBtn).toBeEnabled();
			fireEvent.click(addBtn);

			await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
			expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/members", {
				method: "POST",
				body: JSON.stringify({ memberIds: ["d"] }),
			});
		});

		it("confirms in-app before leaving and calls onLeft", async () => {
			apiFetch.mockResolvedValue(ok({ message: "You left the group." }));
			const onLeft = vi.fn();
			renderSettings({ selfId: "b", onLeft });

			fireEvent.click(screen.getByRole("button", { name: "Leave group" }));
			expect(screen.getByText("Leave this group? You won't get its messages any more.")).toBeInTheDocument();
			expect(screen.queryByText(/will become the admin/)).not.toBeInTheDocument();

			fireEvent.click(screen.getByRole("button", { name: "Leave" }));
			await waitFor(() => expect(onLeft).toHaveBeenCalled());
			expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/leave", { method: "POST" });
		});
	});

	describe("as the group admin", () => {
		it("can rename the group", async () => {
			const updated = makeGroup({ name: "Friday smash" });
			apiFetch.mockResolvedValue(ok(updated));
			const onChanged = vi.fn();
			renderSettings({ selfId: "a", onChanged });

			const input = screen.getByRole("textbox", { name: "Group name" });
			const save = screen.getByRole("button", { name: "Save" });
			expect(input).toHaveValue("Tuesday doubles");
			expect(save).toBeDisabled();

			fireEvent.change(input, { target: { value: "Friday smash" } });
			expect(save).toBeEnabled();
			fireEvent.click(save);

			await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
			expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/name", {
				method: "PUT",
				body: JSON.stringify({ name: "Friday smash" }),
			});
		});

		it("can remove another member after in-app confirmation and has no options menu for self", async () => {
			const updated = makeGroup({
				members: makeGroup().members.filter((m) => m.user._id !== "b"),
			});
			apiFetch.mockResolvedValue(ok(updated));
			const onChanged = vi.fn();
			renderSettings({ selfId: "a", onChanged });

			expect(screen.queryByRole("button", { name: "Options for Anna Lee" })).not.toBeInTheDocument();

			fireEvent.click(screen.getByRole("button", { name: "Options for Ben Cho" }));
			fireEvent.click(screen.getByRole("menuitem", { name: "Remove from group" }));

			expect(screen.getByText("Remove Ben Cho from the group?")).toBeInTheDocument();
			fireEvent.click(screen.getByRole("button", { name: "Remove" }));

			await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
			expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/members/b", { method: "DELETE" });
		});

		it("can transfer admin to another member", async () => {
			const updated = makeGroup({ admin: "b" });
			apiFetch.mockResolvedValue(ok(updated));
			const onChanged = vi.fn();
			renderSettings({ selfId: "a", onChanged });

			fireEvent.click(screen.getByRole("button", { name: "Options for Ben Cho" }));
			fireEvent.click(screen.getByRole("menuitem", { name: "Make admin" }));
			// Handing over the only admin role asks first.
			expect(apiFetch).not.toHaveBeenCalled();
			expect(await screen.findByText(/Ben Cho will become the group admin/)).toBeInTheDocument();
			fireEvent.click(screen.getByRole("button", { name: "Make admin" }));

			await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
			expect(apiFetch).toHaveBeenCalledWith("/api/groups/g1/admin", {
				method: "PUT",
				body: JSON.stringify({ userId: "b" }),
			});
		});

		it("says the group is full and won't open Add people at 30 members", () => {
			const members = Array.from({ length: 30 }, (_, i) => ({ user: { _id: i === 0 ? "a" : `m${i}`, name: `Member ${i}`, profilePic: "" }, joinedAt: "2026-12-01T10:00:00Z" }));
			renderSettings({ selfId: "a", group: makeGroup({ members }) });
			expect(screen.getByText("This group is full (30 people).")).toBeInTheDocument();
			expect(screen.getByRole("button", { name: "Add people" })).toBeDisabled();
		});

		it("names the earliest-joined other member in the leave confirmation", () => {
			renderSettings({ selfId: "a" });

			fireEvent.click(screen.getByRole("button", { name: "Leave group" }));
			expect(
				screen.getByText("Leave this group? You won't get its messages any more. Cara Diaz will become the admin."),
			).toBeInTheDocument();
		});
	});

	describe("error handling", () => {
		it("shows the server error message in an alert when a request fails", async () => {
			apiFetch.mockResolvedValue({
				ok: false,
				status: 409,
				json: async () => ({ message: "The group changed. Please try again." }),
			});
			renderSettings({ selfId: "a" });

			fireEvent.change(screen.getByRole("textbox", { name: "Group name" }), { target: { value: "New name" } });
			fireEvent.click(screen.getByRole("button", { name: "Save" }));

			const alert = await screen.findByRole("alert");
			expect(alert).toHaveTextContent("The group changed. Please try again.");
		});
	});
});

// Stands in for the phone's back swipe.
function BrowserBack() {
	const navigate = useNavigate();
	return <button onClick={() => navigate(-1)}>Browser back</button>;
}

describe("GroupSettings and the phone's Back", () => {
	it("closes the Leave pop-up first, and the next Back closes settings", async () => {
		const onClose = vi.fn();
		render(
			<MemoryRouter initialEntries={["/messages"]}>
				<GroupSettings open onClose={onClose} group={makeGroup()} selfId="b" muted={false} onChanged={vi.fn()} onLeft={vi.fn()} />
				<BrowserBack />
			</MemoryRouter>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Leave group" }));
		expect(await screen.findByRole("dialog", { name: "Leave group?" })).toBeInTheDocument();

		fireEvent.click(screen.getByText("Browser back"));
		await waitFor(() => expect(screen.queryByRole("dialog", { name: "Leave group?" })).not.toBeInTheDocument());
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText("Browser back"));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
	});
});
