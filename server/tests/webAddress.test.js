const { withHttps, toSafeHttpUrl, toSafeFlyerUrl } = require("../utils/webAddress");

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

describe("toSafeHttpUrl", () => {
	it.each([
		[" forms.gle/abc ", "https://forms.gle/abc"],
		["www.tournamentsoftware.com/t/1", "https://www.tournamentsoftware.com/t/1"],
		["https://gmu.edu/join", "https://gmu.edu/join"],
		["http://gmu.edu", "http://gmu.edu"],
		["javascript:alert(1)", ""],
		["ftp://example.com/a", ""],
		["mailto:club@gmu.edu", ""],
		["data:image/png;base64,iVBORw0KGgo=", ""],
		["TBD", ""],
		["", ""],
	])("%s -> %s", (typed, saved) => {
		expect(toSafeHttpUrl(typed)).toBe(saved);
	});
});

describe("toSafeFlyerUrl", () => {
	it.each([
		["cdn.example.com/flyer.png", "https://cdn.example.com/flyer.png"],
		["https://cdn.example.com/flyer.jpg", "https://cdn.example.com/flyer.jpg"],
		["data:image/png;base64,iVBORw0KGgo=", "data:image/png;base64,iVBORw0KGgo="],
		["data:image/jpeg;base64,/9j/4AAQ", "data:image/jpeg;base64,/9j/4AAQ"],
		["data:image/webp;base64,UklGRh4=", "data:image/webp;base64,UklGRh4="],
		["data:image/gif;base64,R0lGODlh", "data:image/gif;base64,R0lGODlh"],
		["data:image/svg+xml;base64,PHN2Zz4=", ""],
		["javascript:alert(1)", ""],
		["ftp://example.com/flyer.png", ""],
		["TBD", ""],
		["", ""],
	])("%s -> %s", (typed, saved) => {
		expect(toSafeFlyerUrl(typed)).toBe(saved);
	});
});
