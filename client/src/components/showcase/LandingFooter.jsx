import { useContext } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Link, Typography } from "@mui/material";
import FeedbackContext from "../../context/FeedbackContext";

const GITHUB_URL = "https://github.com/SuperHuyGaming/GMU-Badminton-App";
const DOMAIN = "gmubadmintonschedule.bentruong.dev";

const footerLinkSx = {
	display: "inline-flex",
	alignItems: "center",
	minHeight: 44,
	px: 0.5,
	fontSize: "0.875rem",
	"&:hover": { color: "text.primary" },
};

export default function LandingFooter() {
	const feedback = useContext(FeedbackContext);

	const handleSendFeedback = () => {
		feedback?.openFeedbackModal?.({ type: "feedback" });
	};

	return (
		<Box
			component="footer"
			sx={{
				pt: 3,
				pb: 2,
				borderTop: 1,
				borderColor: "divider",
				display: "flex",
				flexDirection: { xs: "column", sm: "row" },
				flexWrap: "wrap",
				justifyContent: "space-between",
				alignItems: { xs: "flex-start", sm: "center" },
				gap: { xs: 1.5, sm: 2 },
			}}
		>
			<Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
				Mason Badminton Connect
			</Typography>

			<Box
				sx={{
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					columnGap: 2,
					rowGap: 0.5,
					minWidth: 0,
					maxWidth: "100%",
				}}
			>
				<Link component={RouterLink} to="/privacy" variant="body2" color="text.secondary" sx={footerLinkSx}>
					Privacy
				</Link>
				<Link
					component="a"
					href={GITHUB_URL}
					target="_blank"
					rel="noopener noreferrer"
					variant="body2"
					color="text.secondary"
					sx={footerLinkSx}
				>
					Source on GitHub
				</Link>
				<Link
					component="button"
					type="button"
					variant="body2"
					color="text.secondary"
					onClick={handleSendFeedback}
					sx={{
						...footerLinkSx,
						border: 0,
						background: "none",
						cursor: "pointer",
						fontFamily: "inherit",
					}}
				>
					Send feedback
				</Link>
				<Typography
					variant="body2"
					color="text.secondary"
					sx={{ fontWeight: 500, overflowWrap: "anywhere" }}
				>
					{DOMAIN}
				</Typography>
			</Box>
		</Box>
	);
}
