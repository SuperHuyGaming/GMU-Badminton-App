import { useMediaQuery, useTheme } from "@mui/material";

// Link props: on a computer a member opens in a new tab, so the list keeps its search and page.
export default function useNewTab() {
	const theme = useTheme();
	const computer = useMediaQuery(theme.breakpoints.up("md"));
	return computer ? { target: "_blank", rel: "noopener" } : {};
}
