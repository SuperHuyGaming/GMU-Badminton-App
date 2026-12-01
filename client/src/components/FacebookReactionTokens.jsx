// client/src/components/FacebookReactionTokens.jsx
import PropTypes from "prop-types";
import { Box } from "@mui/material";
import { normalizeReactionEmoji } from "../constants/reactions";

const srOnlySx = {
	position: "absolute",
	width: 1,
	height: 1,
	overflow: "hidden",
	clip: "rect(0, 0, 0, 0)",
	whiteSpace: "nowrap",
	border: 0,
};

const tokenCircleSx = (size, bgcolor, color) => ({
	width: size,
	height: size,
	minWidth: size,
	borderRadius: "50%",
	bgcolor,
	color,
	display: "inline-flex",
	alignItems: "center",
	justifyContent: "center",
	flexShrink: 0,
	position: "relative",
	boxShadow: 1,
});

/**
 * Like Reaction Token Badge
 */
export const FacebookLikeToken = ({ size = 18 }) => (
	<Box component="span" sx={tokenCircleSx(size, "primary.main", "primary.contrastText")}>
		<svg
			viewBox="0 0 24 24"
			width={Math.round(size * 0.62)}
			height={Math.round(size * 0.62)}
			fill="currentColor"
			aria-hidden="true"
		>
			<path d="M4 21h1V8H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2zm17-12a2.82 2.82 0 0 0-2.4-2.8h-4.9l.7-3.4.1-.7a1.67 1.67 0 0 0-.5-1.2L13 0 7.6 5.4a2.91 2.91 0 0 0-.6 1.6v12a2 2 0 0 0 2 2h9a2.4 2.4 0 0 0 2.3-1.6l2.3-5.4a2.15 2.15 0 0 0 .4-.9V9z" />
		</svg>
		<Box component="span" sx={srOnlySx}>
			👍
		</Box>
	</Box>
);

/**
 * Love Reaction Token Badge
 */
export const FacebookLoveToken = ({ size = 18 }) => (
	<Box component="span" sx={tokenCircleSx(size, "error.main", "error.contrastText")}>
		<svg
			viewBox="0 0 24 24"
			width={Math.round(size * 0.62)}
			height={Math.round(size * 0.62)}
			fill="currentColor"
			aria-hidden="true"
		>
			<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
		</svg>
		<Box component="span" sx={srOnlySx}>
			❤️
		</Box>
	</Box>
);

/**
 * Haha Reaction Token Badge
 */
export const FacebookHahaToken = ({ size = 18 }) => (
	<Box component="span" sx={tokenCircleSx(size, "warning.main", "warning.contrastText")}>
		<svg
			viewBox="0 0 24 24"
			width={Math.round(size * 0.78)}
			height={Math.round(size * 0.78)}
			fill="none"
			aria-hidden="true"
		>
			<path d="M6 9.5l3 2-3 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
			<path d="M18 9.5l-3 2 3 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
			<path d="M7 14c0 3 2.2 5 5 5s5-2 5-5H7z" fill="currentColor" />
		</svg>
		<Box component="span" sx={srOnlySx}>
			😂
		</Box>
	</Box>
);

/**
 * Wow Reaction Token Badge
 */
export const FacebookWowToken = ({ size = 18 }) => (
	<Box component="span" sx={tokenCircleSx(size, "warning.main", "warning.contrastText")}>
		<svg
			viewBox="0 0 24 24"
			width={Math.round(size * 0.78)}
			height={Math.round(size * 0.78)}
			fill="none"
			aria-hidden="true"
		>
			<path d="M6 7c1-.8 2.5-.8 3.5 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
			<path d="M14.5 7c1-.8 2.5-.8 3.5 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
			<circle cx="8" cy="10.5" r="2" fill="currentColor" />
			<circle cx="16" cy="10.5" r="2" fill="currentColor" />
			<ellipse cx="12" cy="16.5" rx="3" ry="3.8" fill="currentColor" />
		</svg>
		<Box component="span" sx={srOnlySx}>
			😮
		</Box>
	</Box>
);

/**
 * Sad Reaction Token Badge
 */
export const FacebookSadToken = ({ size = 18 }) => (
	<Box component="span" sx={tokenCircleSx(size, "info.main", "info.contrastText")}>
		<svg
			viewBox="0 0 24 24"
			width={Math.round(size * 0.78)}
			height={Math.round(size * 0.78)}
			fill="none"
			aria-hidden="true"
		>
			<path d="M6 8c1 .4 2.2 0 3-.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
			<path d="M18 8c-1 .4-2.2 0-3-.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
			<circle cx="8" cy="11.5" r="1.8" fill="currentColor" />
			<circle cx="16" cy="11.5" r="1.8" fill="currentColor" />
			<path d="M9 17.5c1-1 5-1 6 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
		</svg>
		<Box component="span" sx={srOnlySx}>
			😢
		</Box>
	</Box>
);

/**
 * Angry Reaction Token Badge
 */
export const FacebookAngryToken = ({ size = 18 }) => (
	<Box component="span" sx={tokenCircleSx(size, "error.main", "error.contrastText")}>
		<svg
			viewBox="0 0 24 24"
			width={Math.round(size * 0.78)}
			height={Math.round(size * 0.78)}
			fill="none"
			aria-hidden="true"
		>
			<path d="M6 7.5l4 2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
			<path d="M18 7.5l-4 2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
			<circle cx="8.5" cy="12" r="2" fill="currentColor" />
			<circle cx="15.5" cy="12" r="2" fill="currentColor" />
			<path d="M8 18c1.5-1.5 6.5-1.5 8 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
		</svg>
		<Box component="span" sx={srOnlySx}>
			😡
		</Box>
	</Box>
);

const tokenPropTypes = {
	size: PropTypes.number,
};

FacebookLikeToken.propTypes = tokenPropTypes;
FacebookLoveToken.propTypes = tokenPropTypes;
FacebookHahaToken.propTypes = tokenPropTypes;
FacebookWowToken.propTypes = tokenPropTypes;
FacebookSadToken.propTypes = tokenPropTypes;
FacebookAngryToken.propTypes = tokenPropTypes;

/**
 * Universal Reaction Icon Token Component
 * Maps any reaction (including legacy emojis) to themed reaction tokens.
 */
export const FacebookReactionIcon = ({ emoji, size = 18 }) => {
	const normalized = normalizeReactionEmoji(emoji);
	switch (normalized) {
		case "👍":
			return <FacebookLikeToken size={size} />;
		case "❤️":
			return <FacebookLoveToken size={size} />;
		case "😂":
			return <FacebookHahaToken size={size} />;
		case "😮":
			return <FacebookWowToken size={size} />;
		case "😢":
			return <FacebookSadToken size={size} />;
		case "😡":
			return <FacebookAngryToken size={size} />;
		default:
			return <FacebookLikeToken size={size} />;
	}
};

FacebookReactionIcon.propTypes = {
	emoji: PropTypes.string,
	size: PropTypes.number,
};

export default FacebookReactionIcon;
