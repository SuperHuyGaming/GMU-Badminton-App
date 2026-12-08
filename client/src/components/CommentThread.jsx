// client/src/components/CommentThread.jsx
import { useState, useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Box, Button, OutlinedInput, IconButton, Paper, List, ListItemButton, Avatar, Typography } from "@mui/material";
import SendIcon from "@mui/icons-material/Send";
import SubdirectoryArrowRightIcon from "@mui/icons-material/SubdirectoryArrowRight";
import { toast } from "react-hot-toast";
import { useMentionAutocomplete } from "../hooks/useMentionAutocomplete";
import { isComposingKey, useImeComposition } from "../utils/ime";

// Sub-components
import CommentBubble from "./comments/CommentBubble";
import ReplyBubble from "./comments/ReplyBubble";
import ConfirmDeleteDialog from "./ConfirmDeleteDialog";

export default function CommentThread({
	comment,
	localPost,
	currentUser,
	highlightId,
	openLikes,
	handleToggleLike,
	apiCall,
	formatTime,
	renderContentWithTags,
	clickableStyle,
}) {
	const [isReplying, setIsReplying] = useState(false);
	const [nestedReplyText, setNestedReplyText] = useState("");
	const [isExpanded, setIsExpanded] = useState(false);
	const replyInputRef = useRef(null);
	const replyIme = useImeComposition(replyInputRef);
	const submittingReplyRef = useRef(false);

	// Auto-focus reply input on open
	useEffect(() => {
		if (isReplying && replyInputRef.current) {
			replyInputRef.current.focus();
		}
	}, [isReplying]);

	// Single dialog state handles both comments and replies
	const [deleteTarget, setDeleteTarget] = useState(null);

	useEffect(() => {
		if (highlightId && comment.replies?.some((r) => r._id === highlightId)) {
			// eslint-disable-next-line react-hooks/set-state-in-effect
			setIsExpanded(true);
		}
	}, [highlightId, comment.replies]);

	const [isSubmittingReply, setIsSubmittingReply] = useState(false);
	const currentUserId = currentUser?.id || currentUser?._id;
	const replyMentions = useMentionAutocomplete({
		text: nestedReplyText,
		setText: setNestedReplyText,
		inputRef: replyInputRef,
	});

	const openReplyBox = (prefillName) => {
		if (!currentUser) {
			toast.error("Log in to reply to comments.");
			return;
		}
		setIsReplying(true);
		setNestedReplyText(prefillName ? `@${prefillName} ` : "");
	};

	const handleSubmitNestedReply = async () => {
		if (!currentUser) {
			toast.error("Log in to reply to comments.");
			return;
		}
		if (submittingReplyRef.current) return;
		const content = replyIme.commitText(nestedReplyText).trim();
		if (!content) return;
		submittingReplyRef.current = true;
		setIsSubmittingReply(true);
		try {
			const res = await apiCall(
				`/api/forum/${localPost._id}/comments/${comment._id}/replies`,
				"POST",
				{
					authorId: currentUserId,
					authorName: currentUser.name,
					content,
				},
				false,
				"Couldn't post your reply. Please try again.",
			);
			if (!res) return;
			setNestedReplyText("");
			setIsReplying(false);
			setIsExpanded(true);
		} finally {
			submittingReplyRef.current = false;
			setIsSubmittingReply(false);
		}
	};

	const confirmDelete = async () => {
		if (!deleteTarget) return;
		let endpoint = `/api/forum/${localPost._id}/comments/${comment._id}`;
		if (deleteTarget.isReply) {
			endpoint += `/replies/${deleteTarget.replyId}`;
		}
		await apiCall(
			endpoint,
			"DELETE",
			{ userId: currentUserId },
			false,
			deleteTarget.isReply ? "Couldn't delete the reply." : "Couldn't delete the comment.",
		);
		setDeleteTarget(null);
	};

	return (
		<Box
			id={`comment-${comment._id}`}
			className={highlightId === comment._id ? "highlight-active" : ""}
			sx={{ display: "flex", flexDirection: "column", py: 0.5 }}
		>
			{/* MAIN COMMENT */}
			<CommentBubble
				comment={comment}
				localPostId={localPost._id}
				postAuthorId={localPost.authorId}
				currentUser={currentUser}
				highlightId={highlightId}
				openLikes={openLikes}
				handleToggleLike={handleToggleLike}
				apiCall={apiCall}
				formatTime={formatTime}
				renderContentWithTags={renderContentWithTags}
				clickableStyle={clickableStyle}
				promptDelete={() => setDeleteTarget({ isReply: false, replyId: null })}
				onReply={() => openReplyBox(comment.authorName)}
			/>

			{/* REPLIES TOGGLE */}
			{comment.replies?.length > 0 && (
				<Box sx={{ ml: 5, mt: 0.25 }}>
					<Button
						size="small"
						variant="text"
						data-testid="toggle-subthread-btn"
						aria-expanded={isExpanded}
						startIcon={<SubdirectoryArrowRightIcon sx={{ fontSize: 16 }} />}
						onClick={() => setIsExpanded(!isExpanded)}
						sx={{
							minWidth: 0,
							minHeight: 28,
							px: 0.75,
							py: 0.25,
							fontSize: "0.75rem",
							fontWeight: 600,
							color: "text.secondary",
						}}
					>
						{isExpanded
							? "Hide replies"
							: `View ${comment.replies.length} replies`}
					</Button>
				</Box>
			)}

			{/* NESTED REPLIES LOOP WITH VERTICAL THREADLINE */}
			{isExpanded && (
				<Box
					data-testid="subthread-container"
					sx={{
						borderLeft: 1,
						borderColor: "divider",
						ml: 5,
						pl: 1.5,
						mt: 0.5,
						display: "flex",
						flexDirection: "column",
						gap: 1,
					}}
				>
					{comment.replies?.map((reply) => (
						<ReplyBubble
							key={reply._id}
							reply={reply}
							commentId={comment._id}
							localPostId={localPost._id}
							postAuthorId={localPost.authorId}
							currentUser={currentUser}
							highlightId={highlightId}
							openLikes={openLikes}
							handleToggleLike={handleToggleLike}
							apiCall={apiCall}
							formatTime={formatTime}
							renderContentWithTags={renderContentWithTags}
							clickableStyle={clickableStyle}
							promptDelete={() =>
								setDeleteTarget({
									isReply: true,
									replyId: reply._id,
								})
							}
							onReply={() => openReplyBox(reply.authorName)}
						/>
					))}
				</Box>
			)}

			{/* NESTED REPLY INPUT */}
			{isReplying && (
				<Box
					sx={{
						position: "relative",
						display: "flex",
						gap: 1,
						mt: 1,
						alignItems: "flex-end",
						ml: 5,
					}}
				>
					{replyMentions.isOpen && replyMentions.suggestions.length > 0 && (
						<Paper
							data-testid="reply-mention-autocomplete-menu"
							sx={{
								position: "absolute",
								bottom: "100%",
								left: 0,
								right: 48,
								mb: 0.75,
								maxHeight: 160,
								overflowY: "auto",
								borderRadius: 1.5,
								zIndex: 10,
								border: 1,
								borderColor: "divider",
								boxShadow: 4,
								bgcolor: "background.paper",
							}}
						>
							<List disablePadding>
								{replyMentions.suggestions.map((user, idx) => (
									<ListItemButton
										key={user.id || user._id || user.name}
										selected={idx === replyMentions.selectedIndex}
										onClick={() => replyMentions.selectSuggestion(user)}
										sx={{ py: 0.75, px: 1.5, display: "flex", alignItems: "center", gap: 1 }}
									>
										<Avatar src={user.profilePic} sx={{ width: 22, height: 22, fontSize: "0.7rem" }}>
											{user.name?.charAt(0)}
										</Avatar>
										<Typography variant="subtitle2">@{user.name}</Typography>
									</ListItemButton>
								))}
							</List>
						</Paper>
					)}
					<OutlinedInput
						fullWidth
						inputRef={replyInputRef}
						size="small"
						multiline
						maxRows={4}
						inputProps={{ "aria-label": `Reply to ${comment.authorName}`, ...replyIme.compositionProps }}
						placeholder={`Reply to ${comment.authorName}...`}
						value={nestedReplyText}
						onChange={(e) => setNestedReplyText(e.target.value)}
						onKeyDown={(e) => {
							if (isComposingKey(e)) return;
							if (replyMentions.isOpen && replyMentions.suggestions.length > 0) {
								replyMentions.handleKeyDown(e);
								if (e.defaultPrevented) return;
							}
							if (e.key === "Enter" && !e.shiftKey) {
								e.preventDefault();
								handleSubmitNestedReply();
							}
						}}
						sx={{
							minWidth: 0,
							borderRadius: 3,
							bgcolor: "action.hover",
							"& textarea": { resize: "none" },
						}}
					/>
					<IconButton
						color="primary"
						aria-label="Reply"
						onClick={handleSubmitNestedReply}
						disabled={!nestedReplyText.trim() || isSubmittingReply}
						sx={{ width: 40, height: 40, flexShrink: 0 }}
					>
						<SendIcon fontSize="small" />
					</IconButton>
				</Box>
			)}

			{/* SHARED DELETE DIALOG */}
			<ConfirmDeleteDialog
				open={Boolean(deleteTarget)}
				onClose={() => setDeleteTarget(null)}
				onConfirm={confirmDelete}
				itemName={deleteTarget?.isReply ? "reply" : "comment"}
			/>
		</Box>
	);
}

CommentThread.propTypes = {
	comment: PropTypes.object.isRequired,
	localPost: PropTypes.object.isRequired,
	currentUser: PropTypes.object,
	highlightId: PropTypes.string,
	openLikes: PropTypes.func,
	handleToggleLike: PropTypes.func,
	apiCall: PropTypes.func,
	formatTime: PropTypes.func,
	renderContentWithTags: PropTypes.func,
	clickableStyle: PropTypes.object,
};
