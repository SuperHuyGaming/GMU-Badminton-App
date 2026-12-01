// client/src/components/ShareModal.jsx
import { useState } from "react";
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Box,
	Typography,
	Button,
	TextField,
	Avatar,
	IconButton,
	Paper,
	Divider,
	CircularProgress,
	Stack,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ContentCopyOutlinedIcon from "@mui/icons-material/ContentCopyOutlined";
import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import { toast } from "react-hot-toast";
import apiFetch from "../utils/api";
import { ensureOk, errorMessage } from "./postRequest";

export default function ShareModal({
	open,
	onClose,
	post,
	currentUser,
	onShareSuccess,
}) {
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
	const [thoughts, setThoughts] = useState("");
	const [isSharing, setIsSharing] = useState(false);

	if (!post) return null;

	const postImages = post.imageUrls?.length > 0
		? post.imageUrls
		: (post.mediaUrls?.length > 0
			? post.mediaUrls
			: (post.imageUrl ? [post.imageUrl] : []));
	const thumbnail = postImages[0] || null;

	// Canonical single-post link (served by the /post/:postId route).
	const shareUrl = typeof window !== "undefined"
		? `${window.location.origin}/post/${post._id}`
		: `/post/${post._id}`;

	const handleShareToFeed = async () => {
		if (!currentUser) {
			toast.error("Please log in to share posts.");
			return;
		}
		setIsSharing(true);
		try {
			const res = await apiFetch("/api/forum", {
				method: "POST",
				body: JSON.stringify({
					title: post.title ? `Repost: ${post.title}` : `Repost by ${currentUser.name || "Member"}`,
					content: thoughts.trim() || `Shared a post by ${post.authorName || "a club member"}`,
					originalPostId: post._id,
					isRepost: true,
					visibility: "PUBLIC",
				}),
			});

			await ensureOk(res, "Failed to share post.");
			const data = await res.json().catch(() => ({}));
			toast.success("Post shared to your feed.");
			setThoughts("");
			if (onShareSuccess) onShareSuccess(data);
			onClose();
		} catch (err) {
			toast.error(errorMessage(err, "Failed to share post."));
		} finally {
			setIsSharing(false);
		}
	};

	const handleCopyLink = async () => {
		try {
			if (navigator.clipboard) {
				await navigator.clipboard.writeText(shareUrl);
			}
			toast.success("Post link copied to clipboard.");
			onClose();
		} catch (err) {
			console.error("Clipboard copy error:", err);
			toast(shareUrl);
			onClose();
		}
	};

	const handleSendViaDm = async () => {
		try {
			if (navigator.clipboard) {
				await navigator.clipboard.writeText(shareUrl);
			}
			toast.success("Post link copied. Ready to paste into Direct Message.");
			onClose();
		} catch (err) {
			console.error("DM share error:", err);
			toast(shareUrl);
			onClose();
		}
	};

	return (
		<Dialog
			open={open}
			onClose={onClose}
			maxWidth="sm"
			fullWidth
			fullScreen={fullScreen}
			aria-labelledby="share-modal-title"
			data-testid="share-modal"
		>
			<DialogTitle
				id="share-modal-title"
				sx={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 1,
				}}
			>
				<span>Share Post</span>
				<IconButton
					aria-label="Close share dialog"
					data-testid="share-modal-close-btn"
					onClick={onClose}
					edge="end"
					sx={{ color: "text.secondary" }}
				>
					<CloseIcon fontSize="small" />
				</IconButton>
			</DialogTitle>

			<DialogContent>
				<Stack spacing={2}>
					<Typography variant="body2" color="text.secondary">
						Repost to the community feed with a note, or copy a link to share elsewhere.
					</Typography>

					{/* User thoughts input */}
					<Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
						<Avatar
							src={currentUser?.profilePic}
							alt={currentUser?.name || "User Avatar"}
							sx={{ width: 40, height: 40, flexShrink: 0 }}
						>
							{!currentUser?.profilePic && (currentUser?.name?.charAt(0).toUpperCase() || "U")}
						</Avatar>
						<TextField
							fullWidth
							size="small"
							multiline
							rows={2}
							label="Add a comment"
							placeholder="Say something about this post..."
							value={thoughts}
							onChange={(e) => setThoughts(e.target.value)}
							variant="outlined"
							aria-label="Write your thoughts on this post"
							slotProps={{
								htmlInput: {
									"data-testid": "share-thoughts-input",
									"aria-label": "Write your thoughts on this post",
								},
							}}
						/>
					</Box>

					{/* Quote preview card */}
					<Paper
						variant="outlined"
						data-testid="quote-preview-card"
						sx={{
							p: 2,
							bgcolor: "action.hover",
							overflow: "hidden",
						}}
					>
						<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 1 }}>
							<Avatar
								src={post.authorPic}
								alt={post.authorName || "Author"}
								sx={{ width: 32, height: 32, flexShrink: 0 }}
							>
								{!post.authorPic && (post.authorName?.charAt(0).toUpperCase() || "A")}
							</Avatar>
							<Box sx={{ minWidth: 0 }}>
								<Typography variant="subtitle2" noWrap>
									{post.authorName || "Club Member"}
								</Typography>
								<Typography variant="caption" color="text.secondary">
									{post.category ? post.category : "Discussion"}
								</Typography>
							</Box>
						</Box>

						{post.title && (
							<Typography variant="subtitle1" sx={{ mb: 0.5, overflowWrap: "anywhere" }}>
								{post.title}
							</Typography>
						)}

						<Box sx={{ display: "flex", gap: 2, alignItems: "flex-start" }}>
							<Typography
								variant="body2"
								color="text.secondary"
								sx={{
									flex: 1,
									minWidth: 0,
									overflowWrap: "anywhere",
									display: "-webkit-box",
									WebkitLineClamp: 3,
									WebkitBoxOrient: "vertical",
									overflow: "hidden",
									whiteSpace: "pre-wrap",
								}}
							>
								{post.content}
							</Typography>

							{thumbnail && (
								<Box
									component="img"
									src={thumbnail}
									alt="Post attachment preview"
									sx={{
										width: 72,
										height: 72,
										borderRadius: 1,
										objectFit: "cover",
										flexShrink: 0,
									}}
								/>
							)}
						</Box>
					</Paper>

					<Divider />

					{/* 1-click sharing actions */}
					<Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
						<Button
							variant="outlined"
							color="inherit"
							data-testid="copy-link-btn"
							onClick={handleCopyLink}
							startIcon={<ContentCopyOutlinedIcon fontSize="small" />}
							sx={{ flex: "1 1 180px", minHeight: 40 }}
						>
							Copy Direct Link
						</Button>
						<Button
							variant="outlined"
							color="inherit"
							data-testid="send-dm-btn"
							onClick={handleSendViaDm}
							startIcon={<ChatBubbleOutlineOutlinedIcon fontSize="small" />}
							sx={{ flex: "1 1 180px", minHeight: 40 }}
						>
							Send via Direct Message
						</Button>
					</Box>
				</Stack>
			</DialogContent>

			<DialogActions>
				<Button onClick={onClose} color="inherit">
					Cancel
				</Button>
				<Button
					variant="contained"
					color="primary"
					data-testid="share-to-feed-btn"
					disabled={isSharing}
					onClick={handleShareToFeed}
				>
					{isSharing ? <CircularProgress size={18} color="inherit" /> : "Share to Feed"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
