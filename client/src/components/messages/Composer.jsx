// client/src/components/messages/Composer.jsx
import { useEffect, useRef } from "react";
import { Box, CircularProgress, IconButton, InputBase, Typography, useTheme } from "@mui/material";
import SendIcon from "@mui/icons-material/Send";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import ThumbUpOutlinedIcon from "@mui/icons-material/ThumbUpOutlined";
import { isComposingKey, useImeComposition } from "../../utils/ime";
import { PHOTO_TYPES } from "./photoRules";

export default function Composer({
	value,
	onChange,
	onSend,
	onQuickLike,
	onSelectImage,
	onFocus,
	isUploadingImage = false,
	isKeyboardOpen = false,
	unavailable = false,
	disabled = false,
}) {
	const theme = useTheme();
	const fileInputRef = useRef(null);
	const ime = useImeComposition();
	const draftSentRef = useRef(false);

	useEffect(() => {
		if (!value) {
			draftSentRef.current = false;
		}
	}, [value]);

	if (unavailable) {
		return (
			<Box
				sx={{
					px: 2,
					pt: 1.5,
					pb: "calc(12px + env(safe-area-inset-bottom, 0px))",
					borderTop: "1px solid",
					borderColor: "divider",
					bgcolor: "background.paper",
					textAlign: "center",
					flexShrink: 0,
				}}
			>
				<Typography variant="body2" color="text.secondary">
					This account is no longer available. You can&apos;t reply.
				</Typography>
			</Box>
		);
	}

	const hasText = Boolean(value && value.trim());
	const pillBg = theme.palette.mode === "dark" ? theme.palette.grey[800] : theme.palette.grey[100];

	const handleChange = (e) => {
		draftSentRef.current = false;
		onChange?.(e);
	};

	const sendDraft = () => {
		if (disabled || draftSentRef.current) return;
		const committed = ime.commitText(value);
		if (!committed.trim()) return;
		draftSentRef.current = true;
		onSend?.(committed);
	};

	const handleSubmit = (e) => {
		e.preventDefault();
		sendDraft();
	};

	const handleFileChange = (e) => {
		const file = e.target.files?.[0];
		if (file) {
			onSelectImage?.(file);
		}
		if (fileInputRef.current) {
			fileInputRef.current.value = "";
		}
	};

	return (
		<Box
			component="form"
			onSubmit={handleSubmit}
			sx={{
				px: 1,
				pt: 1,
				pb: isKeyboardOpen ? 1 : "calc(8px + env(safe-area-inset-bottom, 0px))",
				borderTop: "1px solid",
				borderColor: "divider",
				bgcolor: "background.paper",
				display: "flex",
				alignItems: "flex-end",
				gap: 1,
				flexShrink: 0,
				width: "100%",
				boxSizing: "border-box",
			}}
		>
			{/* No photo handler (group chats until photos land) means no photo button. */}
			{onSelectImage ? (
				<>
					<IconButton
						type="button"
						aria-label="Attach photo or image"
						disabled={isUploadingImage || disabled}
						onClick={() => fileInputRef.current?.click()}
						sx={{
							color: "primary.main",
							width: 44,
							height: 44,
							minWidth: 44,
							minHeight: 44,
							flexShrink: 0,
							"&:active": { bgcolor: "action.hover" },
							"@media (hover: hover)": {
								"&:hover": { bgcolor: "action.hover" },
							},
						}}
					>
						{isUploadingImage ? (
							<CircularProgress size={20} color="primary" aria-label="Uploading photo" />
						) : (
							<ImageOutlinedIcon fontSize="small" />
						)}
					</IconButton>

					<input
						type="file"
						ref={fileInputRef}
						accept={PHOTO_TYPES.join(",")}
						style={{ display: "none" }}
						onChange={handleFileChange}
					/>
				</>
			) : null}

			<Box
				sx={{
					flex: 1,
					minWidth: 0,
					bgcolor: pillBg,
					borderRadius: "22px",
					px: 1.75,
					py: 0.75,
					minHeight: 44,
					display: "flex",
					alignItems: "center",
					boxSizing: "border-box",
					"&:focus-within": {
						boxShadow: `inset 0 0 0 1.5px ${theme.palette.primary.main}`,
					},
				}}
			>
				<InputBase
					fullWidth
					inputRef={ime.inputRef}
					multiline
					maxRows={5}
					placeholder="Message"
					value={value}
					disabled={disabled}
					onChange={handleChange}
					onFocus={onFocus}
					onKeyDown={(e) => {
						if (isComposingKey(e)) return;
						if (e.key === "Enter" && !e.shiftKey) {
							e.preventDefault();
							sendDraft();
						}
					}}
					inputProps={{
						"aria-label": "Type a message",
						enterKeyHint: "send",
						...ime.compositionProps,
					}}
					sx={{
						fontSize: "1rem",
						lineHeight: 1.4,
						color: "text.primary",
						"& .MuiInputBase-input": {
							fontSize: "1rem",
							lineHeight: 1.4,
							p: 0,
						},
					}}
				/>
			</Box>

			{hasText ? (
				<IconButton
					type="submit"
					aria-label="Send message"
					disabled={disabled}
					sx={{
						bgcolor: "primary.main",
						color: "primary.contrastText",
						width: 44,
						height: 44,
						minWidth: 44,
						minHeight: 44,
						flexShrink: 0,
						"&:active": { bgcolor: "primary.dark" },
						"@media (hover: hover)": {
							"&:hover": { bgcolor: "primary.dark" },
						},
					}}
				>
					<SendIcon fontSize="small" />
				</IconButton>
			) : (
				<IconButton
					type="button"
					aria-label="Send a thumbs-up"
					disabled={disabled}
					onClick={() => onQuickLike?.()}
					sx={{
						color: "primary.main",
						width: 44,
						height: 44,
						minWidth: 44,
						minHeight: 44,
						flexShrink: 0,
						"&:active": { bgcolor: "action.hover" },
						"@media (hover: hover)": {
							"&:hover": { bgcolor: "action.hover" },
						},
					}}
				>
					<ThumbUpOutlinedIcon fontSize="small" />
				</IconButton>
			)}
		</Box>
	);
}
