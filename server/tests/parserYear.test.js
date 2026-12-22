const { NON_DATE_FAKEABLES } = require("./helpers/fakeDateOnly");

const mockGenerate = jest.fn();
jest.mock("@google/genai", () => ({
    ...jest.requireActual("@google/genai"),
    GoogleGenAI: jest.fn(() => ({ models: { generateContent: mockGenerate } }))
}));

const { parseInstagramPost, fallbackRegexParser, fallbackWebpageParser, sanitizeParsedDate } = require("../utils/aiParser");

const on = (day) => jest.useFakeTimers({ now: new Date(`${day}T17:00:00.000Z`), doNotFake: NON_DATE_FAKEABLES });
const page = (text) => fallbackWebpageParser(`${text} Badminton tournament in Fairfax, VA.`, "https://example.com/open");

describe("dates that come without a year", () => {
    afterEach(() => {
        jest.useRealTimers();
        mockGenerate.mockReset();
    });

    test("in December, January means next year", () => {
        on("2026-12-22");
        expect(fallbackRegexParser("Mason Spring Open, Jan 23! Register now")?.startDate).toBe("2027-01-23");
        expect(page("Mason Winter Open Jan 23.").startDate).toBe("2027-01-23");
    });

    test("in January, dates are in the new year", () => {
        on("2027-01-05");
        expect(fallbackRegexParser("Mason Spring Open, Mar 6! Register now")?.startDate).toBe("2027-03-06");
        const found = page("Mason Spring Open Mar 6. Registration deadline: February 20");
        expect(found.startDate).toBe("2027-03-06");
        expect(found.registrationDeadline).toBe("2027-02-20");
    });

    test("a date that passed a few weeks ago is an old post, not next year's event", () => {
        on("2027-01-05");
        expect(fallbackRegexParser("Mason Fall Open, Nov 14! Register now")).toBeNull();
        expect(page("Mason Fall Open Nov 14.").isValidDmvTournament).toBe(false);
    });

    test("a deadline is never put after the event", () => {
        on("2026-12-22");
        const found = page("Mason Winter Open Jan 9. Registration deadline: September 1");
        expect(found.startDate).toBe("2027-01-09");
        expect(found.registrationDeadline).toBe("2026-09-01");
    });

    test("last year's name counts as past once the year changes", () => {
        on("2027-02-01");
        expect(page("2026 Mason Winter Open.").isValidDmvTournament).toBe(false);
        expect(page("2026-27 Mason Winter Open.").isValidDmvTournament).toBe(true);
        on("2026-12-22");
        expect(page("2026 Mason Winter Open.").isValidDmvTournament).toBe(true);
    });

    test("an upcoming dated event may still mention last year", () => {
        on("2027-01-05");
        const caption = "Mason Winter Open Tournament on Jan 23, 2027. Registration opened December 20, 2026";
        expect(fallbackRegexParser(caption)?.startDate).toBe("2027-01-23");
        expect(fallbackRegexParser("Mason Open Tournament, best of 2026")).toBeNull();
    });

    test("an impossible year is replaced with the next time the date comes round", () => {
        on("2027-01-05");
        expect(sanitizeParsedDate("2001-04-12")).toBe("2027-04-12");
        expect(sanitizeParsedDate("2099-04-12")).toBe("2027-04-12");
        expect(sanitizeParsedDate("2026-12-28")).toBe("2026-12-28");
        expect(sanitizeParsedDate("2029-01-10")).toBe("2029-01-10");
    });

    test("the model is told today's date and the current years", async () => {
        on("2027-01-05");
        mockGenerate.mockResolvedValue({ text: JSON.stringify({ isTournamentPost: false, skillLevels: [] }) });
        await parseInstagramPost("Mason Spring Open, Mar 6! Register now");
        const prompt = mockGenerate.mock.calls[0][0].contents;
        expect(prompt).toContain("2027-01-05");
        expect(prompt).toContain("2027 or 2028");
        expect(prompt).not.toContain("assume 2026");
    });
});
