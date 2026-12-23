const { withHttps } = require("../utils/webAddress");

describe("withHttps", () => {
	it.each([
		["forms.gle/abc", "https://forms.gle/abc"],
		["www.tournamentsoftware.com/t?id=1&x=2", "https://www.tournamentsoftware.com/t?id=1&x=2"],
		["https://gmu.edu/join", "https://gmu.edu/join"],
		["http://gmu.edu", "http://gmu.edu"],
		["mailto:club@gmu.edu", "mailto:club@gmu.edu"],
		["TBD", "TBD"],
		["ask at the desk", "ask at the desk"],
		["", ""],
	])("%s -> %s", (typed, saved) => {
		expect(withHttps(typed)).toBe(saved);
	});

	it("stays fast on a long odd text", () => {
		const started = Date.now();
		withHttps(`${"a-".repeat(20000)}!`);
		expect(Date.now() - started).toBeLessThan(500);
	});
});
