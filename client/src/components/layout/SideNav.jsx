import { Link as RouterLink, useLocation } from "react-router-dom";
import {
	Avatar,
	Badge,
	Box,
	Divider,
	Link,
	List,
	ListItemButton,
	ListItemIcon,
	ListItemText,
	ListSubheader,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { deepPurple, teal } from "@mui/material/colors";
import { useAuth } from "../../context/AuthContext";
import {
	adminNav,
	getProfilePath,
	isNavActive,
	isOwnProfileActive,
	shortcutNav,
	visibleNav,
	visibleShortcuts,
} from "./navItems";
import AdminSideMenu from "../admin/AdminSideMenu";
import { layout } from "../../theme";
import { getOptimizedAvatar } from "../../utils/image";

const ICON_CIRCLE_SIZE = 36;

const resolveIconColor = (theme, colorKey) => {
	const isDark = theme.palette.mode === "dark";
	switch (colorKey) {
		case "primary":
		case "info":
		case "warning":
		case "success":
		case "error":
			return theme.palette[colorKey]?.main || theme.palette.primary.main;
		case "teal":
			return isDark ? teal[300] : teal[700];
		case "purple":
			return isDark ? deepPurple[200] : deepPurple[600];
		default:
			return theme.palette.text.secondary;
	}
};

const navRowSx = (active) => ({
	minHeight: { xs: 48, md: 44 },
	px: 1,
	py: 0.75,
	mb: 0.5,
	color: active ? "primary.main" : "text.primary",
	"&:hover": { bgcolor: "action.hover" },
	"&.Mui-selected": { bgcolor: "action.selected" },
	"&.Mui-selected:hover": { bgcolor: "action.selected" },
	"&.Mui-focusVisible": {
		outline: "2px solid",
		outlineColor: "primary.main",
		outlineOffset: 2,
	},
});

const sectionSubheaderSx = {
	bgcolor: "transparent",
	px: 1,
	lineHeight: "28px",
	typography: "overline",
	color: "text.secondary",
};

const ProfileNavItem = ({ user, active, onNavigate }) => {
	const displayName = user.name?.trim() || "Profile";
	const initial = displayName.charAt(0).toUpperCase();
	const avatarSrc = user.profilePic ? getOptimizedAvatar(user.profilePic, 72) : undefined;

	return (
		<ListItemButton
			component={RouterLink}
			to={getProfilePath(user)}
			onClick={onNavigate}
			selected={active}
			aria-current={active ? "page" : undefined}
			sx={navRowSx(active)}
		>
			<ListItemIcon sx={{ minWidth: ICON_CIRCLE_SIZE, mr: 1.5 }}>
				<Avatar
					src={avatarSrc}
					alt=""
					aria-hidden="true"
					sx={{
						width: ICON_CIRCLE_SIZE,
						height: ICON_CIRCLE_SIZE,
						fontSize: "0.9375rem",
						fontWeight: 600,
					}}
				>
					{initial}
				</Avatar>
			</ListItemIcon>
			<ListItemText
				primary={displayName}
				slotProps={{
					primary: {
						variant: "body2",
						noWrap: true,
						fontWeight: active ? 700 : 600,
					},
				}}
			/>
		</ListItemButton>
	);
};

const NavItem = ({ item, active, badge, onNavigate }) => {
	const Icon = active ? item.activeIcon : item.icon;
	return (
		<ListItemButton
			component={RouterLink}
			to={item.path}
			onClick={onNavigate}
			selected={active}
			aria-current={active ? "page" : undefined}
			aria-label={badge > 0 ? `${item.label}, ${badge} unread` : undefined}
			sx={navRowSx(active)}
		>
			<ListItemIcon sx={{ minWidth: ICON_CIRCLE_SIZE, mr: 1.5 }}>
				{/* The count is in the link's name; MUI keeps a hidden "0" in the page otherwise. */}
				<Badge overlap="circular" badgeContent={badge} color="error" max={99} slotProps={{ badge: { "aria-hidden": true } }}>
					<Box
						data-testid="nav-icon-circle"
						aria-hidden="true"
						sx={(theme) => {
							const isDark = theme.palette.mode === "dark";
							const fg = resolveIconColor(theme, item.iconColor);
							const bgAlpha = isDark ? (active ? 0.24 : 0.18) : (active ? 0.18 : 0.12);
							return {
								width: ICON_CIRCLE_SIZE,
								height: ICON_CIRCLE_SIZE,
								borderRadius: "50%",
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								flexShrink: 0,
								color: fg,
								bgcolor: alpha(fg, bgAlpha),
								transition: theme.transitions.create("background-color", { duration: 150 }),
							};
						}}
					>
						<Icon fontSize="small" />
					</Box>
				</Badge>
			</ListItemIcon>
			<ListItemText
				primary={item.label}
				slotProps={{
					primary: {
						variant: "body2",
						noWrap: true,
						fontWeight: active ? 700 : 500,
					},
				}}
			/>
		</ListItemButton>
	);
};

// The navigation list; rendered inside the desktop side nav and the mobile drawer.
export const NavList = ({ onNavigate, badges = {}, ariaLabel = "Primary", shortcuts = shortcutNav }) => {
	const { user } = useAuth();
	const { pathname, search } = useLocation();
	const shownShortcuts = visibleShortcuts(user, shortcuts);
	const profileActive = isOwnProfileActive(user, pathname);

	return (
		<Box component="nav" aria-label={ariaLabel}>
			<List disablePadding>
				{user && <ProfileNavItem user={user} active={profileActive} onNavigate={onNavigate} />}
				{visibleNav(user).map((item) => (
					<NavItem
						key={item.path}
						item={item}
						active={isNavActive(item, pathname, search)}
						badge={badges[item.path]}
						onNavigate={onNavigate}
					/>
				))}
			</List>

			{user && shownShortcuts.length > 0 && (
				<>
					<Divider sx={{ my: 1.5 }} />
					<List
						disablePadding
						subheader={
							<ListSubheader disableSticky sx={sectionSubheaderSx}>
								Shortcuts
							</ListSubheader>
						}
					>
						{shownShortcuts.map((item) => (
							<NavItem
								key={item.path}
								item={item}
								active={isNavActive(item, pathname, search)}
								onNavigate={onNavigate}
							/>
						))}
					</List>
				</>
			)}

			{user?.role === "admin" && (
				<>
					<Divider sx={{ my: 1.5 }} />
					<List
						disablePadding
						subheader={
							<ListSubheader disableSticky sx={sectionSubheaderSx}>
								Admin
							</ListSubheader>
						}
					>
						{adminNav.map((item) => (
							<NavItem
								key={item.path}
								item={item}
								active={isNavActive(item, pathname, search)}
								onNavigate={onNavigate}
							/>
						))}
					</List>
				</>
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
				{inAdmin ? <AdminSideMenu /> : <NavList badges={badges} />}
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
