// client/src/utils/ime.test.js
import React, { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { isComposingKey, useImeComposition } from "./ime";

function StatefulHarness({ onSend }) {
	const [value, setValue] = useState("");
	const ime = useImeComposition();

	const handleSubmit = (e) => {
		e.preventDefault();
		const text = ime.commitText(value).trim();
		if (!text) return;
		onSend(text);
		setValue("");
	};

	return React.createElement(
		"form",
		{ onSubmit: handleSubmit },
		React.createElement("input", {
			ref: ime.inputRef,
			"aria-label": "Message",
			value,
			onChange: (e) => setValue(e.target.value),
			...ime.compositionProps,
		}),
		React.createElement("button", { type: "submit" }, "Send")
	);
}

const setNativeValue = (el, nextValue) => {
	Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, nextValue);
};

describe("isComposingKey", () => {
	it("returns false for null/undefined or normal keydown events", () => {
		expect(isComposingKey(null)).toBe(false);
		expect(isComposingKey(undefined)).toBe(false);
		expect(isComposingKey({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: false, keyCode: 13 } })).toBe(false);
	});

	it("returns true when nativeEvent.isComposing is true", () => {
		expect(isComposingKey({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: true } })).toBe(true);
	});

	it("returns true when keyCode is 229 (Safari post-compositionend Enter)", () => {
		expect(isComposingKey({ key: "Enter", keyCode: 229, nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(true);
		expect(isComposingKey({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(true);
	});
});

describe("useImeComposition", () => {
	it("blurs, reads committed value, refocuses, and clears when Send is clicked while composing", () => {
		const sent = [];
		render(React.createElement(StatefulHarness, { onSend: (t) => sent.push(t) }));

		const input = screen.getByRole("textbox", { name: "Message" });
		const sendBtn = screen.getByRole("button", { name: "Send" });
		input.focus();

		fireEvent.compositionStart(input);
		fireEvent.change(input, { target: { value: "tin nh" } });

		input.addEventListener("blur", () => {
			setNativeValue(input, "tin nhắn");
			input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "nhắn" }));
			input.dispatchEvent(new Event("input", { bubbles: true }));
		}, { once: true });

		fireEvent.click(sendBtn);

		expect(sent).toEqual(["tin nhắn"]);
		expect(input.value).toBe("");
		expect(document.activeElement).toBe(input);
	});

	it("never blurs on a normal (non-composing) send", () => {
		const sent = [];
		render(React.createElement(StatefulHarness, { onSend: (t) => sent.push(t) }));

		const input = screen.getByRole("textbox", { name: "Message" });
		const sendBtn = screen.getByRole("button", { name: "Send" });
		input.focus();
		const blurSpy = vi.spyOn(input, "blur");

		fireEvent.change(input, { target: { value: "tin nhắn" } });
		fireEvent.click(sendBtn);

		expect(blurSpy).not.toHaveBeenCalled();
		expect(sent).toEqual(["tin nhắn"]);
		expect(input.value).toBe("");
	});
});
