import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import GroupRow from "./GroupRow";

const makeItem = (overrides = {}) => ({
	kind: "group",
	id: "g1",
	key: "group:g1",
	title: "Tuesday doubles",
	people: [
		{ _id: "a", name: "Anna Lee", profilePic: "" },
		{ _id: "b", name: "Ben Cho", profilePic: "" },
	],
	preview: "Anna: Courts at 7?",
	lastAt: "2026-12-10T10:00:00Z",
	unread: 0,
	muted: false,
	...overrides,
});

describe("GroupRow", () => {
	it("announces the group name without muted when not muted and selects on click", () => {
		const onSelect = vi.fn();
		render(<GroupRow item={makeItem()} onSelect={onSelect} />);

		const row = screen.getByRole("button", { name: "Group chat Tuesday doubles" });
		fireEvent.click(row);
		expect(onSelect).toHaveBeenCalledWith("g1");
	});

	it("ends the row aria-label with ', muted' when muted", () => {
		render(<GroupRow item={makeItem({ muted: true })} onSelect={vi.fn()} />);

		expect(screen.getByRole("button", { name: "Group chat Tuesday doubles, muted" })).toBeInTheDocument();
	});

	it("ends the row aria-label with ', muted' after the unread count when both unread and muted", () => {
		render(<GroupRow item={makeItem({ unread: 3, muted: true })} onSelect={vi.fn()} />);

		expect(screen.getByRole("button", { name: "Group chat Tuesday doubles, 3 unread, muted" })).toBeInTheDocument();
	});
});
