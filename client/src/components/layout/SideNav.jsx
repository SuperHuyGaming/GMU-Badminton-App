import { lazy, Suspense } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { Box, Link, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader, Badge } from "@mui/material";
import { useAuth } from "../../context/AuthContext";
import { adminNav, isNavActive, visibleNav } from "./navItems";
import { layout } from "../../theme";

// Only admins download it.
const AdminSideMenu = lazy(() => import("../admin/AdminSideMenu"));

const NavItem = ({ item, active, badge, onNavigate }) => {
	const Icon = active ? item.activeIcon : item.icon;
	return (
		<ListItemButton
			component={RouterLink}
			to={item.path}
			onClick={onNavigate}
			selected={active}
			aria-current={active ? "page" : undefined}
			sx={{
				minHeight: { xs: 48, md: 44 },
				px: 1.5,
				mb: 0.5,
				color: active ? "primary.main" : "text.primary",
				"&.Mui-selected": { bgcolor: "action.selected" },
				"&.Mui-selected:hover": { bgcolor: "action.selected" },
			}}
		>
			<ListItemIcon sx={{ color: active ? "primary.main" : "text.secondary" }}>
				<Badge badgeContent={badge} color="error" max={99}>
					<Icon fontSize="small" />
				</Badge>
			</ListItemIcon>
			<ListItemText primary={item.label} slotProps={{ primary: { variant: "body2", fontWeight: active ? 600 : 500 } }} />
		</ListItemButton>
	);
};

// The navigation list; rendered inside the desktop side nav and the mobile drawer.
export const NavList = ({ onNavigate, badges = {}, ariaLabel = "Primary" }) => {
	const { user } = useAuth();
	const { pathname } = useLocation();
	return (
		<Box component="nav" aria-label={ariaLabel}>
			<List disablePadding>
				{visibleNav(user).map((item) => (
					<NavItem key={item.path} item={item} active={isNavActive(item, pathname)} badge={badges[item.path]} onNavigate={onNavigate} />
				))}
			</List>
			{user?.role === "admin" && (
				<List
					disablePadding
					sx={{ mt: 2 }}
					subheader={
						<ListSubheader disableSticky sx={{ bgcolor: "transparent", px: 1.5, lineHeight: "32px", typography: "overline", color: "text.secondary" }}>
							Admin
						</ListSubheader>
					}
				>
					{adminNav.map((item) => (
						<NavItem key={item.path} item={item} active={isNavActive(item, pathname)} onNavigate={onNavigate} />
					))}
				</List>
			)}
		</Box>
	);
};

// Desktop left navigation: sticky under the app bar, hidden below md. In the admin area it is the admin menu.
export default function SideNav({ badges }) {
	const { user } = useAuth();
	const { pathname } = useLocation();
	const inAdmin = user?.role === "admin" && (pathname === "/admin" || pathname.startsWith("/admin/"));
	return (
		<Box
			component="aside"
			sx={{
				display: { xs: "none", md: "flex" },
				flexDirection: "column",
				width: layout.sideNavWidth,
				flexShrink: 0,
				position: "sticky",
				top: layout.appBarHeight,
				alignSelf: "flex-start",
				height: `calc(100vh - ${layout.appBarHeight}px)`,
				overflowY: "auto",
				px: 1.5,
				py: 2,
				borderRight: 1,
				borderColor: "divider",
				bgcolor: "background.paper",
			}}
		>
			<Box sx={{ flex: 1 }}>
				{inAdmin ? (
					<Suspense fallback={null}>
						<AdminSideMenu />
					</Suspense>
				) : (
					<NavList badges={badges} />
				)}
			</Box>
			<Box component="footer" sx={{ pt: 2, px: 1.5, borderTop: 1, borderColor: "divider" }}>
				<Link
					component={RouterLink}
					to="/privacy"
					variant="caption"
					color="text.secondary"
					sx={{
						display: "inline-flex",
						alignItems: "center",
						minHeight: 44,
						"&:hover": { color: "text.primary" },
					}}
				>
					Privacy
				</Link>
			</Box>
		</Box>
	);
}
