// client/src/components/comments/CommentBubble.jsx
import { useState } from "react";
import PropTypes from "prop-types";
import {
	Box,
	Typography,
	Button,
	OutlinedInput,
	Avatar,
	IconButton,
	Menu,
	MenuItem,
	ListItemIcon,
	Chip,
	Tooltip,
} from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import ThumbUpAltIcon from "@mui/icons-material/ThumbUpAlt";
import { useNavigate } from "react-router-dom";
import apiFetch from "../../utils/api";
import { toast } from "react-hot-toast";
import { ensureOk, errorMessage } from "../postRequest";
import MemberHoverCard from "../MemberHoverCard";
import { FacebookReactionIcon } from "../FacebookReactionTokens";
import { normalizeReactionEmoji } from "../../constants/reactions";

const actionButtonSx = {
	minWidth: 0,
	minHeight: 28,
	px: 0.75,
	py: 0.25,
	fontSize: "0.75rem",
	fontWeight: 600,
	lineHeight: 1.4,
};

export default function CommentBubble({
	comment,
	localPostId,
	postAuthorId,
	currentUser,
	openLikes,
	handleToggleLike,
	apiCall,
	formatTime,
	renderContentWithTags,
	clickableStyle,
	promptDelete,
	onReply,
}) {
	const navigate = useNavigate();
	const [menuAnchor, setMenuAnchor] = useState(null);
	const [isEditing, setIsEditing] = useState(false);
	const [editContent, setEditContent] = useState(comment.content);

	const closeMenu = () => setMenuAnchor(null);
	const currentUserId = String(currentUser?.id || currentUser?._id || "");
	const isOwnComment = Boolean(currentUserId && comment.authorId && String(comment.authorId) === currentUserId);
	const commentReactions = Array.isArray(comment.reactions) ? comment.reactions : [];
	const commentLikedBy = Array.isArray(comment.likedBy) ? comment.likedBy : [];
	const combinedReactorIds = new Set([
		...commentLikedBy.map((id) => String(id)),
		...commentReactions.map((r) => (r && r.userId ? String(r.userId) : "")).filter(Boolean),
	]);
	const totalCommentReactions = combinedReactorIds.size;
	const distinctCommentEmojis = [];
	if (commentReactions.length > 0) {
		const seen = new Set();
		commentReactions.forEach((r) => {
			const e = normalizeReactionEmoji(r?.emoji);
			if (e && !seen.has(e)) {
				seen.add(e);
				distinctCommentEmojis.push(e);
			}
		});
	}
	const isLiked = Boolean(currentUserId && combinedReactorIds.has(currentUserId));

	const handleSaveEdit = async () => {
		if (!editContent.trim()) return;
		if (typeof apiCall === "function") {
			const res = await apiCall(
				`/api/forum/${localPostId}/comments/${comment._id}`,
				"PUT",
				{
					userId: currentUserId,
					content: editContent,
				},
				false,
				"Couldn't save your edit. Please try again.",
			);
			if (res) {
				setIsEditing(false);
			}
			return;
		}
		try {
			const res = await apiFetch(
				`/api/forum/${localPostId}/comments/${comment._id}`,
				{
					method: "PUT",
					body: JSON.stringify({
						userId: currentUserId,
						content: editContent,
					}),
				},
			);

			await ensureOk(res, "Couldn't save your edit. Please try again.");
			const data = await res.json();
			if (!data.title && !data._id) {
				toast("Your edit has been sent for review.");
			}
			setIsEditing(false);
		} catch (err) {
			toast.error(errorMessage(err, "Couldn't save your edit. Please try again."));
		}
	};

	return (
		<Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
			<MemberHoverCard
				userId={comment.authorId || ""}
				user={{
					_id: comment.authorId,
					name: comment.authorName,
					profilePic: comment.authorPic,
				}}
			>
				<Avatar
					src={comment.authorPic}
					alt={comment.authorName || "Comment author"}
					role="link"
					tabIndex={0}
					aria-label={`View ${comment.authorName || "author"}'s profile`}
					onClick={() => navigate(`/profile/${comment.authorId}`)}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === " ") {
							e.preventDefault();
							navigate(`/profile/${comment.authorId}`);
						}
					}}
					sx={{
						width: 32,
						height: 32,
						fontSize: "0.875rem",
						flexShrink: 0,
						...clickableStyle,
					}}
				>
					{!comment.authorPic && comment.authorName?.charAt(0)}
				</Avatar>
			</MemberHoverCard>

			<Box sx={{ flexGrow: 1, minWidth: 0 }}>
				<Box
					sx={{
						position: "relative",
						bgcolor: "action.hover",
						py: 1,
						px: 1.5,
						borderRadius: 1.5,
						display: "inline-block",
						maxWidth: "100%",
					}}
				>
					<Box
						sx={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: 1,
						}}
					>
						<Typography
							role="link"
							tabIndex={0}
							onClick={() => navigate(`/profile/${comment.authorId}`)}
							onKeyDown={(e) => {
								if (e.key === "Enter" || e.key === " ") {
									e.preventDefault();
									navigate(`/profile/${comment.authorId}`);
								}
							}}
							variant="subtitle2"
							sx={{ color: "text.primary", ...clickableStyle }}
						>
							{comment.authorName}
							{String(comment.authorId) === String(postAuthorId) && (
								<Chip
									label="OP"
									size="small"
									sx={{
										height: 18,
										fontSize: "0.6875rem",
										fontWeight: 700,
										bgcolor: "primary.main",
										color: "primary.contrastText",
										borderRadius: 0.75,
										ml: 0.75,
									}}
								/>
							)}
							{(comment.authorRole === "admin" || comment.authorBadges?.includes("club_executive")) && (
								<Chip
									label="Club Exec"
									size="small"
									sx={{
										height: 18,
										fontSize: "0.6875rem",
										fontWeight: 600,
										bgcolor: "secondary.main",
										color: "secondary.contrastText",
										borderRadius: 0.75,
										ml: 0.5,
									}}
								/>
							)}
							{comment.authorBadges?.includes("tournament_director") && (
								<Chip
									label="TD"
									size="small"
									sx={{
										height: 18,
										fontSize: "0.6875rem",
										fontWeight: 600,
										bgcolor: "info.main",
										color: "info.contrastText",
										borderRadius: 0.75,
										ml: 0.5,
									}}
								/>
							)}
							{comment.isEdited && (
								<Tooltip
									title={`Edited on ${formatTime ? formatTime(comment.editedAt || comment.updatedAt || comment.timestamp) : "recently"}`}
									placement="top"
								>
									<Typography
										component="span"
										variant="caption"
										data-testid="comment-edited-badge"
										sx={{
											fontWeight: 400,
											fontStyle: "italic",
											color: "text.secondary",
											ml: 0.75,
											cursor: "pointer",
										}}
									>
										(Edited)
									</Typography>
								</Tooltip>
							)}
						</Typography>

						{Boolean(currentUser) && (
							<IconButton
								aria-label="Comment options"
								size="small"
								onClick={(e) => setMenuAnchor(e.currentTarget)}
								sx={{ p: 0.5, color: "text.secondary" }}
							>
								<MoreVertIcon fontSize="small" />
							</IconButton>
						)}
					</Box>

					{isEditing ? (
						<Box sx={{ mt: 1, minWidth: 200 }}>
							<OutlinedInput
								fullWidth
								size="small"
								multiline
								inputProps={{ "aria-label": "Edit comment" }}
								value={editContent}
								onChange={(e) => setEditContent(e.target.value)}
								sx={{
									mb: 1,
									bgcolor: "background.paper",
									borderRadius: 1,
								}}
							/>
							<Box sx={{ display: "flex", gap: 1 }}>
								<Button size="small" variant="contained" onClick={handleSaveEdit}>
									Save
								</Button>
								<Button
									size="small"
									variant="outlined"
									onClick={() => {
										setEditContent(comment.content || "");
										setIsEditing(false);
									}}
								>
									Cancel
								</Button>
							</Box>
						</Box>
					) : (
						renderContentWithTags(comment.content)
					)}

					{totalCommentReactions > 0 && (
						<Box
							role="button"
							tabIndex={0}
							aria-label="View users who liked this comment"
							onClick={(e) =>
								openLikes(e, "Comment Likes", comment.likedByDetails, commentReactions, "all", {
									type: "comment",
									commentId: comment._id,
								})
							}
							onKeyDown={(e) => {
								if (e.key === "Enter" || e.key === " ") {
									e.preventDefault();
									openLikes(e, "Comment Likes", comment.likedByDetails, commentReactions, "all", {
										type: "comment",
										commentId: comment._id,
									});
								}
							}}
							sx={{
								position: "absolute",
								bottom: -10,
								right: -6,
								bgcolor: "background.paper",
								border: 1,
								borderColor: "divider",
								borderRadius: 3,
								px: 0.75,
								py: 0.25,
								display: "flex",
								alignItems: "center",
								gap: 0.5,
								boxShadow: 1,
								cursor: "pointer",
							}}
						>
							{distinctCommentEmojis.length > 0 ? (
								<Box sx={{ display: "inline-flex", alignItems: "center" }}>
									{distinctCommentEmojis.slice(0, 3).map((emoji, idx) => (
										<Box
											key={`${emoji}-${idx}`}
											component="span"
											sx={{ display: "inline-flex", ml: idx > 0 ? "-4px" : 0 }}
										>
											<FacebookReactionIcon emoji={emoji} size={16} />
										</Box>
									))}
								</Box>
							) : (
								<Box
									aria-hidden="true"
									sx={{
										width: 16,
										height: 16,
										borderRadius: "50%",
										bgcolor: "primary.main",
										color: "primary.contrastText",
										display: "grid",
										placeItems: "center",
									}}
								>
									<ThumbUpAltIcon sx={{ fontSize: 10 }} />
								</Box>
							)}
							<Typography
								variant="caption"
								sx={{
									color: "text.primary",
									fontWeight: 600,
									lineHeight: 1,
								}}
							>
								{totalCommentReactions}
							</Typography>
						</Box>
					)}
				</Box>

				<Menu
					anchorEl={menuAnchor}
					open={Boolean(menuAnchor)}
					onClose={closeMenu}
				>
					{isOwnComment && (
						<MenuItem
							onClick={() => {
								setEditContent(comment.content || "");
								setIsEditing(true);
								closeMenu();
							}}
						>
							<ListItemIcon>
								<EditOutlinedIcon fontSize="small" />
							</ListItemIcon>
							Edit
						</MenuItem>
					)}
					{(isOwnComment || currentUser?.role === "admin") && (
						<MenuItem
							onClick={() => {
								promptDelete();
								closeMenu();
							}}
							sx={{ color: "error.main" }}
						>
							<ListItemIcon sx={{ color: "inherit" }}>
								<DeleteOutlineOutlinedIcon fontSize="small" />
							</ListItemIcon>
							Delete
						</MenuItem>
					)}
					{currentUser && !isOwnComment && (
						<MenuItem
							onClick={async () => {
								closeMenu();
								try {
									const res = await apiFetch(
										`/api/forum/${localPostId}/comments/${comment._id}/report`,
										{
											method: "POST",
											body: JSON.stringify({ reason: "Inappropriate or Offensive" }),
										},
									);
									await ensureOk(res, "Failed to report comment.");
									toast.success("Comment reported. Thank you for keeping our community safe.");
								} catch (err) {
									toast.error(errorMessage(err, "Failed to report comment."));
								}
							}}
							sx={{ color: "error.main" }}
						>
							<ListItemIcon sx={{ color: "inherit" }}>
								<FlagOutlinedIcon fontSize="small" />
							</ListItemIcon>
							Report comment
						</MenuItem>
					)}
				</Menu>

				<Box sx={{ display: "flex", alignItems: "center", gap: 0.75, ml: 0.5, mt: 0.5, flexWrap: "wrap" }}>
					<Button
						size="small"
						variant="text"
						aria-pressed={isLiked}
						onClick={() =>
							handleToggleLike(
								`/api/forum/${localPostId}/comments/${comment._id}/like`,
								comment._id,
							)
						}
						sx={{
							...actionButtonSx,
							color: isLiked ? "primary.main" : "text.secondary",
						}}
					>
						Like
					</Button>
					<Button
						size="small"
						variant="text"
						aria-label={`Reply to ${comment.authorName || "comment"}`}
						onClick={onReply}
						sx={{
							...actionButtonSx,
							color: "text.secondary",
						}}
					>
						Reply
					</Button>
					<Typography variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>
						{formatTime(comment.timestamp)}
					</Typography>
				</Box>
			</Box>
		</Box>
	);
}

CommentBubble.propTypes = {
	comment: PropTypes.object.isRequired,
	localPostId: PropTypes.string,
	postAuthorId: PropTypes.string,
	currentUser: PropTypes.object,
	openLikes: PropTypes.func,
	handleToggleLike: PropTypes.func,
	apiCall: PropTypes.func,
	formatTime: PropTypes.func,
	renderContentWithTags: PropTypes.func,
	clickableStyle: PropTypes.object,
	promptDelete: PropTypes.func,
	onReply: PropTypes.func,
};
