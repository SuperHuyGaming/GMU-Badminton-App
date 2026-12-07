import { describe, it, expect } from "vitest";
import { getGymSchedule } from "./gymSchedule";

const at = (iso) => getGymSchedule(Date.parse(iso));
const list = (s) => s.timeSlots.map((t) => `${new Date(t.startTime).toISOString().slice(0, 16)} ${t.status}`);

describe("getGymSchedule", () => {
	it("shows the last fall practice in Fairfax time, then no more club practice", () => {
		expect(list(at("2026-12-07T21:00:00Z"))[0]).toBe("2026-12-07T22:00 CLUB_ONLY");
		expect(list(at("2026-12-08T05:30:00Z")).some((s) => s.includes("CLUB_ONLY"))).toBe(false);
	});

	it("drops a session once it ends", () => {
		expect(list(at("2026-12-08T00:00:00Z")).some((s) => s.includes("CLUB_ONLY"))).toBe(false);
	});

	it("shows nothing while the RAC is closed for the holidays", () => {
		const s = at("2026-12-22T17:00:00Z");
		expect(s.timeSlots).toEqual([]);
		expect(s.notices.join(" ")).toMatch(/closed Dec 20 to Jan 3/);
		expect(s.outdated).toBe(false);
	});

	it("brings spring sessions back", () => {
		expect(list(at("2027-01-18T17:00:00Z"))).toEqual([
			"2027-01-19T20:00 DEDICATED", "2027-01-20T20:00 DEDICATED",
			"2027-01-21T22:00 CLUB_ONLY", "2027-01-23T23:00 CLUB_ONLY",
		]);
	});

	it("handles daylight saving and the spring break gap", () => {
		expect(list(at("2027-03-14T17:00:00Z"))).toEqual([
			"2027-03-16T19:00 DEDICATED", "2027-03-17T19:00 DEDICATED", "2027-03-18T21:00 CLUB_ONLY",
		]);
	});

	it("never shows a schedule past the last checked date", () => {
		const s = at("2027-06-01T17:00:00Z");
		expect(s.timeSlots).toEqual([]);
		expect(s.outdated).toBe(true);
	});
});
