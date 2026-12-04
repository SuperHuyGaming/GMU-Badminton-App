import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext";
import { NavList } from "./SideNav";
import { isNavActive, mainNav } from "./navItems";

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
		expect(screen.getByRole("link", { name: "Tournament approvals" })).toHaveAttribute("href", "/admin/tournaments");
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
