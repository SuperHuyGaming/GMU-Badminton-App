import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@mui/material";
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorder";
import BookmarkIcon from "@mui/icons-material/Bookmark";
import { AuthContext } from "../../context/AuthContext";
import { createAppTheme } from "../../theme";
import SideNav, { NavList } from "./SideNav";
import { getProfilePath, isNavActive, isOwnProfileActive, mainNav, shortcutNav } from "./navItems";

vi.mock("../../utils/api", () => ({ default: vi.fn(async () => ({ ok: true, json: async () => ({ tournaments: 4 }) })) }));

const renderSide = (user, path, mode = "light") =>
	render(
		<ThemeProvider theme={createAppTheme(mode)}>
			<AuthContext.Provider value={{ user }}>
				<MemoryRouter initialEntries={[path]}>
					<SideNav />
				</MemoryRouter>
			</AuthContext.Provider>
		</ThemeProvider>
	);

const renderNav = (user, path = "/", props = {}, mode = "light") =>
	render(
		<ThemeProvider theme={createAppTheme(mode)}>
			<AuthContext.Provider value={{ user }}>
				<MemoryRouter initialEntries={[path]}>
					<NavList {...props} />
				</MemoryRouter>
			</AuthContext.Provider>
		</ThemeProvider>
	);

const sampleShortcuts = [
	{
		label: "Saved posts",
		path: "/community?tab=saved",
		icon: BookmarkBorderIcon,
		activeIcon: BookmarkIcon,
		iconColor: "purple",
	},
];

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

	it("names Messages plainly with no unread chats, and says how many when there are", () => {
		const { unmount } = renderNav({ id: "u1", role: "member" }, "/", { badges: { "/messages": 0 } });
		expect(screen.getByRole("link", { name: "Messages" })).toBeInTheDocument();
		unmount();
		renderNav({ id: "u1", role: "member" }, "/", { badges: { "/messages": 3 } });
		expect(screen.getByRole("link", { name: "Messages, 3 unread" })).toBeInTheDocument();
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

	describe("Profile header", () => {
		it("shows the signed-in member's name, links to their profile, and falls back to their first letter", () => {
			const onNavigate = vi.fn();
			renderNav({ id: "u1", name: "Alex Chen", role: "member" }, "/", { onNavigate });
			const profileLink = screen.getByRole("link", { name: "Alex Chen" });
			expect(profileLink).toHaveAttribute("href", "/profile/u1");
			expect(within(profileLink).getByText("A")).toBeInTheDocument();
			expect(profileLink).not.toHaveAttribute("aria-current");

			// Appears first in the menu, before Home.
			const links = screen.getAllByRole("link");
			expect(links[0]).toBe(profileLink);

			fireEvent.click(profileLink);
			expect(onNavigate).toHaveBeenCalledTimes(1);
		});

		it("renders the member's profile photo when profilePic is provided", () => {
			renderNav({ _id: "u9", name: "Maya Patel", profilePic: "https://example.com/maya.jpg", role: "member" });
			const profileLink = screen.getByRole("link", { name: "Maya Patel" });
			expect(profileLink).toHaveAttribute("href", "/profile/u9");
			const img = profileLink.querySelector("img");
			expect(img).not.toBeNull();
			expect(img).toHaveAttribute("src", "https://example.com/maya.jpg");
		});

		it("marks the profile header active only on the member's own profile route", () => {
			const { unmount } = renderNav({ id: "u1", name: "Alex Chen", role: "member" }, "/profile/u1");
			expect(screen.getByRole("link", { name: "Alex Chen" })).toHaveAttribute("aria-current", "page");
			unmount();

			const { unmount: unmountBare } = renderNav({ id: "u1", name: "Alex Chen", role: "member" }, "/profile");
			expect(screen.getByRole("link", { name: "Alex Chen" })).toHaveAttribute("aria-current", "page");
			unmountBare();

			renderNav({ id: "u1", name: "Alex Chen", role: "member" }, "/profile/u2");
			expect(screen.getByRole("link", { name: "Alex Chen" })).not.toHaveAttribute("aria-current");
		});

		it("hides the profile header when signed out", () => {
			renderNav(null);
			const links = screen.getAllByRole("link");
			expect(links.map((l) => l.getAttribute("href"))).toEqual(["/", "/tournaments"]);
		});
	});

	describe("Coloured round icons", () => {
		it("renders a 36px circular icon badge for each main destination in light and dark modes", () => {
			for (const mode of ["light", "dark"]) {
				const { unmount } = renderNav({ id: "u1", name: "Alex Chen", role: "member" }, "/tournaments", {}, mode);
				const circles = screen.getAllByTestId("nav-icon-circle");
				expect(circles).toHaveLength(5 + shortcutNav.length);
				for (const circle of circles) {
					const styles = window.getComputedStyle(circle);
					expect(styles.width).toBe("36px");
					expect(styles.height).toBe("36px");
					expect(styles.borderRadius).toBe("50%");
				}
				const activeLink = screen.getByRole("link", { name: "Tournaments" });
				expect(activeLink).toHaveAttribute("aria-current", "page");
				expect(activeLink).toHaveClass("Mui-selected");
				unmount();
			}
		});
	});

	describe("Shortcuts and Admin ordering", () => {
		it("links the Friends and Saved posts shortcuts to those tabs", () => {
			expect(shortcutNav.map((s) => s.label)).toEqual(["Friends", "Saved posts"]);
			renderNav({ id: "u1", name: "Alex Chen", role: "member" });
			expect(screen.getByText("Shortcuts")).toBeInTheDocument();
			expect(screen.getByRole("link", { name: "Friends" })).toHaveAttribute("href", "/profile?tab=friends");
			expect(screen.getByRole("link", { name: "Saved posts" })).toHaveAttribute("href", "/community?tab=saved");
		});

		it("shows the Shortcuts group under a divider only when signed in, and keeps Admin last", () => {
			const { unmount } = renderNav(null, "/", { shortcuts: sampleShortcuts });
			expect(screen.queryByText("Shortcuts")).not.toBeInTheDocument();
			expect(screen.queryByRole("link", { name: "Saved posts" })).not.toBeInTheDocument();
			unmount();

			renderNav({ id: "a1", name: "Admin Sam", role: "admin" }, "/community?tab=saved", { shortcuts: sampleShortcuts });
			expect(screen.getByText("Shortcuts")).toBeInTheDocument();
			const savedLink = screen.getByRole("link", { name: "Saved posts" });
			expect(savedLink).toHaveAttribute("href", "/community?tab=saved");
			expect(savedLink).toHaveAttribute("aria-current", "page");

			const adminHeading = screen.getByText("Admin");
			const adminLink = screen.getByRole("link", { name: "Admin panel" });
			const shortcutsHeading = screen.getByText("Shortcuts");

			// Shortcuts appears after main items and before Admin; Admin is last.
			expect(shortcutsHeading.compareDocumentPosition(adminHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			const allLinks = screen.getAllByRole("link");
			expect(allLinks[allLinks.length - 1]).toBe(adminLink);
		});

		it("hides the Admin group for non-admin members even when shortcuts are present", () => {
			renderNav({ id: "u1", name: "Alex Chen", role: "member" }, "/", { shortcuts: sampleShortcuts });
			expect(screen.getByText("Shortcuts")).toBeInTheDocument();
			expect(screen.queryByText("Admin")).not.toBeInTheDocument();
			expect(screen.queryByRole("link", { name: "Admin panel" })).not.toBeInTheDocument();
		});
	});

	describe("navItems helpers", () => {
		it("resolves profile paths and active state cleanly", () => {
			expect(getProfilePath({ id: "u1" })).toBe("/profile/u1");
			expect(getProfilePath({ _id: "u2" })).toBe("/profile/u2");
			expect(getProfilePath({})).toBe("/profile");
			expect(isOwnProfileActive({ id: "u1" }, "/profile/u1")).toBe(true);
			expect(isOwnProfileActive({ id: "u1" }, "/profile/u2")).toBe(false);
			expect(isOwnProfileActive(null, "/profile")).toBe(false);
		});

		it("matches query-parameter paths in isNavActive", () => {
			const saved = sampleShortcuts[0];
			expect(isNavActive(saved, "/community", "?tab=saved")).toBe(true);
			expect(isNavActive(saved, "/community", "?tab=latest")).toBe(false);
			expect(isNavActive(saved, "/community", "")).toBe(false);
		});
	});
});
