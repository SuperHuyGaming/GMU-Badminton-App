// client/src/utils/ime.test.js
import { describe, it, expect } from "vitest";
import { isComposingKey } from "./ime";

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
