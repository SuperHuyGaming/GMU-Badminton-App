import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext";
import SideNav, { NavList } from "./SideNav";
import { isNavActive, mainNav } from "./navItems";

vi.mock("../../utils/api", () => ({ default: vi.fn(async () => ({ ok: true, json: async () => ({ tournaments: 4 }) })) }));

const renderSide = (user, path) =>
	render(
		<AuthContext.Provider value={{ user }}>
			<MemoryRouter initialEntries={[path]}>
				<SideNav />
			</MemoryRouter>
		</AuthContext.Provider>
	);

const renderNav = (user, path = "/") =>
	render(
		<AuthContext.Provider value={{ user }}>
			<MemoryRouter initialEntries={[path]}>
				<NavList />
			</MemoryRouter>
		</AuthContext.Provider>
	);

describe("SideNav / NavList", () => {
	it("shows every main destination to a signed-in member, without the admin section", () => {
		renderNav({ id: "u1", role: "member" });
		for (const name of ["Home", "Community", "Players", "Tournaments", "Messages"]) {
			expect(screen.getByRole("link", { name })).toBeInTheDocument();
		}
		expect(screen.queryByRole("link", { name: "Leaderboard" })).not.toBeInTheDocument();
		expect(screen.queryByText("Admin")).not.toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Admin panel" })).not.toBeInTheDocument();
	});

	it("does not include Leaderboard in the side menu or navItems", () => {
		renderNav({ id: "u1", role: "admin" });
		expect(screen.queryByRole("link", { name: /leaderboard/i })).not.toBeInTheDocument();
		expect(mainNav.some((item) => item.path === "/leaderboard" || /leaderboard/i.test(item.label))).toBe(false);
	});

	it("shows only public destinations to signed-out visitors", () => {
		renderNav(null);
		expect(screen.getByRole("link", { name: "Home" })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Tournaments" })).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Community" })).not.toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Players" })).not.toBeInTheDocument();
	});

	it("adds the admin section for admins", () => {
		renderNav({ id: "a1", role: "admin" });
		expect(screen.getByRole("link", { name: "Admin panel" })).toHaveAttribute("href", "/admin");
		expect(screen.queryByRole("link", { name: /Tournament approvals/ })).not.toBeInTheDocument();
	});

	it("becomes the admin menu in the admin area, with a way back and the waiting counts", async () => {
		renderSide({ id: "a1", role: "admin" }, "/admin/users/u2");
		expect(await screen.findByRole("link", { name: "Back to site" })).toHaveAttribute("href", "/");
		expect(await screen.findByRole("link", { name: "Tournament approvals 4" })).toHaveAttribute("href", "/admin/tournaments");
		expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
		expect(screen.queryByRole("link", { name: "Community" })).not.toBeInTheDocument();
	});

	it("stays the site menu for members, wherever they are", () => {
		renderSide({ id: "u1", role: "user" }, "/admin");
		expect(screen.getByRole("link", { name: "Community" })).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Back to site" })).not.toBeInTheDocument();
	});

	it("marks the current page with aria-current", () => {
		renderNav({ id: "u1" }, "/post/abc");
		const nav = screen.getByRole("navigation", { name: "Primary" });
		expect(within(nav).getByRole("link", { name: "Community" })).toHaveAttribute("aria-current", "page");
		expect(within(nav).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
	});

	it("matches Home only on the exact root path", () => {
		const home = mainNav.find((i) => i.path === "/");
		expect(isNavActive(home, "/")).toBe(true);
		expect(isNavActive(home, "/community")).toBe(false);
		const players = mainNav.find((i) => i.path === "/matchmaking");
		expect(isNavActive(players, "/matchmakingx")).toBe(false);
	});
});
