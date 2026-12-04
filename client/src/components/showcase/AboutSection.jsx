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
				py: { xs: 6, md: 10 },
				borderBottom: 1,
				borderColor: "divider",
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
					p: { xs: 3, sm: 4 },
					borderRadius: 2,
					bgcolor: "background.paper",
					display: "flex",
					flexDirection: { xs: "column", md: "row" },
					alignItems: { xs: "flex-start", md: "center" },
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
							mb: 0.5,
						}}
					>
						Built by Huy Truong
					</Typography>
					<Typography variant="body1" color="text.secondary">
						George Mason University
					</Typography>
				</Box>

				<Box
					sx={{
						display: "flex",
						flexWrap: "wrap",
						gap: 1.5,
						minWidth: 0,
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
							wordBreak: "break-word",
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
						sx={actionButtonSx}
					>
						LinkedIn
					</Button>
				</Box>
			</Paper>
		</Box>
	);
}
