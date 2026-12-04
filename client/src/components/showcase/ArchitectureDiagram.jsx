import { Box, useMediaQuery } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";

const DIAGRAM_LABEL =
	"System architecture diagram: Browser React app on Render CDN connects to Express API and Socket.IO on Render, which connects to MongoDB Atlas, Cloudinary for images, and the tournament scraper service.";

export default function ArchitectureDiagram() {
	const theme = useTheme();
	const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

	const surface = theme.palette.background.paper;
	const subtleSurface = alpha(theme.palette.primary.main, theme.palette.mode === "light" ? 0.06 : 0.14);
	const border = theme.palette.divider;
	const accent = theme.palette.primary.main;
	const textPrimary = theme.palette.text.primary;
	const textSecondary = theme.palette.text.secondary;
	const font = theme.typography.fontFamily;

	const markerId = isMobile ? "arch-arrow-mobile" : "arch-arrow-desktop";

	if (isMobile) {
		return (
			<Box sx={{ width: "100%", overflow: "hidden" }}>
				<svg
					role="img"
					aria-label={DIAGRAM_LABEL}
					viewBox="0 0 340 430"
					width="100%"
					style={{ display: "block", height: "auto", fontFamily: font }}
				>
					<title>Mason Badminton Connect system architecture</title>
					<defs>
						<marker
							id={markerId}
							viewBox="0 0 10 10"
							refX="8"
							refY="5"
							markerWidth="6"
							markerHeight="6"
							orient="auto-start-reverse"
						>
							<path d="M 0 1 L 10 5 L 0 9 z" fill={accent} />
						</marker>
					</defs>

					{/* Browser */}
					<rect x="20" y="16" width="300" height="68" rx="10" fill={surface} stroke={accent} strokeWidth="1.5" />
					<text x="170" y="45" textAnchor="middle" fill={textPrimary} fontSize="15" fontWeight="700">
						Browser
					</text>
					<text x="170" y="66" textAnchor="middle" fill={textSecondary} fontSize="12.5">
						React app on Render&apos;s CDN
					</text>

					<line x1="170" y1="84" x2="170" y2="118" stroke={accent} strokeWidth="1.75" markerEnd={`url(#${markerId})`} />

					{/* Express API + Socket.IO */}
					<rect x="20" y="122" width="300" height="72" rx="10" fill={subtleSurface} stroke={accent} strokeWidth="1.75" />
					<text x="170" y="152" textAnchor="middle" fill={textPrimary} fontSize="15" fontWeight="700">
						Express API + Socket.IO
					</text>
					<text x="170" y="174" textAnchor="middle" fill={textSecondary} fontSize="12.5">
						Render web service
					</text>

					<line x1="170" y1="194" x2="170" y2="228" stroke={accent} strokeWidth="1.75" markerEnd={`url(#${markerId})`} />

					{/* MongoDB Atlas */}
					<rect x="20" y="232" width="300" height="68" rx="10" fill={surface} stroke={accent} strokeWidth="1.5" />
					<text x="170" y="261" textAnchor="middle" fill={textPrimary} fontSize="15" fontWeight="700">
						MongoDB Atlas
					</text>
					<text x="170" y="282" textAnchor="middle" fill={textSecondary} fontSize="12.5">
						Managed database (Mongoose)
					</text>

					{/* Connectors to side services */}
					<path
						d="M 92 194 L 92 214 L 10 214 L 10 358 L 20 358"
						fill="none"
						stroke={border}
						strokeWidth="1.5"
						strokeDasharray="4 3"
					/>
					<path
						d="M 248 194 L 248 214 L 330 214 L 330 358 L 320 358"
						fill="none"
						stroke={border}
						strokeWidth="1.5"
						strokeDasharray="4 3"
					/>

					{/* Side boxes */}
					<rect x="20" y="324" width="142" height="72" rx="10" fill={surface} stroke={border} strokeWidth="1.5" />
					<text x="91" y="354" textAnchor="middle" fill={textPrimary} fontSize="13.5" fontWeight="700">
						Cloudinary
					</text>
					<text x="91" y="375" textAnchor="middle" fill={textSecondary} fontSize="12">
						Images
					</text>

					<rect x="178" y="324" width="142" height="72" rx="10" fill={surface} stroke={border} strokeWidth="1.5" />
					<text x="249" y="354" textAnchor="middle" fill={textPrimary} fontSize="13.5" fontWeight="700">
						Scraper service
					</text>
					<text x="249" y="375" textAnchor="middle" fill={textSecondary} fontSize="12">
						Tournaments
					</text>
				</svg>
			</Box>
		);
	}

	return (
		<Box sx={{ width: "100%", overflow: "hidden" }}>
			<svg
				role="img"
				aria-label={DIAGRAM_LABEL}
				viewBox="0 0 820 260"
				width="100%"
				style={{ display: "block", height: "auto", fontFamily: font }}
			>
				<title>Mason Badminton Connect system architecture</title>
				<defs>
					<marker
						id={markerId}
						viewBox="0 0 10 10"
						refX="8"
						refY="5"
						markerWidth="6"
						markerHeight="6"
						orient="auto-start-reverse"
					>
						<path d="M 0 1 L 10 5 L 0 9 z" fill={accent} />
					</marker>
				</defs>

				{/* Browser */}
				<rect x="16" y="34" width="218" height="82" rx="10" fill={surface} stroke={accent} strokeWidth="1.5" />
				<text x="125" y="68" textAnchor="middle" fill={textPrimary} fontSize="15" fontWeight="700">
					Browser
				</text>
				<text x="125" y="91" textAnchor="middle" fill={textSecondary} fontSize="12.5">
					React app on Render&apos;s CDN
				</text>

				<line x1="234" y1="75" x2="290" y2="75" stroke={accent} strokeWidth="1.75" markerEnd={`url(#${markerId})`} />

				{/* Express API + Socket.IO */}
				<rect x="296" y="34" width="228" height="82" rx="10" fill={subtleSurface} stroke={accent} strokeWidth="1.75" />
				<text x="410" y="68" textAnchor="middle" fill={textPrimary} fontSize="15" fontWeight="700">
					Express API + Socket.IO
				</text>
				<text x="410" y="91" textAnchor="middle" fill={textSecondary} fontSize="12.5">
					Render
				</text>

				<line x1="524" y1="75" x2="580" y2="75" stroke={accent} strokeWidth="1.75" markerEnd={`url(#${markerId})`} />

				{/* MongoDB Atlas */}
				<rect x="586" y="34" width="218" height="82" rx="10" fill={surface} stroke={accent} strokeWidth="1.5" />
				<text x="695" y="68" textAnchor="middle" fill={textPrimary} fontSize="15" fontWeight="700">
					MongoDB Atlas
				</text>
				<text x="695" y="91" textAnchor="middle" fill={textSecondary} fontSize="12.5">
					Primary database
				</text>

				{/* Branches from API to side services */}
				<path
					d="M 366 116 L 366 144 L 274 144 L 274 168"
					fill="none"
					stroke={accent}
					strokeWidth="1.5"
					strokeDasharray="5 3"
					markerEnd={`url(#${markerId})`}
				/>
				<path
					d="M 454 116 L 454 144 L 546 144 L 546 168"
					fill="none"
					stroke={accent}
					strokeWidth="1.5"
					strokeDasharray="5 3"
					markerEnd={`url(#${markerId})`}
				/>

				{/* Cloudinary */}
				<rect x="164" y="172" width="220" height="68" rx="10" fill={surface} stroke={border} strokeWidth="1.5" />
				<text x="274" y="201" textAnchor="middle" fill={textPrimary} fontSize="14.5" fontWeight="700">
					Cloudinary
				</text>
				<text x="274" y="222" textAnchor="middle" fill={textSecondary} fontSize="12.5">
					Images
				</text>

				{/* Tournament Scraper */}
				<rect x="436" y="172" width="220" height="68" rx="10" fill={surface} stroke={border} strokeWidth="1.5" />
				<text x="546" y="201" textAnchor="middle" fill={textPrimary} fontSize="14.5" fontWeight="700">
					Tournament scraper
				</text>
				<text x="546" y="222" textAnchor="middle" fill={textSecondary} fontSize="12.5">
					Background service
				</text>
			</svg>
		</Box>
	);
}
