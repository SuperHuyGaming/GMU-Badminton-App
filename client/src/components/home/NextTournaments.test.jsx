import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NextTournaments from "./NextTournaments";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

const show = (...tournaments) => {
	apiFetch.mockResolvedValue({ ok: true, json: async () => ({ tournaments: tournaments.map((t, i) => ({ _id: String(i), tournamentName: `T${i}`, ...t })) }) });
	return render(<MemoryRouter><NextTournaments /></MemoryRouter>);
};

describe("NextTournaments", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2027-07-10T03:30:00.000Z")); // July 9, 11:30 pm in Fairfax
	});
	afterEach(() => vi.useRealTimers());

	it("shows a saved day as that day, and an evening time on its day in Fairfax", async () => {
		show({ startDate: "2027-07-17T00:00:00.000Z" }, { startDate: "2027-07-19T01:00:00.000Z" });
		expect(await screen.findByText("Sat, Jul 17")).toBeInTheDocument();
		expect(screen.getByText("Sun, Jul 18")).toBeInTheDocument();
	});

	it("keeps a tournament until its last day is over in Fairfax", async () => {
		show({ startDate: "2027-07-08T00:00:00.000Z", endDate: "2027-07-09T00:00:00.000Z" }, { startDate: "2027-07-08T00:00:00.000Z" });
		expect(await screen.findByText("T0")).toBeInTheDocument();
		expect(screen.queryByText("T1")).not.toBeInTheDocument();
	});
});
