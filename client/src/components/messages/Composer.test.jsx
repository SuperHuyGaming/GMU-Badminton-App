// client/src/components/messages/Composer.test.jsx
import { useState } from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import Composer from "./Composer";

function StatefulComposer({ onSend }) {
	const [value, setValue] = useState("");
	return (
		<Composer
			value={value}
			onChange={(e) => setValue(e.target.value)}
			onSend={(text) => {
				onSend(typeof text === "string" ? text : value);
				setValue("");
			}}
		/>
	);
}

const setNativeTextareaValue = (el, nextValue) => {
	const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
	Object.getOwnPropertyDescriptor(proto, "value").set.call(el, nextValue);
};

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

	it("commits composing word on Send click, sends full text once, and keeps box empty after late blur compositionend/input", () => {
		const sent = [];
		render(<StatefulComposer onSend={(t) => sent.push(t)} />);

		const input = screen.getByRole("textbox", { name: "Type a message" });
		act(() => {
			input.focus();
		});

		fireEvent.compositionStart(input);
		fireEvent.change(input, { target: { value: "tin nh" } });

		input.addEventListener("blur", () => {
			setNativeTextareaValue(input, "tin nhắn");
			input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "nhắn" }));
			input.dispatchEvent(new Event("input", { bubbles: true }));
		}, { once: true });

		fireEvent.click(screen.getByRole("button", { name: "Send message" }));

		expect(sent).toEqual(["tin nhắn"]);
		expect(input.value).toBe("");
		expect(document.activeElement).toBe(input);
	});

	it("does not blur on normal send", () => {
		const sent = [];
		render(<StatefulComposer onSend={(t) => sent.push(t)} />);

		const input = screen.getByRole("textbox", { name: "Type a message" });
		act(() => {
			input.focus();
		});
		const blurSpy = vi.spyOn(input, "blur");

		fireEvent.change(input, { target: { value: "sài gòn" } });
		fireEvent.click(screen.getByRole("button", { name: "Send message" }));

		expect(blurSpy).not.toHaveBeenCalled();
		expect(sent).toEqual(["sài gòn"]);
		expect(input.value).toBe("");
	});

	it("sends once on rapid double Enter or Enter+click before re-render, and allows sending the same text again later", () => {
		const sent = [];
		render(<StatefulComposer onSend={(t) => sent.push(t)} />);

		const input = screen.getByRole("textbox", { name: "Type a message" });
		fireEvent.change(input, { target: { value: "tin nhắn" } });

		act(() => {
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
		});
		expect(sent).toEqual(["tin nhắn"]);
		expect(input.value).toBe("");

		// Refilling with the exact same text later sends again; Enter+click before re-render sends once
		fireEvent.change(input, { target: { value: "tin nhắn" } });
		const sendBtn = screen.getByRole("button", { name: "Send message" });
		act(() => {
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
			sendBtn.click();
		});
		expect(sent).toEqual(["tin nhắn", "tin nhắn"]);
		expect(input.value).toBe("");
	});
});
