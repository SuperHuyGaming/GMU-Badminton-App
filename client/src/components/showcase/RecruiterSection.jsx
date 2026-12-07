import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Chip, Link, List, ListItem, ListItemIcon, ListItemText, Paper, Typography } from "@mui/material";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import CodeOutlinedIcon from "@mui/icons-material/CodeOutlined";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import ArchitectureDiagram from "./ArchitectureDiagram";

const TECH_STACK = [
	"React 19",
	"Vite",
	"Material UI",
	"Node.js + Express",
	"MongoDB (Mongoose)",
	"Socket.IO",
	"Render",
	"GitHub Actions",
	"Vitest",
	"Jest",
	"Playwright",
];

const ENGINEERING_FACTS = [
	"About 1,440 server tests and 990 client tests",
	"A two-user browser test runs on every pull request",
	"Race conditions in friend requests verified against a real MongoDB",
];

const GITHUB_URL = "https://github.com/SuperHuyGaming/GMU-Badminton-App";
const DOMAIN = "gmubadmintonschedule.bentruong.dev";

export default function RecruiterSection() {
	return (
		<>
			<Box
				component="section"
				aria-labelledby="showcase-recruiter-heading"
				sx={{
					py: { xs: 6, md: 10 },
				}}
			>
				<Typography
					id="showcase-recruiter-heading"
					variant="h2"
					sx={{
						fontSize: { xs: "1.625rem", md: "2rem" },
						fontWeight: 800,
						letterSpacing: "-0.02em",
						mb: 4,
					}}
				>
					For recruiters: how it&apos;s built
				</Typography>

				<Box sx={{ display: "flex", flexDirection: "column", gap: 4 }}>
					<Box>
						<Typography
							variant="h3"
							sx={{ fontSize: "1rem", fontWeight: 700, mb: 1.5, color: "text.primary" }}
						>
							Built with
						</Typography>
						<Box
							role="list"
							aria-label="Built with technologies"
							sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}
						>
							{TECH_STACK.map((tech) => (
								<Chip
									key={tech}
									role="listitem"
									label={tech}
									variant="outlined"
									sx={{
										fontWeight: 600,
										bgcolor: "background.paper",
										borderColor: "divider",
										color: "text.primary",
									}}
								/>
							))}
						</Box>
					</Box>

					<Box>
						<Typography
							variant="h3"
							sx={{ fontSize: "1rem", fontWeight: 700, mb: 1.5, color: "text.primary" }}
						>
							Architecture
						</Typography>
						<Paper
							variant="outlined"
							sx={{
								p: { xs: 2, sm: 3 },
								borderRadius: 2,
								bgcolor: "background.paper",
							}}
						>
							<ArchitectureDiagram />
						</Paper>
					</Box>

					<Box
						sx={{
							display: "grid",
							gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1.4fr) minmax(0, 1fr)" },
							gap: 3,
							alignItems: "center",
						}}
					>
						<Box>
							<Typography
								variant="h3"
								sx={{ fontSize: "1rem", fontWeight: 700, mb: 1, color: "text.primary" }}
							>
								Testing and reliability
							</Typography>
							<List disablePadding>
								{ENGINEERING_FACTS.map((fact) => (
									<ListItem key={fact} disableGutters sx={{ py: 0.75, alignItems: "flex-start" }}>
										<ListItemIcon sx={{ minWidth: 32, mt: 0.25, color: "primary.main" }}>
											<CheckCircleOutlinedIcon fontSize="small" aria-hidden="true" />
										</ListItemIcon>
										<ListItemText
											primary={fact}
											slotProps={{
												primary: { variant: "body1", color: "text.primary" },
											}}
										/>
									</ListItem>
								))}
							</List>
						</Box>

						<Box
							sx={{
								display: "flex",
								justifyContent: { xs: "flex-start", md: "flex-end" },
							}}
						>
							<Button
								component="a"
								href={GITHUB_URL}
								target="_blank"
								rel="noopener noreferrer"
								variant="outlined"
								color="primary"
								size="large"
								startIcon={<CodeOutlinedIcon />}
								endIcon={<OpenInNewIcon fontSize="small" />}
								sx={{
									minHeight: 44,
									px: 2.75,
									transition:
										"transform 150ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms ease, border-color 150ms ease",
									"&:hover": { transform: "translateY(-1px)" },
									"&:active": { transform: "translateY(1px)" },
									"@media (prefers-reduced-motion: reduce)": {
										transition: "background-color 150ms ease, border-color 150ms ease",
										"&:hover, &:active": { transform: "none" },
									},
								}}
							>
								Source code on GitHub
							</Button>
						</Box>
					</Box>
				</Box>
			</Box>

			<Box
				component="footer"
				sx={{
					pt: 3,
					pb: 2,
					borderTop: 1,
					borderColor: "divider",
					display: "flex",
					flexWrap: "wrap",
					justifyContent: "space-between",
					alignItems: "center",
					gap: 1.5,
				}}
			>
				<Typography variant="body2" color="text.secondary">
					Mason Badminton Connect
				</Typography>
				<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2 }}>
					<Link
						component={RouterLink}
						to="/privacy"
						variant="body2"
						color="text.secondary"
						sx={{
							display: "inline-flex",
							alignItems: "center",
							minHeight: 44,
							px: 0.5,
							"&:hover": { color: "text.primary" },
						}}
					>
						Privacy
					</Link>
					<Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
						{DOMAIN}
					</Typography>
				</Box>
			</Box>
		</>
	);
}
