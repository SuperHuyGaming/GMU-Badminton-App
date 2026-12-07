import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Link as RouterLink } from "react-router-dom";
import { motion } from "framer-motion";
import { useContext } from "react";
import { AuthContext } from "../../context/AuthContext";
import { useServerStatus } from "../../context/ServerStatusContext";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

const buttonMotionSx = {
	minHeight: 44,
	px: 2.75,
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

const fullWidthPhoneButtonSx = {
	...buttonMotionSx,
	width: { xs: "100%", sm: "auto" },
	minHeight: { xs: 48, sm: 44 },
};

export default function HeroSection() {
	const signedIn = Boolean(useContext(AuthContext)?.user);
	const { ready } = useServerStatus();
	const reducedMotion = usePrefersReducedMotion();

	const heroInitial = reducedMotion ? false : { opacity: 0, y: 12 };
	const heroAnimate = { opacity: 1, y: 0 };
	const heroTransition = reducedMotion ? { duration: 0 } : { duration: 0.35, ease: [0.2, 0, 0, 1] };

	return (
		<Box
			component="section"
			aria-labelledby="showcase-hero-heading"
			sx={{
				minHeight: { xs: "auto", md: "min(720px, calc(100vh - 104px))" },
				display: "flex",
				flexDirection: "column",
				justifyContent: "center",
				pt: { xs: 2, sm: 7, md: 9 },
				pb: { xs: 7, sm: 7, md: 9 },
				borderBottom: 1,
				borderColor: "divider",
			}}
		>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) minmax(0, 1.05fr)" },
					alignItems: "center",
					gap: { xs: 3, md: 6 },
				}}
			>
				<motion.div initial={heroInitial} animate={heroAnimate} transition={heroTransition}>
					<Box
						role="status"
						aria-live="polite"
						sx={(theme) =>
							ready
								? {
										height: 0,
										overflow: "hidden",
										m: 0,
										p: 0,
									}
								: {
										display: "inline-flex",
										alignItems: "center",
										gap: 1,
										px: 1.5,
										py: 0.5,
										mb: { xs: 2, sm: 3 },
										borderRadius: 999,
										border: `1px solid ${alpha(theme.palette.primary.main, 0.28)}`,
										bgcolor: alpha(theme.palette.primary.main, theme.palette.mode === "light" ? 0.06 : 0.14),
										color: "text.primary",
										fontSize: "0.8125rem",
										fontWeight: 600,
										lineHeight: 1.4,
									}
						}
					>
						{!ready && (
							<>
								<CircularProgress
									size={12}
									thickness={5}
									aria-hidden="true"
									sx={{ color: "primary.main", flexShrink: 0 }}
								/>
								<span>Preparing the app…</span>
							</>
						)}
					</Box>

					<Typography
						id="showcase-hero-heading"
						variant="h1"
						sx={{
							fontSize: { xs: "2.125rem", sm: "2.875rem", md: "3.5rem" },
							fontWeight: 800,
							lineHeight: 1.08,
							letterSpacing: "-0.025em",
							mb: { xs: 1.5, sm: 2.5 },
							maxWidth: 780,
							color: "text.primary",
						}}
					>
						Mason Badminton Connect
					</Typography>

					<Typography
						variant="body1"
						color="text.secondary"
						sx={{
							fontSize: { xs: "1rem", sm: "1.0625rem", md: "1.25rem" },
							lineHeight: 1.55,
							maxWidth: 660,
							mb: { xs: 3, sm: 4 },
						}}
					>
						The club app for George Mason badminton players: court times, partners, tournaments and chat in one place.
					</Typography>

					<Box
						sx={{
							display: "flex",
							flexDirection: { xs: "column", sm: "row" },
							flexWrap: { xs: "nowrap", sm: "wrap" },
							alignItems: { xs: "stretch", sm: "center" },
							gap: 1.5,
						}}
					>
						{signedIn ? (
							// Signed-in members can open /about too; they go straight back into the app.
							<Button
								component={RouterLink}
								to="/"
								variant="contained"
								color="primary"
								size="large"
								sx={fullWidthPhoneButtonSx}
							>
								Open the app
							</Button>
						) : (
							<>
								<Button
									component={RouterLink}
									to="/auth?mode=signup"
									variant="contained"
									color="primary"
									size="large"
									sx={fullWidthPhoneButtonSx}
								>
									Sign up
								</Button>
								<Button
									component={RouterLink}
									to="/auth"
									variant="outlined"
									color="primary"
									size="large"
									sx={fullWidthPhoneButtonSx}
								>
									Sign in
								</Button>
							</>
						)}
						<Button
							component={RouterLink}
							to="/tournaments"
							variant="text"
							color="primary"
							size="large"
							sx={{
								...buttonMotionSx,
								alignSelf: { xs: "center", sm: "auto" },
								px: { xs: 2, sm: 2.75 },
							}}
						>
							Browse tournaments
						</Button>
					</Box>
				</motion.div>

				{/* The real product (demo data) next to the pitch so visitors see the app right away. */}
				<Box
					sx={{
						borderRadius: 3,
						overflow: "hidden",
						border: 1,
						borderColor: "divider",
						boxShadow: "0 18px 40px rgba(0, 51, 25, 0.12)",
						bgcolor: "background.paper",
						lineHeight: 0,
					}}
				>
					<picture>
						<source
							media="(max-width:599.95px)"
							srcSet="/showcase/hero-phone.webp"
							type="image/webp"
							width={696}
							height={616}
						/>
						<source
							srcSet="/showcase/hero-640.webp 640w, /showcase/hero-1280.webp 1280w"
							sizes="(min-width: 900px) 50vw, 100vw"
							type="image/webp"
						/>
						<Box
							component="img"
							src="/showcase/hero.jpg"
							alt="The app's Community feed with a doubles drop-in post, chat and upcoming tournaments (demo data)"
							width={1280}
							height={800}
							fetchPriority="high"
							sx={{
								width: "100%",
								height: "auto",
								display: "block",
								transition: reducedMotion ? "none" : "transform 0.35s ease",
								"&:hover": reducedMotion ? {} : { transform: "scale(1.02)" },
							}}
						/>
					</picture>
				</Box>
			</Box>
		</Box>
	);
}
