import { Box, Button, Paper, Typography } from "@mui/material";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";

const EMAIL = "bentruong.swe@gmail.com";
const LINKEDIN_URL = "https://www.linkedin.com/in/huy-nm-truong";

const actionButtonSx = {
	minHeight: 44,
	px: 2.5,
	transition: "transform 150ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms ease, border-color 150ms ease",
	"&:hover": {
		transform: "translateY(-1px)",
	},
	"&:active": {
		transform: "translateY(1px)",
	},
	"@media (prefers-reduced-motion: reduce)": {
		transition: "background-color 150ms ease, border-color 150ms ease",
		"&:hover, &:active": {
			transform: "none",
		},
	},
};

export default function AboutSection() {
	return (
		<Box
			component="section"
			aria-labelledby="showcase-about-heading"
			sx={{
				minHeight: { xs: "auto", md: "52vh" },
				display: "flex",
				flexDirection: "column",
				justifyContent: "center",
				pt: { xs: 4, md: 10 },
				pb: { xs: 7, md: 10 },
			}}
		>
			<Typography
				id="showcase-about-heading"
				variant="h2"
				sx={{
					fontSize: { xs: "1.625rem", md: "2rem" },
					fontWeight: 800,
					letterSpacing: "-0.02em",
					mb: 3,
				}}
			>
				About me
			</Typography>

			<Paper
				variant="outlined"
				sx={{
					p: { xs: 2.5, sm: 4 },
					borderRadius: 2,
					bgcolor: "background.paper",
					display: "flex",
					flexDirection: { xs: "column", md: "row" },
					alignItems: { xs: "stretch", md: "center" },
					justifyContent: "space-between",
					gap: 3,
				}}
			>
				<Box sx={{ minWidth: 0 }}>
					<Typography
						variant="h3"
						sx={{
							fontSize: { xs: "1.25rem", sm: "1.5rem" },
							fontWeight: 700,
							color: "text.primary",
							mb: 0.75,
						}}
					>
						Built by Huy Truong
					</Typography>
					<Typography variant="body1" color="text.secondary" sx={{ fontSize: "1rem" }}>
						George Mason University
					</Typography>
				</Box>

				<Box
					sx={{
						display: "flex",
						flexDirection: { xs: "column", sm: "row" },
						flexWrap: { xs: "nowrap", sm: "wrap" },
						gap: 1.5,
						minWidth: 0,
						width: { xs: "100%", md: "auto" },
					}}
				>
					<Button
						component="a"
						href={`mailto:${EMAIL}`}
						variant="outlined"
						color="primary"
						size="large"
						startIcon={<EmailOutlinedIcon />}
						sx={{
							...actionButtonSx,
							width: { xs: "100%", sm: "auto" },
							px: { xs: 2, sm: 2.5 },
							overflowWrap: "anywhere",
						}}
					>
						{EMAIL}
					</Button>
					<Button
						component="a"
						href={LINKEDIN_URL}
						target="_blank"
						rel="noopener noreferrer"
						variant="contained"
						color="primary"
						size="large"
						endIcon={<OpenInNewIcon fontSize="small" />}
						sx={{
							...actionButtonSx,
							width: { xs: "100%", sm: "auto" },
						}}
					>
						LinkedIn
					</Button>
				</Box>
			</Paper>
		</Box>
	);
}
