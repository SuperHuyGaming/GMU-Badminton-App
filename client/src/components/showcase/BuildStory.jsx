import { useEffect, useRef, useState } from "react";
import { Box, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import CampaignOutlinedIcon from "@mui/icons-material/CampaignOutlined";
import RocketLaunchOutlinedIcon from "@mui/icons-material/RocketLaunchOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import VerifiedOutlinedIcon from "@mui/icons-material/VerifiedOutlined";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

/*
 * Expected build story photos (placed in client/public/showcase/story/):
 *   - /showcase/story/1.jpg
 *   - /showcase/story/2.jpg
 *   - /showcase/story/3.jpg
 *   - /showcase/story/4.jpg
 *   - /showcase/story/5.jpg
 */
const CHAPTERS = [
	{
		step: "01",
		title: "2025: The idea",
		body: "Club members kept asking in group chats when the RAC courts were free.",
		photo: "/showcase/story/1.jpg",
		alt: "Early club notes about tracking RAC badminton court availability",
		Icon: LightbulbOutlinedIcon,
	},
	{
		step: "02",
		title: "Proposing it",
		body: "Pitched a single place for court times, partners and tournaments to the club.",
		photo: "/showcase/story/2.jpg",
		alt: "Proposal for Mason Badminton Connect shared with the club",
		Icon: CampaignOutlinedIcon,
	},
	{
		step: "03",
		title: "The first version",
		body: "A schedule page and a forum, built and shipped by one student.",
		photo: "/showcase/story/3.jpg",
		alt: "First release showing the court schedule and community forum",
		Icon: RocketLaunchOutlinedIcon,
	},
	{
		step: "04",
		title: "Real players",
		body: "Friends, chat, tournaments and admin tools added from member feedback.",
		photo: "/showcase/story/4.jpg",
		alt: "Club members using partner search, messaging, and tournament tools",
		Icon: GroupsOutlinedIcon,
	},
	{
		step: "05",
		title: "Today",
		body: "A full platform with live chat, friends, moderation and automated tests.",
		photo: "/showcase/story/5.jpg",
		alt: "Current Mason Badminton Connect platform in production",
		Icon: VerifiedOutlinedIcon,
	},
];

function StoryPhotoLayer({ chapter, visible, reducedMotion }) {
	const [loaded, setLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const { Icon } = chapter;

	return (
		<Box
			aria-hidden={!visible}
			sx={(theme) => ({
				position: "absolute",
				inset: 0,
				opacity: visible ? 1 : 0,
				transition: reducedMotion ? "none" : "opacity 280ms ease",
				pointerEvents: visible ? "auto" : "none",
				display: "grid",
				placeItems: "center",
				background:
					theme.palette.mode === "light"
						? `linear-gradient(145deg, ${alpha(theme.palette.primary.main, 0.1)} 0%, ${theme.palette.background.default} 60%, ${alpha(theme.palette.primary.main, 0.05)} 100%)`
						: `linear-gradient(145deg, ${alpha(theme.palette.primary.main, 0.2)} 0%, ${theme.palette.background.default} 60%, ${alpha(theme.palette.primary.main, 0.08)} 100%)`,
			})}
		>
			{/* Neutral placeholder frame shown until /showcase/story/1.jpg..5.jpg are added */}
			<Box
				aria-hidden="true"
				sx={(theme) => ({
					width: 72,
					height: 72,
					borderRadius: 2,
					display: "grid",
					placeItems: "center",
					bgcolor: alpha(theme.palette.primary.main, theme.palette.mode === "light" ? 0.12 : 0.2),
					border: `1px solid ${alpha(theme.palette.primary.main, 0.26)}`,
					color: "primary.main",
				})}
			>
				<Icon sx={{ fontSize: 34 }} />
			</Box>

			{!failed && (
				<Box
					component="img"
					src={chapter.photo}
					alt={chapter.alt}
					loading="lazy"
					onLoad={() => setLoaded(true)}
					onError={() => setFailed(true)}
					sx={{
						position: "absolute",
						inset: 0,
						width: "100%",
						height: "100%",
						objectFit: "cover",
						opacity: loaded ? 1 : 0,
					}}
				/>
			)}
		</Box>
	);
}

export default function BuildStory() {
	const [activeIndex, setActiveIndex] = useState(0);
	const chapterRefs = useRef([]);
	const reducedMotion = usePrefersReducedMotion();

	useEffect(() => {
		if (typeof IntersectionObserver === "undefined") {
			return undefined;
		}
		const elements = chapterRefs.current.filter(Boolean);
		if (elements.length === 0) return undefined;

		const observer = new IntersectionObserver(
			(entries) => {
				const visibleEntry = entries
					.filter((entry) => entry.isIntersecting)
					.sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

				if (visibleEntry) {
					const idx = Number(visibleEntry.target.dataset.chapterIndex);
					if (!Number.isNaN(idx)) {
						setActiveIndex(idx);
					}
				}
			},
			{
				rootMargin: "-25% 0px -45% 0px",
				threshold: [0.15, 0.5, 0.85],
			}
		);

		elements.forEach((el) => observer.observe(el));
		return () => observer.disconnect();
	}, []);

	return (
		<Box
			component="section"
			aria-labelledby="showcase-story-heading"
			sx={{
				pt: { xs: 4, md: 10 },
				pb: { xs: 7, md: 10 },
				borderBottom: 1,
				borderColor: "divider",
			}}
		>
			<Typography
				id="showcase-story-heading"
				variant="h2"
				sx={{
					fontSize: { xs: "1.625rem", md: "2rem" },
					fontWeight: 800,
					letterSpacing: "-0.02em",
					mb: { xs: 3, md: 5 },
				}}
			>
				How I built it
			</Typography>

			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) minmax(0, 1.05fr)" },
					gap: { xs: 4, md: 6 },
					alignItems: "start",
				}}
			>
				<Box sx={{ display: "flex", flexDirection: "column", gap: { xs: 4, md: 3 } }}>
					{CHAPTERS.map((chapter, idx) => {
						const isActive = idx === activeIndex;
						return (
							<Box
								key={chapter.step}
								ref={(el) => {
									chapterRefs.current[idx] = el;
								}}
								data-chapter-index={idx}
								sx={(theme) => ({
									minHeight: { xs: "auto", md: "28vh" },
									display: "flex",
									flexDirection: "column",
									justifyContent: "center",
									pl: { xs: 0, md: 3 },
									py: { xs: 0, md: 2 },
									borderLeft: {
										xs: "none",
										md: `3px solid ${isActive ? theme.palette.primary.main : theme.palette.divider}`,
									},
									transition: reducedMotion ? "none" : "border-color 200ms ease",
								})}
							>
								{/* Phone layout: photo sits above each chapter's text */}
								<Box
									sx={{
										display: { xs: "block", md: "none" },
										position: "relative",
										aspectRatio: "4 / 3",
										borderRadius: 2,
										overflow: "hidden",
										border: 1,
										borderColor: "divider",
										mb: 2,
									}}
								>
									<StoryPhotoLayer chapter={chapter} visible reducedMotion={reducedMotion} />
								</Box>

								<Typography
									variant="overline"
									sx={{
										color: isActive ? "primary.main" : "text.secondary",
										fontWeight: 700,
										letterSpacing: "0.08em",
										mb: 0.5,
									}}
								>
									Chapter {chapter.step}
								</Typography>
								<Typography
									variant="h3"
									sx={{
										fontSize: { xs: "1.25rem", md: "1.375rem" },
										fontWeight: 700,
										color: "text.primary",
										mb: 1,
									}}
								>
									{chapter.title}
								</Typography>
								<Typography
									variant="body1"
									color="text.secondary"
									sx={{ fontSize: "1rem", lineHeight: 1.65, maxWidth: 480 }}
								>
									{chapter.body}
								</Typography>
							</Box>
						);
					})}
				</Box>

				{/* Desktop layout: sticky photo frame cross-fading as chapters scroll into view */}
				<Box
					sx={{
						display: { xs: "none", md: "block" },
						position: "sticky",
						top: 96,
					}}
				>
					<Box
						sx={{
							position: "relative",
							aspectRatio: "4 / 3",
							borderRadius: 2,
							overflow: "hidden",
							border: 1,
							borderColor: "divider",
							bgcolor: "background.paper",
						}}
					>
						{CHAPTERS.map((chapter, idx) => (
							<StoryPhotoLayer
								key={chapter.step}
								chapter={chapter}
								visible={idx === activeIndex}
								reducedMotion={reducedMotion}
							/>
						))}
					</Box>
				</Box>
			</Box>
		</Box>
	);
}
