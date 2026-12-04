import { describe, it, expect } from "vitest";
import { fitWithin } from "./cropImage";

describe("fitWithin (output size of a saved crop)", () => {
	it("keeps a crop that is already small enough", () => {
		expect(fitWithin(800, 600, 2048, 2048)).toEqual({ width: 800, height: 600 });
	});

	it("shrinks a huge phone-photo crop to the limit and keeps its shape", () => {
		// 4032 x 1344 is a 3:1 cover cut from a 12 MP photo
		expect(fitWithin(4032, 1344, 1800, 1800)).toEqual({ width: 1800, height: 600 });
	});

	it("respects the tighter of the two limits", () => {
		expect(fitWithin(3000, 3000, 640, 640)).toEqual({ width: 640, height: 640 });
	});

	it("never returns a zero-sized canvas", () => {
		expect(fitWithin(0.4, 0.4, 640, 640)).toEqual({ width: 1, height: 1 });
	});
});
