import { Link as RouterLink, useLocation } from "react-router-dom";
import { Button } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { AdminMenu } from "./AdminShell";
import useAdminSummary from "./useAdminSummary";

// Takes the place of the site's side menu while an admin is in the admin area.
export default function AdminSideMenu() {
	const { summary } = useAdminSummary();
	const { pathname } = useLocation();
	return (
		<>
			<Button component={RouterLink} to="/" startIcon={<ArrowBackIcon />} color="inherit" fullWidth sx={{ minHeight: 44, px: 1.5, mb: 1, justifyContent: "flex-start" }}>
				Back to site
			</Button>
			<AdminMenu current={pathname.split("/")[2] || ""} summary={summary} />
		</>
	);
}
