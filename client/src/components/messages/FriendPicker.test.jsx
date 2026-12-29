import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import FriendPicker from "./FriendPicker";

const friends = [
	{ _id: "a", name: "Anna Lee", profilePic: "" },
	{ _id: "b", name: "Ben Cho", profilePic: "" },
	{ _id: "c", name: "Cara Diaz", profilePic: "" },
	{ _id: "d", name: "Devon Park", profilePic: "" },
];

function StatefulPicker({ initialSelected = [], onChange, ...props }) {
	const [selected, setSelected] = useState(initialSelected);
	return (
		<FriendPicker
			friends={friends}
			selected={selected}
			onChange={(ids) => {
				setSelected(ids);
				onChange?.(ids);
			}}
			{...props}
		/>
	);
}

describe("FriendPicker", () => {
	it("lists friends with accessible checkboxes and toggles picks on row click", () => {
		const onChange = vi.fn();
		render(<StatefulPicker onChange={onChange} />);

		expect(screen.getByRole("list", { name: "Friends" })).toBeInTheDocument();
		const anna = screen.getByRole("checkbox", { name: "Anna Lee" });
		expect(anna).not.toBeChecked();

		fireEvent.click(anna);
		expect(onChange).toHaveBeenLastCalledWith(["a"]);
		expect(anna).toBeChecked();

		fireEvent.click(anna);
		expect(onChange).toHaveBeenLastCalledWith([]);
		expect(anna).not.toBeChecked();
	});

	it("keeps the row of picked people the same height, so the list doesn't move under the next tap", () => {
		render(<StatefulPicker />);
		const row = screen.getByText("People you pick show here.").parentElement;
		const height = getComputedStyle(row).height;
		expect(height).toBe("48px");

		fireEvent.click(screen.getByRole("checkbox", { name: "Anna Lee" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Ben Cho" }));
		expect(row).toContainElement(screen.getByRole("button", { name: "Remove Ben Cho" }));
		expect(getComputedStyle(row)).toMatchObject({ height, flexWrap: "" });
		expect(screen.queryByText("People you pick show here.")).not.toBeInTheDocument();
	});

	it("filters friends case-insensitively and shows an empty search message", () => {
		render(<StatefulPicker />);

		const search = screen.getByRole("textbox", { name: "Search friends" });
		fireEvent.change(search, { target: { value: "BEN" } });

		expect(screen.getByRole("checkbox", { name: "Ben Cho" })).toBeInTheDocument();
		expect(screen.queryByRole("checkbox", { name: "Anna Lee" })).not.toBeInTheDocument();

		fireEvent.change(search, { target: { value: "Zara" } });
		expect(screen.getByText("No friends match “Zara”.")).toBeInTheDocument();
	});

	it("shows removable chips for picked friends and removes them when deleted", () => {
		const onChange = vi.fn();
		render(<StatefulPicker initialSelected={["a", "c"]} onChange={onChange} />);

		const removeAnna = screen.getByRole("button", { name: "Remove Anna Lee" });
		expect(screen.getByRole("button", { name: "Remove Cara Diaz" })).toBeInTheDocument();

		fireEvent.click(removeAnna);
		expect(onChange).toHaveBeenLastCalledWith(["c"]);
		expect(screen.queryByRole("button", { name: "Remove Anna Lee" })).not.toBeInTheDocument();
		expect(screen.getByRole("checkbox", { name: "Anna Lee" })).not.toBeChecked();
	});

	it("hides excluded friends from the list", () => {
		render(<StatefulPicker excludeIds={["b", "d"]} />);

		expect(screen.getByRole("checkbox", { name: "Anna Lee" })).toBeInTheDocument();
		expect(screen.getByRole("checkbox", { name: "Cara Diaz" })).toBeInTheDocument();
		expect(screen.queryByRole("checkbox", { name: "Ben Cho" })).not.toBeInTheDocument();
		expect(screen.queryByRole("checkbox", { name: "Devon Park" })).not.toBeInTheDocument();
	});

	it("disables unpicked rows and explains the limit when max is reached", () => {
		render(<StatefulPicker max={2} />);

		fireEvent.click(screen.getByRole("checkbox", { name: "Anna Lee" }));
		expect(screen.queryByText("Groups can have up to 30 people.")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("checkbox", { name: "Ben Cho" }));
		expect(screen.getByText("Groups can have up to 30 people.")).toBeInTheDocument();

		expect(screen.getByRole("checkbox", { name: "Anna Lee" })).toBeEnabled();
		expect(screen.getByRole("checkbox", { name: "Ben Cho" })).toBeEnabled();
		expect(screen.getByRole("checkbox", { name: "Cara Diaz" })).toBeDisabled();
		expect(screen.getByRole("checkbox", { name: "Devon Park" })).toBeDisabled();

		// Unpicking frees a slot again.
		fireEvent.click(screen.getByRole("checkbox", { name: "Ben Cho" }));
		expect(screen.queryByText("Groups can have up to 30 people.")).not.toBeInTheDocument();
		expect(screen.getByRole("checkbox", { name: "Cara Diaz" })).toBeEnabled();
	});

	it("exposes each row as a single checkbox reporting aria-checked true/false", () => {
		render(<StatefulPicker />);

		expect(screen.getAllByRole("checkbox")).toHaveLength(friends.length);
		expect(screen.queryByRole("button", { name: "Anna Lee" })).not.toBeInTheDocument();

		const anna = screen.getByRole("checkbox", { name: "Anna Lee" });
		expect(anna).toHaveAttribute("aria-checked", "false");

		fireEvent.click(anna);
		expect(anna).toHaveAttribute("aria-checked", "true");

		fireEvent.click(anna);
		expect(anna).toHaveAttribute("aria-checked", "false");
	});

	it("moves focus to the search box after removing a chip", () => {
		render(<StatefulPicker initialSelected={["a", "c"]} />);

		const removeAnna = screen.getByRole("button", { name: "Remove Anna Lee" });
		removeAnna.focus();
		expect(removeAnna).toHaveFocus();

		fireEvent.click(removeAnna);
		expect(screen.getByRole("textbox", { name: "Search friends" })).toHaveFocus();
	});
});
