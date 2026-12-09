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
import PeopleAltOutlinedIcon from "@mui/icons-material/PeopleAltOutlined";
import PeopleAltIcon from "@mui/icons-material/PeopleAlt";
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorder";
import BookmarkIcon from "@mui/icons-material/Bookmark";

// One list of destinations for the side nav, bottom nav and mobile drawer.
// `auth: true` items need a signed-in user; `bottom: true` items appear in the phone bottom bar.
// `iconColor` selects the Facebook-style coloured icon circle palette in SideNav.
export const mainNav = [
	{ label: "Home", path: "/", icon: HomeOutlinedIcon, activeIcon: HomeIcon, iconColor: "primary", bottom: true },
	{ label: "Community", path: "/community", icon: ForumOutlinedIcon, activeIcon: ForumIcon, iconColor: "info", auth: true, bottom: true, match: ["/community", "/post/"] },
	{ label: "Players", path: "/matchmaking", icon: GroupOutlinedIcon, activeIcon: GroupIcon, iconColor: "teal", auth: true, bottom: true },
	{ label: "Tournaments", path: "/tournaments", icon: EmojiEventsOutlinedIcon, activeIcon: EmojiEventsIcon, iconColor: "warning", bottom: true },
	{ label: "Messages", path: "/messages", icon: ChatBubbleOutlineIcon, activeIcon: ChatBubbleIcon, iconColor: "purple", auth: true, bottom: true },
];

// Signed-in shortcuts under the main destinations. "/profile" is your own profile.
export const shortcutNav = [
	{ label: "Friends", path: "/profile?tab=friends", icon: PeopleAltOutlinedIcon, activeIcon: PeopleAltIcon, iconColor: "success" },
	{ label: "Saved posts", path: "/community?tab=saved", icon: BookmarkBorderIcon, activeIcon: BookmarkIcon, iconColor: "error" },
];

export const adminNav = [
	{ label: "Admin panel", path: "/admin", icon: AdminPanelSettingsOutlinedIcon, activeIcon: AdminPanelSettingsIcon, iconColor: "neutral" },
];

export const getProfilePath = (user) => {
	const id = user?.id || user?._id;
	return id ? `/profile/${id}` : "/profile";
};

export const isOwnProfileActive = (user, pathname = "") => {
	if (!user) return false;
	const normalized = pathname.replace(/\/+$/, "") || "/";
	if (normalized === "/profile") return true;
	const id = user.id || user._id;
	return Boolean(id && normalized === `/profile/${id}`);
};

export const isNavActive = (item, pathname, search = "") => {
	if (item.path === "/") return pathname === "/";
	if (item.path.includes("?")) {
		const [itemPath, itemQuery] = item.path.split("?");
		if (pathname !== itemPath) return false;
		const currentParams = new URLSearchParams(search);
		const expectedParams = new URLSearchParams(itemQuery);
		for (const [key, value] of expectedParams.entries()) {
			if (currentParams.get(key) !== value) return false;
		}
		return true;
	}
	const prefixes = item.match || [item.path];
	return prefixes.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`));
};

export const visibleNav = (user) => mainNav.filter((item) => !item.auth || user);

export const visibleShortcuts = (user, items = shortcutNav) => (user ? items : []);
