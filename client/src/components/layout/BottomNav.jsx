import { Link as RouterLink, useLocation } from "react-router-dom";
import { Paper, BottomNavigation, BottomNavigationAction, Badge } from "@mui/material";
import { useAuth } from "../../context/AuthContext";
import { isNavActive, visibleNav } from "./navItems";

// Phone bottom bar with the main destinations. Signed-in users only; signed-out visitors use the drawer.
export default function BottomNav({ badges = {} }) {
	const { user } = useAuth();
	const { pathname, search, state } = useLocation();
	if (!user) return null;
	const query = new URLSearchParams(search);
	const isMessagesThread =
		(pathname === "/messages" || pathname.startsWith("/messages/")) &&
		Boolean(query.get("userId") || query.get("group") || state?.targetUserId);
	if (isMessagesThread) return null;
	const items = visibleNav(user).filter((i) => i.bottom);
	const current = items.find((i) => isNavActive(i, pathname));

	return (
		<Paper
			component="nav"
			aria-label="Primary"
			square
			sx={{
				display: { xs: "block", md: "none" },
				position: "fixed",
				left: 0,
				right: 0,
				bottom: 0,
				zIndex: (t) => t.zIndex.appBar,
				borderTop: 1,
				borderColor: "divider",
				pb: "env(safe-area-inset-bottom)",
				overscrollBehavior: "none",
			}}
		>
			<BottomNavigation showLabels value={current?.path ?? false}>
				{items.map((item) => {
					const active = current?.path === item.path;
					const Icon = active ? item.activeIcon : item.icon;
					return (
						<BottomNavigationAction
							key={item.path}
							value={item.path}
							label={item.label}
							component={RouterLink}
							to={item.path}
							aria-current={active ? "page" : undefined}
							aria-label={badges[item.path] > 0 ? `${item.label}, ${badges[item.path]} unread` : undefined}
							icon={
								<Badge badgeContent={badges[item.path]} color="error" max={99} slotProps={{ badge: { "aria-hidden": true } }}>
									<Icon />
								</Badge>
							}
						/>
					);
				})}
			</BottomNavigation>
		</Paper>
	);
}
