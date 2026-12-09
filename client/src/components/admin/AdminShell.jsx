import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Chip, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import { adminGroups, adminPath } from "./adminSections";

function SectionLink({ item, active, count, showChevron }) {
	const Icon = item.icon;
	return (
		<ListItemButton
			component={RouterLink}
			to={adminPath(item.id)}
			selected={active}
			aria-current={active ? "page" : undefined}
			sx={{ minHeight: { xs: 56, md: 36 }, py: { md: 0.5 }, px: { xs: 2, md: 1 }, gap: { xs: 1, md: 0.5 } }}
		>
			<ListItemIcon sx={{ color: active ? "primary.main" : "text.secondary", minWidth: 32 }}>
				<Icon fontSize="small" />
			</ListItemIcon>
			<ListItemText
				primary={item.label}
				slotProps={{ primary: { variant: "body2", sx: { fontSize: { xs: 16, md: 14 }, fontWeight: active ? 600 : 500 } } }}
			/>
			{count > 0 && <Chip size="small" color="error" label={count > 99 ? "99+" : count} />}
			{showChevron && <ChevronRightIcon fontSize="small" sx={{ color: "text.secondary" }} />}
		</ListItemButton>
	);
}

// The grouped list of sections: the left menu on a computer, the front page's list on a phone.
export function AdminMenu({ current, summary, phone = false }) {
	return (
		<Box component="nav" aria-label="Admin sections">
			{!phone && (
				<List disablePadding>
					<SectionLink item={{ id: "", label: "Overview", icon: DashboardOutlinedIcon }} active={!current} />
				</List>
			)}
			{adminGroups.map((group) => (
				<List
					key={group.title}
					disablePadding
					sx={{ mt: { xs: 1.5, md: 1 } }}
					subheader={
						<ListSubheader disableSticky sx={{ bgcolor: "transparent", px: { xs: 2, md: 1 }, lineHeight: { xs: "32px", md: "28px" }, typography: "overline", color: "text.secondary" }}>
							{group.title}
						</ListSubheader>
					}
				>
					{group.items.map((item) => (
						<SectionLink key={item.id} item={item} active={current === item.id} count={summary?.[item.countKey]} showChevron={phone} />
					))}
				</List>
			))}
		</Box>
	);
}

// On a computer the admin menu is in the side menu (AdminSideMenu); a phone gets a way back to the list.
export default function AdminShell({ current = "", children }) {
	return (
		<>
			{current && current !== "tournaments" && (
				<Button
					component={RouterLink}
					to="/admin"
					startIcon={<ArrowBackIcon />}
					color="inherit"
					sx={{ display: { xs: "inline-flex", md: "none" }, minHeight: 44, ml: -1, mb: 0.5 }}
				>
					Admin
				</Button>
			)}
			{children}
		</>
	);
}
