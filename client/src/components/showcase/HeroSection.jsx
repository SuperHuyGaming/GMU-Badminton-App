import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Link as RouterLink } from "react-router-dom";
import { motion } from "framer-motion";
import { useContext } from "react";
import { AuthContext } from "../../context/AuthContext";
import { useServerStatus } from "../../context/ServerStatusContext";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

const PRODUCTION_DOMAIN = "gmubadmintonschedule.bentruong.dev";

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

export default function HeroSection({ visits }) {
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
				py: { xs: 5, sm: 7, md: 9 },
				borderBottom: 1,
				borderColor: "divider",
			}}
		>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) minmax(0, 1.05fr)" },
					alignItems: "center",
					gap: { xs: 4, md: 6 },
				}}
			>
			<motion.div initial={heroInitial} animate={heroAnimate} transition={heroTransition}>
				<Box
					sx={{
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						gap: 1.5,
						mb: 3,
					}}
				>
					<Box
						role="status"
						aria-live="polite"
						sx={(theme) => ({
							display: "inline-flex",
							alignItems: "center",
							gap: 1,
							px: 1.5,
							py: 0.5,
							borderRadius: 999,
							border: `1px solid ${alpha(theme.palette.primary.main, 0.28)}`,
							bgcolor: alpha(theme.palette.primary.main, theme.palette.mode === "light" ? 0.06 : 0.14),
							color: "text.primary",
							fontSize: "0.8125rem",
							fontWeight: 600,
							lineHeight: 1.4,
						})}
					>
						{ready ? (
							<Box
								component="span"
								aria-hidden="true"
								sx={{
									width: 8,
									height: 8,
									borderRadius: "50%",
									bgcolor: "success.main",
									flexShrink: 0,
								}}
							/>
						) : (
							<CircularProgress
								size={12}
								thickness={5}
								aria-hidden="true"
								sx={{ color: "primary.main", flexShrink: 0 }}
							/>
						)}
						<span>{ready ? "Ready" : "Preparing the app…"}</span>
					</Box>

					<Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
						Live at {PRODUCTION_DOMAIN}
					</Typography>
				</Box>

				<Typography
					id="showcase-hero-heading"
					variant="h1"
					sx={{
						fontSize: { xs: "2.125rem", sm: "2.875rem", md: "3.5rem" },
						fontWeight: 800,
						lineHeight: 1.08,
						letterSpacing: "-0.025em",
						mb: 2.5,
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
						fontSize: { xs: "1.0625rem", md: "1.25rem" },
						lineHeight: 1.55,
						maxWidth: 660,
						mb: 4,
					}}
				>
					The club app for George Mason badminton players: court times, partners, tournaments and chat in one place.
				</Typography>

				<Box
					sx={{
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						gap: 1.5,
					}}
				>
					{signedIn ? (
						// Signed-in members can open /about too; they go straight back into the app.
						<Button component={RouterLink} to="/" variant="contained" color="primary" size="large" sx={buttonMotionSx}>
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
								sx={buttonMotionSx}
							>
								Sign up
							</Button>
							<Button
								component={RouterLink}
								to="/auth"
								variant="outlined"
								color="primary"
								size="large"
								sx={buttonMotionSx}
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
						sx={buttonMotionSx}
					>
						Browse tournaments
					</Button>
				</Box>

				{visits && (
					<Typography
						variant="body2"
						color="text.secondary"
						sx={{
							mt: 3.5,
							display: "flex",
							alignItems: "center",
							gap: 1,
							fontWeight: 500,
						}}
					>
						<Box
							component="span"
							aria-hidden="true"
							sx={{
								width: 8,
								height: 8,
								borderRadius: "50%",
								bgcolor: "success.main",
								flexShrink: 0,
							}}
						/>
						{visits.live} online now · {visits.total.toLocaleString()} visitors
					</Typography>
				)}
			</motion.div>
			{/* The real product (fake demo data) next to the pitch: a recruiter sees the app at once. */}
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
				<Box
					component="img"
					src="/showcase/hero.jpg"
					// Phones download the 640px WebP (~22 KB) instead of the 1280px JPEG; it is the page's
					// largest paint, so its size decides how fast the page looks loaded.
					srcSet="/showcase/hero-640.webp 640w, /showcase/hero-1280.webp 1280w"
					sizes="(min-width: 900px) 50vw, 100vw"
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
			</Box>
			</Box>
		</Box>
	);
}
