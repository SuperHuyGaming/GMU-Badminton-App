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

const CATEGORY_LABELS = {
	general: "General",
	match_result: "Match Result",
	gear_review: "Gear Review",
	meetup_rally: "Meetup Rally",
	training: "Training",
	find_partner: "Find Players",
	challenge_match: "Match Challenge",
	qa_forum: "Badminton Q&A",
	gear_exchange: "Gear & Equipment",
};

const copyTextToClipboard = async (text) => {
	if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
		await navigator.clipboard.writeText(text);
		return true;
	}
	if (typeof document !== "undefined" && typeof document.execCommand === "function") {
		const textarea = document.createElement("textarea");
		textarea.value = text;
		textarea.setAttribute("readonly", "");
		textarea.style.position = "fixed";
		textarea.style.opacity = "0";
		document.body.appendChild(textarea);
		textarea.select();
		let copied;
		try {
			copied = Boolean(document.execCommand("copy"));
		} catch {
			copied = false;
		} finally {
			document.body.removeChild(textarea);
		}
		return copied;
	}
	return false;
};

const notifyPlain = (message) => {
	if (typeof toast === "function") {
		toast(message);
	} else if (toast && typeof toast.error === "function") {
		toast.error(message);
	}
};

export default function ShareModal({
	open,
	onClose,
	post,
	currentUser,
	onShareSuccess,
}) {
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
	const [prevSession, setPrevSession] = useState({ open, postId: post?._id });
	const [thoughts, setThoughts] = useState("");
	const [isSharing, setIsSharing] = useState(false);

	if (prevSession.open !== open || prevSession.postId !== post?._id) {
		setPrevSession({ open, postId: post?._id });
		if (thoughts !== "") setThoughts("");
	}

	if (!post) return null;

	const isRepostWrapper = Boolean(post.originalPostId);
	const originalUnavailable = isRepostWrapper && !post.originalPost;
	const targetPost = isRepostWrapper && post.originalPost ? post.originalPost : post;
	const targetVisibility = targetPost?.visibility || post?.visibility || "PUBLIC";
	const canRepostToFeed = !originalUnavailable && targetVisibility === "PUBLIC";

	const postImages = targetPost.imageUrls?.length > 0
		? targetPost.imageUrls
		: (targetPost.mediaUrls?.length > 0
			? targetPost.mediaUrls
			: (targetPost.imageUrl ? [targetPost.imageUrl] : []));
	const thumbnail = postImages[0] || null;
	const categoryLabel = targetPost.category
		? (CATEGORY_LABELS[targetPost.category] || targetPost.category)
		: "Discussion";

	// Canonical single-post link (served by the /post/:postId route).
	const shareUrl = typeof window !== "undefined"
		? `${window.location.origin}/post/${post._id}`
		: `/post/${post._id}`;

	const handleShareToFeed = async () => {
		if (!currentUser) {
			toast.error("Please log in to share posts.");
			return;
		}
		if (!canRepostToFeed) {
			toast.error(
				originalUnavailable
					? "Original post is unavailable and cannot be reposted."
					: "Only public posts can be shared to the feed."
			);
			return;
		}
		setIsSharing(true);
		try {
			const trimmedThoughts = thoughts.trim();
			const repostTitle = `Repost by ${currentUser.name || "Member"}`.slice(0, 200);
			const res = await apiFetch("/api/forum", {
				method: "POST",
				body: JSON.stringify({
					title: repostTitle,
					content: trimmedThoughts || `Shared a post by ${targetPost.authorName || "a club member"}`,
					sharedThought: trimmedThoughts,
					originalPostId: targetPost._id,
					isRepost: true,
					visibility: "PUBLIC",
				}),
			});

			await ensureOk(res, "Failed to share post.");
			const data = await res.json().catch(() => ({}));
			if (data?.quarantined || data?.pendingReview) {
				notifyPlain(data.reviewMessage || data.message || "Your repost is being reviewed and will appear once approved.");
			} else {
				toast.success("Post shared to your feed.");
			}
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
			const copied = await copyTextToClipboard(shareUrl);
			if (copied) {
				toast.success("Post link copied to clipboard.");
			} else {
				notifyPlain(shareUrl);
			}
			onClose();
		} catch (err) {
			console.error("Clipboard copy error:", err);
			notifyPlain(shareUrl);
			onClose();
		}
	};

	const handleSendViaDm = async () => {
		try {
			const copied = await copyTextToClipboard(shareUrl);
			if (copied) {
				toast.success("Post link copied. Ready to paste into Direct Message.");
			} else {
				notifyPlain(shareUrl);
			}
			onClose();
		} catch (err) {
			console.error("DM share error:", err);
			notifyPlain(shareUrl);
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
			slotProps={{
				paper: {
					sx: fullScreen ? { borderRadius: "0px" } : undefined,
				},
			}}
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

			<Divider />

			<DialogContent>
				<Stack spacing={2}>
					<Typography variant="body2" color="text.secondary">
						{canRepostToFeed
							? "Repost to the community feed with a note, or copy a link to share elsewhere."
							: (originalUnavailable
								? "The original post is no longer available to repost, but you can still copy a link."
								: "Only public posts can be reposted to the feed. You can still copy a link to share.")}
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
							disabled={!canRepostToFeed}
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
								src={targetPost.authorPic}
								alt={targetPost.authorName || "Author"}
								sx={{ width: 32, height: 32, flexShrink: 0 }}
							>
								{!targetPost.authorPic && (targetPost.authorName?.charAt(0).toUpperCase() || "A")}
							</Avatar>
							<Box sx={{ minWidth: 0 }}>
								<Typography variant="subtitle2" noWrap>
									{targetPost.authorName || "Club Member"}
								</Typography>
								<Typography variant="caption" color="text.secondary">
									{categoryLabel}
								</Typography>
							</Box>
						</Box>

						{targetPost.title && (
							<Typography variant="subtitle1" sx={{ mb: 0.5, overflowWrap: "anywhere" }}>
								{targetPost.title}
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
								{targetPost.content}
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

			<Divider />

			<DialogActions
				sx={{
					pb: fullScreen ? "calc(16px + env(safe-area-inset-bottom))" : undefined,
				}}
			>
				<Button onClick={onClose} color="inherit">
					Cancel
				</Button>
				<Button
					variant="contained"
					color="primary"
					data-testid="share-to-feed-btn"
					disabled={isSharing || !canRepostToFeed}
					onClick={handleShareToFeed}
				>
					{isSharing ? <CircularProgress size={18} color="inherit" /> : "Share to Feed"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
