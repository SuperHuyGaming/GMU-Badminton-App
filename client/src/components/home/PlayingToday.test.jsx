import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PlayingToday from "./PlayingToday";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const person = (id, name, extra = {}) => ({ user: { _id: id, name, profilePic: "", skillLevel: "C Level" }, eta: "", friend: false, me: false, ...extra });
const day = (over = {}) => ({ day: "2026-12-09", going: [], here: [], counts: { going: 0, here: 0 }, me: null, ...over });

let server;
beforeEach(() => {
	vi.clearAllMocks();
	server = day();
	apiFetch.mockImplementation(async (url, opts = {}) => {
		if (url === "/api/today/me" && opts.method === "PUT") {
			const body = JSON.parse(opts.body);
			const me = person("me", "Huy Truong", { me: true, eta: body.eta || "" });
			server = body.status === "here"
				? day({ here: [me], counts: { going: 0, here: 1 }, me: { status: "here", eta: "" } })
				: day({ going: [me], counts: { going: 1, here: 0 }, me: { status: "going", eta: body.eta || "" } });
			return ok({ status: body.status });
		}
		if (url === "/api/today/me" && opts.method === "DELETE") {
			server = day();
			return ok({ status: null });
		}
		return ok(server);
	});
});

const renderCard = () => render(<MemoryRouter><PlayingToday /></MemoryRouter>);

describe("Who's playing today card", () => {
	it("invites you to be first when nobody has said they're going", async () => {
		renderCard();
		expect(await screen.findByText(/Nobody yet/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "I'm going today" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Here now" })).toBeInTheDocument();
	});

	it("shows who's going and who's here, with counts and links to profiles", async () => {
		server = day({
			here: [person("a", "Anna Lee", { friend: true })],
			going: [person("s", "Sam Park", { eta: "~7 PM" })],
			counts: { going: 1, here: 1 },
		});
		renderCard();
		expect(await screen.findByText("1 going · 1 here")).toBeInTheDocument();
		const hereList = screen.getByRole("list", { name: "Here now" });
		expect(within(hereList).getByRole("link", { name: /Anna Lee/ })).toHaveAttribute("href", "/profile/a");
		expect(within(hereList).getByText("Friend")).toBeInTheDocument();
		const goingList = screen.getByRole("list", { name: "Going" });
		expect(within(goingList).getByText(/~7 PM/)).toBeInTheDocument();
	});

	it("says you're going, with your rough time, and lets you cancel", async () => {
		renderCard();
		await screen.findByText(/Nobody yet/);
		fireEvent.change(screen.getByRole("textbox", { name: /Rough time/ }), { target: { value: "~7 PM" } });
		fireEvent.click(screen.getByRole("button", { name: "I'm going today" }));

		expect(await screen.findByText(/You're going/)).toBeInTheDocument();
		expect(JSON.parse(apiFetch.mock.calls.find(([u, o]) => u === "/api/today/me" && o?.method === "PUT")[1].body)).toEqual({ status: "going", eta: "~7 PM" });

		fireEvent.click(screen.getByRole("button", { name: "Not going" }));
		expect(await screen.findByText(/Nobody yet/)).toBeInTheDocument();
	});

	it("marks you here now", async () => {
		renderCard();
		await screen.findByText(/Nobody yet/);
		fireEvent.click(screen.getByRole("button", { name: "Here now" }));
		expect(await screen.findByText(/You're here/)).toBeInTheDocument();
	});

	it("ignores an older reply that arrives after a newer one", async () => {
		let releaseFirst;
		const firstReply = new Promise((resolve) => { releaseFirst = resolve; });
		const normal = apiFetch.getMockImplementation();
		let gets = 0;
		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === "/api/today" && !opts.method && ++gets === 2) return firstReply; // the slow one
			return normal(url, opts);
		});
		renderCard();
		await screen.findByText(/Nobody yet/);
		document.dispatchEvent(new Event("visibilitychange")); // starts the slow refresh
		fireEvent.click(screen.getByRole("button", { name: "Here now" }));
		expect(await screen.findByText(/You're here/)).toBeInTheDocument();

		releaseFirst(ok(day())); // the stale "nobody" reply finally lands
		await new Promise((r) => setTimeout(r, 0));
		expect(screen.getByText(/You're here/)).toBeInTheDocument();
	});

	it("shows how busy the gym is and how long ago someone said so", async () => {
		server = day({ here: [person("a", "Anna Lee")], counts: { going: 0, here: 1 }, crowd: { level: "packed", minutesAgo: 12 } });
		renderCard();
		expect(await screen.findByText("Packed")).toBeInTheDocument();
		expect(screen.getByText(/12 min ago/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Quiet" })).not.toBeInTheDocument(); // only people who are here can report
	});

	it("lets someone who is here say how busy it is", async () => {
		server = day({ here: [person("me", "Huy Truong", { me: true })], counts: { going: 0, here: 1 }, me: { status: "here", eta: "" } });
		const normal = apiFetch.getMockImplementation();
		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === "/api/today/crowd") {
				server = { ...server, crowd: { level: JSON.parse(opts.body).level, minutesAgo: 0 } };
				return ok({});
			}
			return normal(url, opts);
		});
		renderCard();
		fireEvent.click(await screen.findByRole("button", { name: "Quiet" }));
		expect(await screen.findByText(/just now/)).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith("/api/today/crowd", expect.objectContaining({ method: "PUT", body: JSON.stringify({ level: "quiet" }) }));
	});

	it("says so when today's list can't be loaded", async () => {
		apiFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
		renderCard();
		await waitFor(() => expect(screen.getByText(/Couldn't load who's playing/)).toBeInTheDocument());
	});

	it("does not reload when the tab becomes hidden and reloads when it becomes visible again", async () => {
		renderCard();
		await screen.findByText(/Nobody yet/);
		apiFetch.mockClear();

		const originalDescriptor = Object.getOwnPropertyDescriptor(document, "visibilityState");
		try {
			Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
			document.dispatchEvent(new Event("visibilitychange"));
			expect(apiFetch).not.toHaveBeenCalled();

			Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
			document.dispatchEvent(new Event("visibilitychange"));
			await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/today"));
		} finally {
			if (originalDescriptor) {
				Object.defineProperty(document, "visibilityState", originalDescriptor);
			} else {
				delete document.visibilityState;
			}
		}
	});
});
