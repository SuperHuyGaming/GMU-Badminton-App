// client/src/components/messages/Composer.test.jsx
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import Composer from "./Composer";

describe("Composer IME composition handling", () => {
	it("ignores Enter while IME is composing (isComposing: true) without calling preventDefault or onSend", () => {
		const onSend = vi.fn();
		render(<Composer value="tin nhắn" onChange={vi.fn()} onSend={onSend} />);

		const input = screen.getByRole("textbox", { name: "Type a message" });
		const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, isComposing: true });
		input.dispatchEvent(event);

		expect(onSend).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it("ignores Safari post-compositionend Enter (isComposing: false, keyCode: 229) without preventDefault or onSend", () => {
		const onSend = vi.fn();
		render(<Composer value="tin nhắn" onChange={vi.fn()} onSend={onSend} />);

		const input = screen.getByRole("textbox", { name: "Type a message" });
		const event = new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true, isComposing: false });
		input.dispatchEvent(event);

		expect(onSend).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it("sends on plain Enter when not composing", () => {
		const onSend = vi.fn();
		render(<Composer value="tin nhắn" onChange={vi.fn()} onSend={onSend} />);

		const input = screen.getByRole("textbox", { name: "Type a message" });
		fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });

		expect(onSend).toHaveBeenCalledTimes(1);
	});
});
