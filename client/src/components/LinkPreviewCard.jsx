// client/src/components/LinkPreviewCard.jsx
import { useState } from "react";
import PropTypes from "prop-types";
import { Box, Paper, Typography, IconButton, Tooltip } from "@mui/material";
import LanguageOutlinedIcon from "@mui/icons-material/LanguageOutlined";
import CloseIcon from "@mui/icons-material/Close";

export default function LinkPreviewCard({
	preview,
	onDismiss,
	compact = false,
	sx,
}) {
	const [imageError, setImageError] = useState(false);

	if (!preview || (!preview.title && !preview.url)) {
		return null;
	}

	const url = preview.url || "";
	const title = preview.title || preview.domain || url;
	const description = preview.description || "";
	const image = preview.image || preview.imageUrl || "";
	const domain =
		preview.domain ||
		(url
			? (() => {
					try {
						return new URL(url).hostname;
					} catch {
						return "";
					}
				})()
			: "");
	const siteName = preview.siteName || domain;

	const handleCardClick = () => {
		if (url) {
			window.open(url, "_blank", "noopener,noreferrer");
		}
	};

	const handleKeyDown = (e) => {
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			handleCardClick();
		}
	};

	return (
		<Paper
			variant="outlined"
			role="link"
			tabIndex={0}
			aria-label={`Link preview: ${title} (${domain})`}
			data-testid="link-preview-card"
			onClick={handleCardClick}
			onKeyDown={handleKeyDown}
			sx={{
				position: "relative",
				display: "flex",
				minWidth: 0,
				maxWidth: "100%",
				flexDirection: { xs: "column", sm: compact ? "column" : "row" },
				borderRadius: 1.5,
				overflow: "hidden",
				cursor: "pointer",
				bgcolor: "background.paper",
				border: 1,
				borderColor: "divider",
				transition: (theme) =>
					theme.transitions.create(["transform", "box-shadow", "border-color"], {
						duration: 150,
					}),
				"&:hover": {
					transform: "translateY(-2px)",
					boxShadow: 3,
					borderColor: "primary.main",
					"& .link-preview-title": {
						color: "primary.main",
					},
				},
				...sx,
			}}
		>
			{/* Preview Thumbnail or Domain Fallback */}
			{image && !imageError ? (
				<Box
					sx={{
						width: { xs: "100%", sm: compact ? "100%" : 160 },
						height: { xs: 140, sm: compact ? 120 : "auto" },
						minHeight: { sm: 120 },
						flexShrink: 0,
						bgcolor: "action.hover",
						overflow: "hidden",
					}}
				>
					<Box
						component="img"
						src={image}
						alt={title || "Link preview thumbnail"}
						data-testid="link-preview-image"
						onError={() => setImageError(true)}
						sx={{
							width: "100%",
							height: "100%",
							objectFit: "cover",
							display: "block",
						}}
					/>
				</Box>
			) : (
				<Box
					data-testid="link-preview-fallback-icon"
					sx={{
						width: { xs: "100%", sm: compact ? "100%" : 96 },
						height: { xs: 72, sm: compact ? 72 : "auto" },
						minHeight: { sm: 96 },
						flexShrink: 0,
						bgcolor: "action.hover",
						display: "grid",
						placeItems: "center",
						color: "text.secondary",
					}}
				>
					<LanguageOutlinedIcon fontSize="medium" aria-hidden="true" />
				</Box>
			)}

			{/* Content Details */}
			<Box
				sx={{
					p: 2,
					flex: 1,
					display: "flex",
					flexDirection: "column",
					justifyContent: "center",
					minWidth: 0,
					gap: 0.5,
				}}
			>
				{/* 1-line Title */}
				<Typography
					variant="subtitle2"
					noWrap
					className="link-preview-title"
					data-testid="link-preview-title"
					sx={{
						color: "text.primary",
						pr: onDismiss ? 4 : 0,
					}}
				>
					{title}
				</Typography>

				{/* 2-line Description */}
				{description && (
					<Typography
						variant="body2"
						data-testid="link-preview-description"
						color="text.secondary"
						sx={{
							overflowWrap: "anywhere",
							wordBreak: "break-word",
							display: "-webkit-box",
							WebkitLineClamp: 2,
							WebkitBoxOrient: "vertical",
							overflow: "hidden",
						}}
					>
						{description}
					</Typography>
				)}

				{/* Caption Domain */}
				{(domain || siteName) && (
					<Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, mt: 0.25 }}>
						{domain && (
							<Typography
								variant="caption"
								color="text.secondary"
								noWrap
								data-testid="link-preview-domain"
								sx={{ textTransform: "lowercase" }}
							>
								{domain}
							</Typography>
						)}
						{siteName && siteName !== domain && (
							<Typography variant="caption" color="text.secondary" noWrap>
								· {siteName}
							</Typography>
						)}
					</Box>
				)}
			</Box>

			{/* Dismiss Button (if editing/composing) */}
			{onDismiss && (
				<Tooltip title="Remove preview">
					<IconButton
						size="small"
						aria-label="Remove link preview"
						data-testid="link-preview-dismiss-btn"
						onClick={(e) => {
							e.stopPropagation();
							onDismiss();
						}}
						sx={{
							position: "absolute",
							top: 8,
							right: 8,
							bgcolor: "background.paper",
							border: 1,
							borderColor: "divider",
							boxShadow: 1,
							"&:hover": { bgcolor: "action.hover" },
						}}
					>
						<CloseIcon fontSize="small" />
					</IconButton>
				</Tooltip>
			)}
		</Paper>
	);
}

LinkPreviewCard.propTypes = {
	preview: PropTypes.shape({
		url: PropTypes.string,
		title: PropTypes.string,
		description: PropTypes.string,
		image: PropTypes.string,
		imageUrl: PropTypes.string,
		siteName: PropTypes.string,
		domain: PropTypes.string,
	}),
	onDismiss: PropTypes.func,
	compact: PropTypes.bool,
	sx: PropTypes.object,
};
