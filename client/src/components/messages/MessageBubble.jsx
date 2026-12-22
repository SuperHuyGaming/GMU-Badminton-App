// client/src/components/messages/MessageBubble.jsx
import { memo, useRef, useState } from "react";
import { Avatar, Box, ButtonBase, Typography, useTheme } from "@mui/material";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";
import { getOptimizedAvatar } from "../../utils/image";
import MediaLightbox from "../MediaLightbox";
import LinkedText from "./LinkedText";
import { formatTime, isImageUrl } from "./messageUtils";

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 10;

const MessageBubble = memo(function MessageBubble({
	message,
	isMe,
	isPrevSame,
	isNextSame,
	showDateSeparator,
	isLastRead,
	showSentLabel,
	partner,
	onInspect,
	onRetry,
	onOpenPhoto,
}) {
	const theme = useTheme();
	const [showInlineTime, setShowInlineTime] = useState(false);
	const [localLightboxOpen, setLocalLightboxOpen] = useState(false);

	const pressTimerRef = useRef(null);
	const pressOriginRef = useRef(null);
	const longPressedRef = useRef(false);

	const isFailed = message.status === "failed";
	const isSending = message.status === "sending";
	const isThumbsUp = message.content === "👍";
	// Group messages say what they are, so an address typed as text stays a link: loading it as a picture
	// would tell its owner who opened the chat. One-to-one photos are addresses sent as text.
	const isImage = !message.isDeletedByAdmin && (!message.kind || message.kind === "photo") && isImageUrl(message.content);
	const partnerName = partner?.name || "Player";
	const timestamp = message.timestamp || message.createdAt;

	// The options sheet shows the original text, so a removed message has none.
	const inspect = () => {
		if (!message.isDeletedByAdmin) onInspect?.(message);
	};

	const clearLongPress = () => {
		if (pressTimerRef.current) {
			clearTimeout(pressTimerRef.current);
			pressTimerRef.current = null;
		}
		pressOriginRef.current = null;
	};

	const startLongPress = (clientX, clientY) => {
		if (isFailed) return;
		clearLongPress();
		longPressedRef.current = false;
		pressOriginRef.current = { x: clientX, y: clientY };
		pressTimerRef.current = setTimeout(() => {
			longPressedRef.current = true;
			pressTimerRef.current = null;
			inspect();
		}, LONG_PRESS_MS);
	};

	const checkMoveCancel = (clientX, clientY) => {
		if (!pressOriginRef.current) return;
		const dx = Math.abs(clientX - pressOriginRef.current.x);
		const dy = Math.abs(clientY - pressOriginRef.current.y);
		if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
			clearLongPress();
		}
	};

	const handlePointerDown = (e) => {
		if (e.button && e.button !== 0) return;
		startLongPress(e.clientX, e.clientY);
	};

	const handlePointerMove = (e) => {
		checkMoveCancel(e.clientX, e.clientY);
	};

	const handleTouchStart = (e) => {
		if (pressTimerRef.current) return;
		const touch = e.touches?.[0];
		if (!touch) return;
		startLongPress(touch.clientX, touch.clientY);
	};

	const handleTouchMove = (e) => {
		const touch = e.touches?.[0];
		if (!touch) return;
		checkMoveCancel(touch.clientX, touch.clientY);
	};

	const handleContextMenu = (e) => {
		if (isFailed) return;
		e.preventDefault();
		clearLongPress();
		longPressedRef.current = true;
		inspect();
	};

	const openPhoto = () => {
		if (!isImage || isFailed) return;
		if (onOpenPhoto) {
			onOpenPhoto(message);
		} else {
			setLocalLightboxOpen(true);
		}
	};

	const handleBubbleClick = () => {
		if (isFailed) {
			onRetry?.(message);
			return;
		}
		if (longPressedRef.current) {
			longPressedRef.current = false;
			return;
		}
		if (isImage) {
			openPhoto();
			return;
		}
		setShowInlineTime((prev) => !prev);
	};

	const handleKeyDown = (e) => {
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			if (isFailed) {
				onRetry?.(message);
			} else if (isImage) {
				openPhoto();
			} else {
				inspect();
			}
		}
	};

	const receivedBg = theme.palette.mode === "dark" ? theme.palette.grey[800] : theme.palette.grey[100];

	const bubbleRadii = isMe
		? {
			borderTopLeftRadius: 18,
			borderBottomLeftRadius: 18,
			borderTopRightRadius: isPrevSame ? 4 : 18,
			borderBottomRightRadius: isNextSame ? 4 : 18,
		}
		: {
			borderTopRightRadius: 18,
			borderBottomRightRadius: 18,
			borderTopLeftRadius: isPrevSame ? 4 : 18,
			borderBottomLeftRadius: isNextSame ? 4 : 18,
		};

	const accessibleLabel = isFailed
		? `Failed message: ${isImage ? "Photo" : message.content}. Tap to retry.`
		: isImage
			? `View photo from ${isMe ? "You" : partnerName}`
			: messageLabel(isMe ? "You" : partnerName, message.isDeletedByAdmin ? "Message removed by an admin" : message.content, Boolean(onInspect));

	return (
		<Box sx={{ display: "flex", flexDirection: "column", width: "100%" }}>
			{showDateSeparator && timestamp ? (
				<Typography
					variant="caption"
					color="text.secondary"
					sx={{
						textAlign: "center",
						width: "100%",
						display: "block",
						my: 1.5,
						fontWeight: 500,
					}}
				>
					{formatTime(timestamp)}
				</Typography>
			) : null}

			<Box
				sx={{
					display: "flex",
					justifyContent: isMe ? "flex-end" : "flex-start",
					alignItems: "flex-end",
					gap: 1,
					mb: isNextSame ? 0.375 : 1.25,
				}}
			>
				{!isMe ? (
					<Box sx={{ width: 28, height: 28, flexShrink: 0, display: "flex", alignItems: "flex-end" }}>
						{!isNextSame ? (
							<Avatar
								src={getOptimizedAvatar(partner?.profilePic || "", 40)}
								alt=""
								sx={{ width: 28, height: 28, fontSize: "0.75rem" }}
							>
								{partnerName.charAt(0).toUpperCase()}
							</Avatar>
						) : null}
					</Box>
				) : null}

				<Box
					sx={{
						display: "flex",
						flexDirection: "column",
						alignItems: isMe ? "flex-end" : "flex-start",
						maxWidth: "78%",
						minWidth: 0,
					}}
				>
					<Box
						role="button"
						tabIndex={0}
						aria-label={accessibleLabel}
						onPointerDown={handlePointerDown}
						onPointerMove={handlePointerMove}
						onPointerUp={clearLongPress}
						onPointerCancel={clearLongPress}
						onTouchStart={handleTouchStart}
						onTouchMove={handleTouchMove}
						onTouchEnd={clearLongPress}
						onTouchCancel={clearLongPress}
						onContextMenu={handleContextMenu}
						onClick={handleBubbleClick}
						onKeyDown={handleKeyDown}
						sx={{
							...bubbleRadii,
							py: isThumbsUp ? 0.25 : (isImage ? 0.5 : 1),
							px: isThumbsUp ? 0.5 : (isImage ? 0.5 : 1.75),
							bgcolor: isThumbsUp
								? "transparent"
								: (isMe ? "primary.main" : receivedBg),
							color: isMe ? "primary.contrastText" : "text.primary",
							opacity: isSending || isFailed ? 0.72 : 1,
							border: message.isDeletedByAdmin
								? "1px dashed"
								: (isFailed ? "1px solid" : "none"),
							borderColor: message.isDeletedByAdmin
								? (isMe ? "primary.contrastText" : "error.main")
								: (isFailed ? "error.main" : undefined),
							cursor: "pointer",
							wordBreak: "break-word",
							overflowWrap: "anywhere",
							userSelect: "none",
							WebkitTouchCallout: "none",
							maxWidth: "100%",
							transition: "opacity 150ms ease",
							"&:focus-visible": {
								outline: "2px solid",
								outlineColor: "primary.main",
								outlineOffset: 2,
							},
						}}
					>
						{message.isDeletedByAdmin ? (
							<Typography
								variant="body2"
								sx={{
									fontStyle: "italic",
									color: isMe ? "primary.contrastText" : "error.main",
									opacity: isMe ? 0.85 : 1,
								}}
							>
								[This message was removed by an Admin]
							</Typography>
						) : isImage ? (
							<Box sx={{ display: "flex", flexDirection: "column" }}>
								<Typography variant="body1" sx={{ display: "none" }}>
									{message.content}
								</Typography>
								<Box
									component="img"
									src={message.content.trim()}
									alt="Shared attachment"
									loading="lazy"
									sx={{
										maxWidth: "min(240px, 100%)",
										maxHeight: 280,
										borderRadius: "14px",
										display: "block",
										objectFit: "cover",
									}}
								/>
							</Box>
						) : isThumbsUp ? (
							<Typography
								variant="body1"
								sx={{ fontSize: "2.25rem", lineHeight: 1.1, py: 0.25, userSelect: "none" }}
							>
								👍
							</Typography>
						) : (
							<Typography
								variant="body1"
								sx={{
									fontSize: "1rem",
									lineHeight: 1.4,
									whiteSpace: "pre-wrap",
								}}
							>
								<LinkedText text={message.content} />
							</Typography>
						)}
					</Box>

					{showInlineTime && timestamp && !isFailed ? (
						<Typography
							variant="caption"
							color="text.secondary"
							sx={{ mt: 0.25, px: 0.5 }}
						>
							{formatTime(timestamp)}
						</Typography>
					) : null}

					{isFailed ? (
						<ButtonBase
							onClick={() => onRetry?.(message)}
							aria-label="Not sent. Tap to retry"
							sx={{
								mt: 0.25,
								minHeight: 44,
								px: 1,
								borderRadius: 1,
								display: "inline-flex",
								alignItems: "center",
								gap: 0.5,
								color: "error.main",
								"&:active": { bgcolor: "action.hover" },
							}}
						>
							<ErrorOutlineIcon sx={{ fontSize: 16 }} aria-hidden="true" />
							<Typography variant="caption" sx={{ color: "error.main", fontWeight: 600 }}>
								Not sent. Tap to retry
							</Typography>
						</ButtonBase>
					) : isMe && isSending && !isNextSame ? (
						<Typography variant="caption" color="text.secondary" sx={{ mt: 0.25, px: 0.5 }}>
							Sending...
						</Typography>
					) : isMe && isLastRead ? (
						<Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.375, px: 0.25 }}>
							<Avatar
								src={getOptimizedAvatar(partner?.profilePic || "", 24)}
								alt=""
								sx={{ width: 15, height: 15, fontSize: "0.625rem" }}
							>
								{partnerName.charAt(0).toUpperCase()}
							</Avatar>
							<Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1 }}>
								Seen
							</Typography>
						</Box>
					) : isMe && showSentLabel && !message.read ? (
						<Typography variant="caption" color="text.secondary" sx={{ mt: 0.25, px: 0.5 }}>
							Sent
						</Typography>
					) : null}
				</Box>
			</Box>
			{localLightboxOpen ? (
				<MediaLightbox
					open={localLightboxOpen}
					onClose={() => setLocalLightboxOpen(false)}
					images={[message.content.trim()]}
					authorName={isMe ? "You" : partnerName}
					authorPic={isMe ? "" : (partner?.profilePic || "")}
					title={timestamp ? formatTime(timestamp) : ""}
				/>
			) : null}
		</Box>
	);
});

// "Anna: Courts at 7? Long press for options." The hint only when there are options to open.
const messageLabel = (who, text, hasOptions) => {
	const said = `${who}: ${text}`;
	const ended = /[.!?…]$/.test(String(text || "").trim()) ? said : `${said}.`;
	return hasOptions ? `${ended} Long press for options.` : ended;
};

export default MessageBubble;
