// client/src/components/ReactionDock.jsx
import { useMemo } from "react";
import PropTypes from "prop-types";
import { Box, Paper, IconButton, Tooltip, Typography } from "@mui/material";

const DEFAULT_REACTIONS = [
	{ emoji: "👍", label: "Like", tooltip: "Like" },
	{ emoji: "❤️", label: "Love", tooltip: "Love" },
	{ emoji: "🔥", label: "Fire", tooltip: "Fire" },
	{ emoji: "🎉", label: "Celebrate", tooltip: "Celebrate" },
	{ emoji: "👏", label: "Clap", tooltip: "Clap" },
	{ emoji: "🏸", label: "Shuttle", tooltip: "Shuttle" },
];

const getReactionThemeColor = (item) => {
	const key = (item?.label || "").toLowerCase();
	if (item?.emoji === "👍" || key === "like") return "primary.main";
	if (item?.emoji === "❤️" || item?.emoji === "😡" || key === "love" || key === "angry") {
		return "error.main";
	}
	if (
		item?.emoji === "🔥" ||
		item?.emoji === "😂" ||
		item?.emoji === "😮" ||
		item?.emoji === "🎉" ||
		item?.emoji === "👏" ||
		key === "fire" ||
		key === "haha" ||
		key === "wow" ||
		key === "celebrate" ||
		key === "clap"
	) {
		return "warning.main";
	}
	if (item?.emoji === "😢" || key === "sad") return "info.main";
	return "primary.main";
};

export default function ReactionDock({
	reactions = [],
	userReaction = null,
	onReact,
	showCounts = true,
	compact = false,
	items = DEFAULT_REACTIONS,
	className,
	sx,
	"data-testid": testId = "reaction-dock",
	...rest
}) {
	// Calculate counts per emoji
	const counts = useMemo(() => {
		const map = {};
		items.forEach((item) => {
			map[item.emoji] = 0;
		});

		if (Array.isArray(reactions)) {
			reactions.forEach((r) => {
				const emoji = typeof r === "string" ? r : r?.emoji;
				if (emoji && map[emoji] !== undefined) {
					map[emoji] += 1;
				} else if (emoji) {
					map[emoji] = (map[emoji] || 0) + 1;
				}
			});
		} else if (reactions && typeof reactions === "object") {
			Object.entries(reactions).forEach(([emoji, count]) => {
				map[emoji] = Number(count) || 0;
			});
		}

		return map;
	}, [reactions, items]);

	const handleEmojiClick = (emoji) => {
		if (onReact) {
			onReact(emoji);
		}
	};

	return (
		<Paper
			role="toolbar"
			aria-label="Reactions"
			data-testid={testId}
			className={className}
			{...rest}
			sx={{
				display: "inline-flex",
				alignItems: "center",
				flexWrap: "wrap",
				gap: compact ? 0.5 : 0.75,
				py: compact ? 0.5 : 0.75,
				px: compact ? 1 : 1.5,
				borderRadius: 3,
				bgcolor: "background.paper",
				border: 1,
				borderColor: "divider",
				boxShadow: 4,
				...sx,
			}}
		>
			{items.map((item) => {
				const isSelected = userReaction === item.emoji;
				const count = counts[item.emoji] || 0;
				const activeColor = getReactionThemeColor(item);

				return (
					<Tooltip key={item.emoji} title={item.tooltip || item.label} placement="top">
						<IconButton
							aria-label={`React with ${item.label}`}
							aria-pressed={isSelected}
							data-testid={`reaction-btn-${item.label.toLowerCase()}`}
							onClick={(e) => {
								e.stopPropagation();
								handleEmojiClick(item.emoji);
							}}
							sx={{
								display: "inline-flex",
								alignItems: "center",
								gap: 0.5,
								minWidth: compact ? 36 : 40,
								minHeight: compact ? 36 : 40,
								px: compact ? 0.75 : 1,
								py: compact ? 0.5 : 0.75,
								borderRadius: 2.5,
								bgcolor: isSelected ? "action.selected" : "transparent",
								border: 1,
								borderColor: isSelected ? activeColor : "transparent",
								"&:hover": {
									bgcolor: "action.hover",
								},
							}}
						>
							<Box
								component="span"
								sx={{
									fontSize: compact ? "1.125rem" : "1.25rem",
									lineHeight: 1,
									display: "inline-block",
									userSelect: "none",
								}}
							>
								{item.emoji}
							</Box>
							{showCounts && count > 0 && (
								<Typography
									variant="caption"
									data-testid={`reaction-count-${item.label.toLowerCase()}`}
									sx={{
										fontWeight: 600,
										color: isSelected ? activeColor : "text.secondary",
										lineHeight: 1,
										minWidth: 10,
									}}
								>
									{count}
								</Typography>
							)}
						</IconButton>
					</Tooltip>
				);
			})}
		</Paper>
	);
}

ReactionDock.propTypes = {
	reactions: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
	userReaction: PropTypes.string,
	onReact: PropTypes.func,
	showCounts: PropTypes.bool,
	compact: PropTypes.bool,
	items: PropTypes.arrayOf(
		PropTypes.shape({
			emoji: PropTypes.string.isRequired,
			label: PropTypes.string.isRequired,
			tooltip: PropTypes.string,
		}),
	),
	className: PropTypes.string,
	sx: PropTypes.object,
	"data-testid": PropTypes.string,
};
