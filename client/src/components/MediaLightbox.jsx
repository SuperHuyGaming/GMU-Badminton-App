// client/src/components/MediaLightbox.jsx
import { useState, useEffect, useCallback, useRef } from "react";
import PropTypes from "prop-types";
import {
	Dialog,
	Box,
	IconButton,
	Typography,
	Chip,
	Avatar,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import CloseIcon from "@mui/icons-material/Close";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import BackToClose from "./BackToClose";
import { toSafeDownloadUrl, toSafeImageSrc } from "../utils/safeUrl";

const LIGHTBOX_BACKDROP = "rgba(0, 0, 0, 0.9)";

export default function MediaLightbox({
	open,
	onClose,
	images = [],
	initialIndex = 0,
	title = "",
	authorName = "",
	authorPic = "",
}) {
	const [currentIndex, setCurrentIndex] = useState(initialIndex);
	const touchStartX = useRef(null);
	const touchStartY = useRef(null);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setCurrentIndex(initialIndex);
	}, [initialIndex, open]);

	const total = images.length;

	const handlePrev = useCallback(() => {
		setCurrentIndex((prev) => (prev > 0 ? prev - 1 : total - 1));
	}, [total]);

	const handleNext = useCallback(() => {
		setCurrentIndex((prev) => (prev < total - 1 ? prev + 1 : 0));
	}, [total]);

	// Touch swipe navigation for mobile (50px delta threshold)
	const handleTouchStart = (e) => {
		if (e.touches && e.touches.length > 0) {
			touchStartX.current = e.touches[0].clientX;
			touchStartY.current = e.touches[0].clientY;
		}
	};

	const handleTouchEnd = (e) => {
		if (touchStartX.current === null) return;
		if (e.changedTouches && e.changedTouches.length > 0) {
			const touchEndX = e.changedTouches[0].clientX;
			const touchEndY = e.changedTouches[0].clientY;
			const diffX = touchEndX - touchStartX.current;
			const diffY = touchEndY - (touchStartY.current || 0);
			if (Math.abs(diffX) > 50 && Math.abs(diffX) > Math.abs(diffY)) {
				if (diffX < 0) {
					handleNext();
				} else {
					handlePrev();
				}
			}
		}
		touchStartX.current = null;
		touchStartY.current = null;
	};

	// Keyboard arrow navigation
	useEffect(() => {
		if (!open) return;
		const handleKeyDown = (e) => {
			if (e.key === "ArrowLeft") handlePrev();
			else if (e.key === "ArrowRight") handleNext();
			else if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [open, handlePrev, handleNext, onClose]);

	if (!images || images.length === 0) return null;

	const currentUrl = images[currentIndex] || "";
	const safeDownloadUrl = toSafeDownloadUrl(currentUrl);
	const safeCurrentImageSrc = toSafeImageSrc(currentUrl);

	const controlButtonSx = {
		width: 44,
		height: 44,
		minWidth: 44,
		minHeight: 44,
		color: "common.white",
		bgcolor: (theme) => alpha(theme.palette.common.white, 0.12),
		"&:hover": {
			bgcolor: (theme) => alpha(theme.palette.common.white, 0.24),
		},
	};

	return (
		<>
		<BackToClose active={Boolean(open)} onClose={onClose} name="photo" />
		<Dialog
			open={open}
			onClose={onClose}
			maxWidth={false}
			fullScreen
			slotProps={{
				paper: {
					"aria-label": title ? `Photo viewer: ${title}` : "Photo viewer",
					sx: {
						bgcolor: LIGHTBOX_BACKDROP,
						boxShadow: "none",
						color: "common.white",
						display: "flex",
						flexDirection: "column",
						justifyContent: "space-between",
						overflow: "hidden",
					},
				},
			}}
		>
			{/* TOP BAR */}
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 2,
					pt: { xs: "calc(12px + env(safe-area-inset-top, 0px))", md: 2 },
					pb: { xs: 1.5, md: 2 },
					pl: { xs: "calc(16px + env(safe-area-inset-left, 0px))", md: 3 },
					pr: { xs: "calc(16px + env(safe-area-inset-right, 0px))", md: 3 },
					zIndex: 10,
					flexShrink: 0,
				}}
			>
				<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
					{authorPic ? (
						<Avatar src={authorPic} alt={authorName} sx={{ width: 36, height: 36 }} />
					) : authorName ? (
						<Avatar
							sx={{
								width: 36,
								height: 36,
								bgcolor: "primary.main",
								color: "primary.contrastText",
							}}
						>
							{authorName.charAt(0).toUpperCase()}
						</Avatar>
					) : null}
					<Box sx={{ minWidth: 0 }}>
						<Typography variant="subtitle2" sx={{ color: "common.white" }} noWrap>
							{authorName || "GMU Badminton"}
						</Typography>
						{title && (
							<Typography
								variant="caption"
								noWrap
								sx={{
									color: "common.white",
									opacity: 0.72,
									maxWidth: { xs: 180, sm: 400 },
									display: "block",
								}}
							>
								{title}
							</Typography>
						)}
					</Box>
				</Box>

				<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
					{total > 1 && (
						<Chip
							label={`${currentIndex + 1} / ${total}`}
							size="small"
							sx={{
								bgcolor: (theme) => alpha(theme.palette.common.white, 0.14),
								color: "common.white",
								fontWeight: 600,
							}}
						/>
					)}

					{safeDownloadUrl && (
						<IconButton
							aria-label="Download image"
							component="a"
							href={safeDownloadUrl}
							download={`badminton-photo-${currentIndex + 1}.jpg`}
							target="_blank"
							rel="noopener noreferrer"
							data-testid="download-photo-btn"
							sx={controlButtonSx}
						>
							<DownloadOutlinedIcon fontSize="small" />
						</IconButton>
					)}

					<IconButton
						aria-label="Close fullscreen gallery"
						onClick={onClose}
						sx={controlButtonSx}
					>
						<CloseIcon fontSize="small" />
					</IconButton>
				</Box>
			</Box>

			{/* MAIN IMAGE DISPLAY WITH PREV/NEXT ARROWS */}
			<Box
				data-testid="lightbox-main-container"
				onClick={(e) => {
					if (e.target === e.currentTarget) onClose();
				}}
				onTouchStart={handleTouchStart}
				onTouchEnd={handleTouchEnd}
				sx={{
					position: "relative",
					flex: 1,
					minHeight: 0,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					px: { xs: 1, sm: 6 },
					pb: total > 1 ? 0 : "calc(16px + env(safe-area-inset-bottom, 0px))",
					overflow: "hidden",
				}}
			>
				{total > 1 && (
					<IconButton
						aria-label="Previous image"
						onClick={handlePrev}
						sx={{
							...controlButtonSx,
							position: "absolute",
							left: { xs: 8, sm: 24 },
							zIndex: 10,
						}}
					>
						<ChevronLeftIcon />
					</IconButton>
				)}

				<Box
					component="img"
					src={safeCurrentImageSrc || undefined}
					alt={`Media attachment ${currentIndex + 1}`}
					sx={{
						maxHeight: total > 1 ? { xs: "70vh", md: "78vh" } : "100%",
						maxWidth: total > 1 ? "92vw" : "100%",
						objectFit: "contain",
						borderRadius: 1,
					}}
				/>

				{total > 1 && (
					<IconButton
						aria-label="Next image"
						onClick={handleNext}
						sx={{
							...controlButtonSx,
							position: "absolute",
							right: { xs: 8, sm: 24 },
							zIndex: 10,
						}}
					>
						<ChevronRightIcon />
					</IconButton>
				)}
			</Box>

			{/* BOTTOM THUMBNAIL STRIP (for multiple images) */}
			{total > 1 && (
				<Box
					sx={{
						display: "flex",
						justifyContent: "center",
						alignItems: "center",
						gap: 1.5,
						pt: 2,
						pb: "calc(16px + env(safe-area-inset-bottom, 0px))",
						px: 2,
						overflowX: "auto",
						flexShrink: 0,
					}}
				>
					{images.map((url, idx) => (
						<Box
							key={idx}
							role="button"
							tabIndex={0}
							aria-label={`Jump to photo ${idx + 1}`}
							onClick={() => setCurrentIndex(idx)}
							onKeyDown={(e) => {
								if (e.key === "Enter" || e.key === " ") {
									e.preventDefault();
									setCurrentIndex(idx);
								}
							}}
							sx={{
								width: 56,
								height: 56,
								borderRadius: 1,
								overflow: "hidden",
								cursor: "pointer",
								border: 2,
								borderColor:
									idx === currentIndex
										? "primary.light"
										: (theme) => alpha(theme.palette.common.white, 0.25),
								opacity: idx === currentIndex ? 1 : 0.6,
								"&:hover": { opacity: 0.9 },
								flexShrink: 0,
							}}
						>
							<Box
								component="img"
								src={toSafeImageSrc(url) || undefined}
								alt={`Thumb ${idx + 1}`}
								sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
							/>
						</Box>
					))}
				</Box>
			)}
		</Dialog>
		</>
	);
}

MediaLightbox.propTypes = {
	open: PropTypes.bool.isRequired,
	onClose: PropTypes.func.isRequired,
	images: PropTypes.arrayOf(PropTypes.string),
	initialIndex: PropTypes.number,
	title: PropTypes.string,
	authorName: PropTypes.string,
	authorPic: PropTypes.string,
};
