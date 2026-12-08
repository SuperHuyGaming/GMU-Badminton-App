import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import HomeIcon from "@mui/icons-material/Home";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import ForumIcon from "@mui/icons-material/Forum";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import GroupIcon from "@mui/icons-material/Group";
import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import ChatBubbleIcon from "@mui/icons-material/ChatBubble";
import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import FactCheckIcon from "@mui/icons-material/FactCheck";

// One list of destinations for the side nav, bottom nav and mobile drawer.
// `auth: true` items need a signed-in user; `bottom: true` items appear in the phone bottom bar.
export const mainNav = [
	{ label: "Home", path: "/", icon: HomeOutlinedIcon, activeIcon: HomeIcon, bottom: true },
	{ label: "Community", path: "/community", icon: ForumOutlinedIcon, activeIcon: ForumIcon, auth: true, bottom: true, match: ["/community", "/post/"] },
	{ label: "Players", path: "/matchmaking", icon: GroupOutlinedIcon, activeIcon: GroupIcon, auth: true, bottom: true },
	{ label: "Tournaments", path: "/tournaments", icon: EmojiEventsOutlinedIcon, activeIcon: EmojiEventsIcon, bottom: true },
	{ label: "Messages", path: "/messages", icon: ChatBubbleOutlineIcon, activeIcon: ChatBubbleIcon, auth: true, bottom: true },
];

export const adminNav = [
	{ label: "Admin panel", path: "/admin", icon: AdminPanelSettingsOutlinedIcon, activeIcon: AdminPanelSettingsIcon },
	{ label: "Tournament approvals", path: "/admin/tournaments", icon: FactCheckOutlinedIcon, activeIcon: FactCheckIcon },
];

export const isNavActive = (item, pathname) => {
	if (item.path === "/") return pathname === "/";
	const prefixes = item.match || [item.path];
	return prefixes.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`));
};

// "Admin panel" covers every admin page that has no link of its own.
export const isAdminNavActive = (item, pathname) =>
	pathname === item.path ||
	(item.path === "/admin" && pathname.startsWith("/admin/") && !adminNav.some((other) => other.path === pathname));

export const visibleNav = (user) => mainNav.filter((item) => !item.auth || user);
