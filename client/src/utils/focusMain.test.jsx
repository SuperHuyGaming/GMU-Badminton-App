import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFocusAfterRemoval } from "./focusMain";

const List = ({ items }) => {
	useFocusAfterRemoval(items.length);
	return <main id="main-content">{items.map((i) => <button key={i}>{i}</button>)}</main>;
};

describe("useFocusAfterRemoval", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("moves the focus into the page when its row went away", () => {
		const { getByText, rerender } = render(<List items={["a", "b"]} />);
		getByText("a").focus();
		rerender(<List items={["b"]} />);
		act(() => vi.runAllTimers());
		expect(document.activeElement.id).toBe("main-content");
	});

	it("leaves the focus where someone put it", () => {
		const { getByText, rerender } = render(<List items={["a", "b"]} />);
		getByText("b").focus();
		rerender(<List items={["b"]} />);
		act(() => vi.runAllTimers());
		expect(document.activeElement).toBe(getByText("b"));
	});
});
