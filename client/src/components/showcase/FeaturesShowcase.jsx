import { useEffect, useRef, useState } from "react";
import { Box, Paper, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import EventAvailableOutlinedIcon from "@mui/icons-material/EventAvailableOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import ChatBubbleOutlinedIcon from "@mui/icons-material/ChatBubbleOutlined";
import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

/*
 * Expected showcase clip assets (placed in client/public/showcase/clips/):
 *   - /showcase/clips/rac-courts.webm, -poster.jpg
 *   - /showcase/clips/partners-friends.webm, -poster.jpg
 *   - /showcase/clips/messenger-chat.webm, -poster.jpg
 *   - /showcase/clips/tournaments.webm, -poster.jpg
 */
const FEATURES = [
	{
		slug: "rac-courts",
		title: "Live court status at the RAC",
		description: "Check Linn Gym open drop-in hours and court availability before walking across campus.",
		Icon: EventAvailableOutlinedIcon,
	},
	{
		slug: "partners-friends",
		title: "Find partners and friends",
		description: "Browse club members by level and play style, add friends, and line up your next doubles game.",
		Icon: GroupsOutlinedIcon,
	},
	{
		slug: "messenger-chat",
		title: "Chat like Messenger",
		description: "Message friends from the header dropdown, compact chat windows, or floating bubbles on any page.",
		Icon: ChatBubbleOutlinedIcon,
	},
	{
		slug: "tournaments",
		title: "Tournaments in one list",
		description: "See upcoming local and regional tournaments with dates, venues, and sign-up links in one place.",
		Icon: EmojiEventsOutlinedIcon,
	},
];

function FeatureMediaSlot({ slug, Icon }) {
	const containerRef = useRef(null);
	const videoRef = useRef(null);
	const reducedMotion = usePrefersReducedMotion();
	const [inView, setInView] = useState(false);
	// "near" turns on once the card is within about a screen of the viewport and stays on: only
	// then does the poster or clip start downloading, so the hero image is not competing with them.
	const [near, setNear] = useState(false);
	const [videoFailed, setVideoFailed] = useState(false);
	const [posterLoaded, setPosterLoaded] = useState(false);
	const [posterFailed, setPosterFailed] = useState(false);

	const webmSrc = `/showcase/clips/${slug}.webm`;
	const posterSrc = `/showcase/clips/${slug}-poster.webp`;

	useEffect(() => {
		const el = containerRef.current;
		if (!el || typeof IntersectionObserver === "undefined") {
			return undefined;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[0];
				if (entry) {
					setInView(entry.isIntersecting);
				}
			},
			{ threshold: 0.25 }
		);
		observer.observe(el);
		const nearObserver = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					setNear(true);
					nearObserver.disconnect();
				}
			},
			{ rootMargin: "600px 0px" }
		);
		nearObserver.observe(el);
		return () => {
			observer.disconnect();
			nearObserver.disconnect();
		};
	}, []);

	useEffect(() => {
		const video = videoRef.current;
		if (!video) return;

		if (reducedMotion || !inView) {
			video.pause();
			return;
		}

		// With little preloaded, make sure the file starts loading before asking it to play.
		if (video.readyState === 0) video.load();
		const playPromise = video.play();
		if (playPromise && typeof playPromise.catch === "function") {
			playPromise.catch(() => {});
		}
	}, [inView, reducedMotion]);

	// Show the video element (and so its poster frame) straight away; only hide it if the clip failed.
	const showVideo = !videoFailed && !reducedMotion;

	return (
		<Box
			ref={containerRef}
			data-testid={`feature-media-${slug}`}
			aria-hidden="true"
			sx={(theme) => ({
				position: "relative",
				aspectRatio: "16 / 10",
				overflow: "hidden",
				borderBottom: `1px solid ${theme.palette.divider}`,
				background:
					theme.palette.mode === "light"
						? `linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.09)} 0%, ${theme.palette.background.default} 55%, ${alpha(theme.palette.primary.main, 0.05)} 100%)`
						: `linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.18)} 0%, ${theme.palette.background.default} 55%, ${alpha(theme.palette.primary.main, 0.08)} 100%)`,
			})}
		>
			<Box
				className="showcase-media-inner"
				sx={{
					position: "absolute",
					inset: 0,
					display: "grid",
					placeItems: "center",
					transition: "transform 250ms cubic-bezier(0.2, 0, 0, 1)",
					"@media (prefers-reduced-motion: reduce)": {
						transition: "none",
					},
				}}
			>
				{/* Neutral placeholder frame rendered until clip files are added */}
				<Box
					sx={(theme) => ({
						width: 64,
						height: 64,
						borderRadius: 2,
						display: "grid",
						placeItems: "center",
						bgcolor: alpha(theme.palette.primary.main, theme.palette.mode === "light" ? 0.12 : 0.2),
						border: `1px solid ${alpha(theme.palette.primary.main, 0.24)}`,
						color: "primary.main",
					})}
				>
					<Icon sx={{ fontSize: 32 }} />
				</Box>

				{/* Reduced-motion poster layer: shown only if the poster file exists and loads */}
				{reducedMotion && inView && !posterFailed && (
					<Box
						component="img"
						src={posterSrc}
						alt=""
						loading="lazy"
						onLoad={() => setPosterLoaded(true)}
						onError={() => setPosterFailed(true)}
						sx={{
							position: "absolute",
							inset: 0,
							width: "100%",
							height: "100%",
							objectFit: "cover",
							opacity: posterLoaded ? 1 : 0,
						}}
					/>
				)}

				<Box
					component="video"
					ref={videoRef}
					muted
					loop
					playsInline
					autoPlay={!reducedMotion && inView}
					preload={near ? "metadata" : "none"}
					poster={near ? posterSrc : undefined}
					tabIndex={-1}
					onError={() => setVideoFailed(true)}
					sx={{
						position: "absolute",
						inset: 0,
						width: "100%",
						height: "100%",
						objectFit: "cover",
						opacity: showVideo ? 1 : 0,
						pointerEvents: "none",
					}}
				>
					<source src={webmSrc} type="video/webm" />
				</Box>
			</Box>
		</Box>
	);
}

export default function FeaturesShowcase() {
	return (
		<Box
			component="section"
			aria-labelledby="showcase-features-heading"
			sx={{
				minHeight: { xs: "auto", md: "85vh" },
				display: "flex",
				flexDirection: "column",
				justifyContent: "center",
				pt: { xs: 4, md: 10 },
				pb: { xs: 7, md: 10 },
				borderBottom: 1,
				borderColor: "divider",
			}}
		>
			<Typography
				id="showcase-features-heading"
				variant="h2"
				sx={{
					fontSize: { xs: "1.625rem", md: "2rem" },
					fontWeight: 800,
					letterSpacing: "-0.02em",
					mb: { xs: 3, md: 4 },
				}}
			>
				What you can do
			</Typography>

			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" },
					gap: 3,
				}}
			>
				{FEATURES.map(({ slug, title, description, Icon }) => (
					<Paper
						key={slug}
						variant="outlined"
						sx={(theme) => ({
							overflow: "hidden",
							borderRadius: 2,
							bgcolor: "background.paper",
							transition:
								"transform 180ms cubic-bezier(0.2, 0, 0, 1), box-shadow 180ms ease, border-color 180ms ease",
							"&:hover": {
								transform: "translateY(-2px)",
								boxShadow: theme.shadows[3],
								borderColor: alpha(theme.palette.primary.main, 0.4),
								"& .showcase-media-inner": {
									transform: "scale(1.02)",
								},
							},
							"@media (prefers-reduced-motion: reduce)": {
								transition: "border-color 180ms ease",
								"&:hover": {
									transform: "none",
									"& .showcase-media-inner": {
										transform: "none",
									},
								},
							},
						})}
					>
						<FeatureMediaSlot slug={slug} Icon={Icon} />
						<Box sx={{ p: { xs: 2, sm: 3 } }}>
							<Typography
								variant="h3"
								sx={{
									fontSize: "1.125rem",
									fontWeight: 700,
									mb: 1,
									color: "text.primary",
								}}
							>
								{title}
							</Typography>
							<Typography variant="body1" color="text.secondary" sx={{ fontSize: "1rem", lineHeight: 1.6 }}>
								{description}
							</Typography>
						</Box>
					</Paper>
				))}
			</Box>
		</Box>
	);
}
