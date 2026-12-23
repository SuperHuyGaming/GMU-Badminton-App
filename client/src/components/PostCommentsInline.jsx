// client/src/components/PostCommentsInline.jsx
import { useState, useEffect, useRef, useMemo } from "react";
import PropTypes from "prop-types";
import {
	Box,
	Typography,
	Button,
	OutlinedInput,
	IconButton,
	Avatar,
	Select,
	MenuItem,
	Paper,
	List,
	ListItemButton,
	Chip,
	CircularProgress,
} from "@mui/material";
import SendIcon from "@mui/icons-material/Send";
import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import { useNavigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import CommentThread from "./CommentThread";
import { ensureOk, errorMessage } from "./postRequest";
import { mergePostData, countCommentsTotal, isSamePost } from "./postLiveSync";

import socket from "../utils/socket";
import apiFetch from "../utils/api";
import { isComposingKey, useImeComposition } from "../utils/ime";

export default function PostCommentsInline({
	localPost,
	setLocalPost,
	currentUser,
	highlightId,
	openLikes,
	isLoading = false,
	error = null,
	onRetry,
}) {
	const navigate = useNavigate();

	const [newReplyText, setNewReplyText] = useState("");
	const [loadingItems, setLoadingItems] = useState({});
	const [typingUsers, setTypingUsers] = useState(new Set());
	const [sortBy, setSortBy] = useState("top");
	const [mentionQuery, setMentionQuery] = useState(null);
	const [remoteMentionUsers, setRemoteMentionUsers] = useState([]);
	const [knownMentionUsers, setKnownMentionUsers] = useState([]);
	const [activeMentionIndex, setActiveMentionIndex] = useState(0);
	const typingTimeoutRef = useRef(null);
	const typingExpiryTimersRef = useRef(new Map());
	const scrolledHighlightRef = useRef(null);
	const mentionRequestIdRef = useRef(0);

	const currentUserId = String(currentUser?.id || currentUser?._id || "");
	const postIdTarget = useMemo(
		() => ({ _id: localPost._id, referenceId: localPost.referenceId, postId: localPost.postId }),
		[localPost._id, localPost.referenceId, localPost.postId],
	);

	const clickableStyle = {
		cursor: "pointer",
		"&:hover": { textDecoration: "underline" },
	};

	useEffect(() => {
		const expiryTimers = typingExpiryTimersRef.current;
		const onTyping = (data) => {
			if (!data || !isSamePost({ postId: data.postId }, postIdTarget)) return;
			const isSelf =
				(data.userId && currentUserId && String(data.userId) === currentUserId) ||
				(data.userName && currentUser?.name && data.userName === currentUser.name);
			if (isSelf || !data.userName) return;

			setTypingUsers((prev) => {
				const next = new Set(prev);
				next.add(data.userName);
				return next;
			});

			const existingTimer = expiryTimers.get(data.userName);
			if (existingTimer) clearTimeout(existingTimer);
			const timerId = setTimeout(() => {
				expiryTimers.delete(data.userName);
				setTypingUsers((prev) => {
					if (!prev.has(data.userName)) return prev;
					const next = new Set(prev);
					next.delete(data.userName);
					return next;
				});
			}, 4000);
			expiryTimers.set(data.userName, timerId);
		};
		const onStopTyping = (data) => {
			if (!data || !isSamePost({ postId: data.postId }, postIdTarget)) return;
			const existingTimer = expiryTimers.get(data.userName);
			if (existingTimer) {
				clearTimeout(existingTimer);
				expiryTimers.delete(data.userName);
			}
			setTypingUsers((prev) => {
				if (!prev.has(data.userName)) return prev;
				const next = new Set(prev);
				next.delete(data.userName);
				return next;
			});
		};

		socket.on("commentTyping", onTyping);
		socket.on("commentStopTyping", onStopTyping);
		return () => {
			socket.off("commentTyping", onTyping);
			socket.off("commentStopTyping", onStopTyping);
			clearTimeout(typingTimeoutRef.current);
			expiryTimers.forEach((t) => clearTimeout(t));
			expiryTimers.clear();
		};
	}, [postIdTarget, currentUser?.name, currentUserId]);

	// Fetch remote club members when @mention autocomplete is active
	useEffect(() => {
		if (!mentionQuery) {
			return;
		}
		const reqId = ++mentionRequestIdRef.current;
		const timer = setTimeout(async () => {
			try {
				const res = await apiFetch(`/api/forum/members?q=${encodeURIComponent(mentionQuery.query)}&limit=8`);
				if (reqId !== mentionRequestIdRef.current || !res || !res.ok) return;
				const data = await res.json();
				if (reqId !== mentionRequestIdRef.current) return;
				const users = Array.isArray(data?.users) ? data.users : (Array.isArray(data) ? data : []);
				setRemoteMentionUsers(users);
				if (users.length > 0) {
					setKnownMentionUsers((prev) => {
						const byId = new Map(prev.map((u) => [String(u.id || u._id || u.name), u]));
						users.forEach((u) => {
							if (u && u.name) byId.set(String(u.id || u._id || u.name), u);
						});
						return Array.from(byId.values());
					});
				}
			} catch {
				// Ignore autocomplete network failures; local thread participants remain available
			}
		}, 120);
		return () => clearTimeout(timer);
	}, [mentionQuery]);

	// Autocomplete suggestion calculation (instant thread participants + remote club members)
	const mentionSuggestions = useMemo(() => {
		if (!mentionQuery) {
			return [];
		}

		const q = mentionQuery.query.toLowerCase();
		const candidates = [];
		const seenNames = new Set();

		const addCandidate = (id, name, profilePic, role) => {
			if (!name || typeof name !== "string") return;
			const key = name.trim().toLowerCase();
			if (!key || seenNames.has(key)) return;
			seenNames.add(key);
			candidates.push({ id, name, profilePic: profilePic || "", role: role || "Member" });
		};

		addCandidate(localPost.authorId, localPost.authorName, localPost.authorPic, localPost.authorRole || "Author");

		localPost.comments?.forEach((c) => {
			addCandidate(c.authorId, c.authorName, c.authorPic, c.authorRole || "Member");
			c.replies?.forEach((r) => {
				addCandidate(r.authorId, r.authorName, r.authorPic, r.authorRole || "Member");
			});
		});

		remoteMentionUsers.forEach((u) => {
			addCandidate(u.id || u._id, u.name, u.profilePic, u.role || "Member");
		});

		return candidates
			.filter((c) => c.name.toLowerCase().includes(q))
			.slice(0, 6);
	}, [mentionQuery, localPost, remoteMentionUsers]);

	const safeActiveMentionIndex = mentionSuggestions.length > 0
		? Math.min(activeMentionIndex, mentionSuggestions.length - 1)
		: 0;

	// Sorted comments
	const sortedComments = useMemo(() => {
		const list = [...(localPost.comments || [])].filter(
			(c) => c && (c._id || c.text || c.content),
		);
		if (sortBy === "top") {
			const engagementScore = (c) => {
				const ids = new Set([
					...(Array.isArray(c.likedBy) ? c.likedBy.map((id) => String(id)) : []),
					...(Array.isArray(c.reactions) ? c.reactions.map((r) => (r && r.userId ? String(r.userId) : "")).filter(Boolean) : []),
				]);
				return ids.size + (c.replies?.length || 0);
			};
			list.sort((a, b) => engagementScore(b) - engagementScore(a));
		} else if (sortBy === "newest") {
			list.sort((a, b) => new Date(b.timestamp || b.createdAt || 0) - new Date(a.timestamp || a.createdAt || 0));
		} else if (sortBy === "oldest") {
			list.sort((a, b) => new Date(a.timestamp || a.createdAt || 0) - new Date(b.timestamp || b.createdAt || 0));
		}
		return list;
	}, [localPost.comments, sortBy]);

	const totalCommentCount = useMemo(() => countCommentsTotal(sortedComments), [sortedComments]);

	useEffect(() => {
		if (!highlightId || scrolledHighlightRef.current === highlightId) return;
		const timer = setTimeout(() => {
			const targetElement = document.getElementById(`comment-${highlightId}`);
			if (targetElement) {
				scrolledHighlightRef.current = highlightId;
				targetElement.scrollIntoView({
					behavior: "smooth",
					block: "center",
				});
			}
		}, 300);
		return () => clearTimeout(timer);
	}, [highlightId, sortedComments]);

	// Shared utility to handle @mentions and breaking long strings
	const renderContentWithTags = (content) => {
		if (!content) return null;
		const userMapLower = new Map();
		const registerUser = (name, id) => {
			if (!name || typeof name !== "string" || !name.trim() || !id) return;
			const key = name.trim().toLowerCase();
			if (!userMapLower.has(key)) {
				userMapLower.set(key, { id, name: name.trim() });
			}
		};

		registerUser(localPost.authorName, localPost.authorId);
		localPost.comments?.forEach((c) => {
			registerUser(c.authorName || c.userName, c.authorId || c.userId);
			c.replies?.forEach((r) => {
				registerUser(r.authorName || r.userName, r.authorId || r.userId);
			});
		});
		knownMentionUsers.forEach((u) => {
			registerUser(u.name, u.id || u._id);
		});

		const names = Array.from(userMapLower.values())
			.map((u) => u.name)
			.filter((n) => n.length > 0)
			.sort((a, b) => b.length - a.length)
			.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

		const bodySx = {
			mt: 0.25,
			color: "text.primary",
			whiteSpace: "pre-wrap",
			wordBreak: "break-word",
			overflowWrap: "anywhere",
		};

		if (names.length === 0 || !content.includes("@")) {
			return (
				<Typography variant="body2" sx={bodySx}>
					{content}
				</Typography>
			);
		}
		const regex = new RegExp(`(^|[\\s([{"'])(@(?:${names.join("|")}))(?=$|[^a-zA-Z0-9_])`, "gi");
		const nodes = [];
		let lastIndex = 0;
		let match;
		let keyIdx = 0;
		while ((match = regex.exec(content)) !== null) {
			const prefix = match[1];
			const mentionToken = match[2];
			const mentionStart = match.index + prefix.length;
			if (mentionStart > lastIndex) {
				nodes.push(<span key={keyIdx++}>{content.slice(lastIndex, mentionStart)}</span>);
			}
			const matchedUser = userMapLower.get(mentionToken.substring(1).toLowerCase());
			if (matchedUser) {
				nodes.push(
					<Box
						key={keyIdx++}
						component="span"
						role="link"
						tabIndex={0}
						aria-label={`View ${matchedUser.name}'s profile`}
						onClick={(e) => {
							e.stopPropagation();
							navigate(`/profile/${matchedUser.id}`);
						}}
						onKeyDown={(e) => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								e.stopPropagation();
								navigate(`/profile/${matchedUser.id}`);
							}
						}}
						sx={{
							color: "primary.main",
							fontWeight: 600,
							bgcolor: "action.selected",
							px: 0.5,
							py: 0.125,
							borderRadius: 0.75,
							cursor: "pointer",
							display: "inline-block",
							"&:hover": {
								textDecoration: "underline",
								bgcolor: "action.focus",
							},
						}}
					>
						{mentionToken}
					</Box>,
				);
			} else {
				nodes.push(<span key={keyIdx++}>{mentionToken}</span>);
			}
			lastIndex = mentionStart + mentionToken.length;
		}
		if (lastIndex < content.length) {
			nodes.push(<span key={keyIdx}>{content.slice(lastIndex)}</span>);
		}

		return (
			<Typography variant="body2" sx={bodySx}>
				{nodes}
			</Typography>
		);
	};

	const apiCall = async (
		endpoint,
		method,
		bodyData,
		skipStateUpdate = false,
		fallbackMessage = "Something went wrong. Please try again.",
	) => {
		try {
			const res = await apiFetch(endpoint, {
				method,
				body: JSON.stringify(bodyData),
			});
			await ensureOk(res, fallbackMessage);
			if (!skipStateUpdate) {
				const data = await res.json();
				setLocalPost(mergePostData(localPost, data));
			}
			return res;
		} catch (err) {
			toast.error(errorMessage(err, fallbackMessage));
			return null;
		}
	};

	const handleToggleLike = async (endpoint, itemId) => {
		if (!currentUser) {
			toast.error("Log in to like comments.");
			return;
		}
		if (loadingItems[itemId]) return;

		setLoadingItems((prev) => ({ ...prev, [itemId]: true }));
		await apiCall(
			endpoint,
			"PUT",
			{
				userId: currentUser.id || currentUser._id,
				userName: currentUser.name,
			},
			false,
			"Couldn't update the like. Please try again.",
		);
		setLoadingItems((prev) => ({ ...prev, [itemId]: false }));
	};

	const commentIme = useImeComposition();
	const postingCommentRef = useRef(false);
	const [isPostingComment, setIsPostingComment] = useState(false);
	const handlePostMainComment = async () => {
		if (!currentUser || postingCommentRef.current) return;
		const content = commentIme.commitText(newReplyText).trim();
		if (!content) return;
		postingCommentRef.current = true;
		setIsPostingComment(true);
		try {
			const res = await apiCall(
				`/api/forum/${localPost._id}/comments`,
				"POST",
				{
					authorId: currentUser.id || currentUser._id,
					authorName: currentUser.name,
					content,
				},
				false,
				"Couldn't post your comment. Please try again.",
			);
			if (!res) return;
			setNewReplyText("");
			setMentionQuery(null);
			socket.emit("commentStopTyping", { postId: localPost._id, userName: currentUser.name });
		} finally {
			postingCommentRef.current = false;
			setIsPostingComment(false);
		}
	};

	const handleTyping = (e) => {
		const val = e.target.value;
		setNewReplyText(val);

		const cursor = e.target.selectionStart ?? val.length;
		const textBeforeCursor = val.slice(0, cursor);
		const lastAt = textBeforeCursor.lastIndexOf("@");
		if (lastAt !== -1 && (lastAt === 0 || /\s/.test(textBeforeCursor[lastAt - 1]))) {
			const query = textBeforeCursor.slice(lastAt + 1);
			if (!query.includes(" ")) {
				setMentionQuery({ query, startIdx: lastAt });
				setActiveMentionIndex(0);
			} else {
				setMentionQuery(null);
				setRemoteMentionUsers([]);
			}
		} else {
			setMentionQuery(null);
			setRemoteMentionUsers([]);
		}

		if (currentUser) {
			socket.emit("commentTyping", { postId: localPost._id, userName: currentUser.name });
			clearTimeout(typingTimeoutRef.current);
			typingTimeoutRef.current = setTimeout(() => {
				socket.emit("commentStopTyping", { postId: localPost._id, userName: currentUser.name });
			}, 2000);
		}
	};

	const handleSelectMention = (suggestedUser) => {
		if (!mentionQuery || !suggestedUser) return;
		const before = newReplyText.slice(0, mentionQuery.startIdx);
		const after = newReplyText.slice(mentionQuery.startIdx + 1 + mentionQuery.query.length);
		setNewReplyText(`${before}@${suggestedUser.name} ${after}`);
		if (suggestedUser.id || suggestedUser._id) {
			setKnownMentionUsers((prev) => {
				if (prev.some((u) => String(u.id || u._id) === String(suggestedUser.id || suggestedUser._id))) return prev;
				return [...prev, suggestedUser];
			});
		}
		setMentionQuery(null);
		setRemoteMentionUsers([]);
		setActiveMentionIndex(0);
	};

	const formatTime = (dateString) =>
		dateString
			? new Date(dateString).toLocaleDateString("en-US", {
					month: "short",
					day: "numeric",
					hour: "numeric",
					minute: "2-digit",
				})
			: "Just now";

	return (
		<Box sx={{ mt: 1, px: 2, pt: 1.5, pb: 2, bgcolor: "background.paper", border: 1, borderColor: "divider", borderRadius: 1.5 }}>
			{/* COMMENT SORT & HEADER STRIP */}
			<Box
				sx={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					flexWrap: "wrap",
					gap: 1,
					mb: 1,
					px: { xs: 1, sm: 2 },
				}}
			>
				<Typography variant="subtitle2" color="text.secondary">
					{totalCommentCount}{" "}
					{totalCommentCount === 1 ? "Comment" : "Comments"}
				</Typography>
				{sortedComments.length > 1 && (
					<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
						<Typography variant="caption" color="text.secondary">
							Sort by:
						</Typography>
						<Select
							size="small"
							value={sortBy}
							onChange={(e) => setSortBy(e.target.value)}
							inputProps={{ "aria-label": "Sort comments" }}
							data-testid="comment-sort-select"
							sx={{
								fontSize: "0.8125rem",
								height: 32,
								"& .MuiSelect-select": { py: 0.5, px: 1.25 },
							}}
						>
							<MenuItem value="top">Top</MenuItem>
							<MenuItem value="newest">Newest</MenuItem>
							<MenuItem value="oldest">Oldest</MenuItem>
						</Select>
					</Box>
				)}
			</Box>

			<Box sx={{ px: { xs: 1, sm: 2 }, pb: 1.5 }}>
				{!sortedComments.length ? (
					isLoading ? (
						<Box
							data-testid="comments-loading-indicator"
							sx={{
								display: "flex",
								justifyContent: "center",
								alignItems: "center",
								py: 3,
								gap: 1.5,
							}}
						>
							<CircularProgress size={18} color="primary" />
							<Typography variant="body2" color="text.secondary">
								Loading comments...
							</Typography>
						</Box>
					) : error ? (
						<Box
							data-testid="comments-error-state"
							role="alert"
							sx={{
								textAlign: "center",
								py: 3,
								px: 2,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 1,
							}}
						>
							<Typography variant="body2" color="error">
								{error}
							</Typography>
							{onRetry && (
								<Button variant="outlined" size="small" color="primary" onClick={onRetry}>
									Retry
								</Button>
							)}
						</Box>
					) : (
						<Box
							data-testid="comments-empty-state"
							sx={{
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								textAlign: "center",
								py: 3,
								px: 2,
							}}
						>
							<Box
								aria-hidden="true"
								sx={{
									width: 40,
									height: 40,
									borderRadius: "50%",
									bgcolor: "action.hover",
									color: "text.secondary",
									display: "grid",
									placeItems: "center",
									mb: 1,
								}}
							>
								<ChatBubbleOutlineOutlinedIcon fontSize="small" />
							</Box>
							<Typography variant="subtitle2" color="text.primary">
								No comments yet
							</Typography>
							<Typography variant="caption" color="text.secondary">
								Be the first to leave a comment.
							</Typography>
						</Box>
					)
				) : (
					<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
						{sortedComments.map((comment) => (
							<CommentThread
								key={comment._id}
								comment={comment}
								localPost={localPost}
								currentUser={currentUser}
								highlightId={highlightId}
								openLikes={openLikes}
								handleToggleLike={handleToggleLike}
								apiCall={apiCall}
								formatTime={formatTime}
								renderContentWithTags={renderContentWithTags}
								clickableStyle={clickableStyle}
							/>
						))}
					</Box>
				)}
			</Box>

			{/* TYPING INDICATOR */}
			{typingUsers.size > 0 && (
				<Typography
					variant="caption"
					color="text.secondary"
					data-testid="live-typing-indicator"
					sx={{ ml: 6, fontStyle: "italic", mb: 0.5, display: "block" }}
				>
					{Array.from(typingUsers).join(", ")}{" "}
					{typingUsers.size === 1 ? "is" : "are"} typing...
				</Typography>
			)}

			{/* MAIN POST COMMENT INPUT WITH AUTOCOMPLETE */}
			<Box
				sx={{
					position: "relative",
					p: 1.5,
					bgcolor: "background.paper",
					borderTop: 1,
					borderColor: "divider",
					display: "flex",
					gap: 1,
					alignItems: "flex-end",
				}}
			>
				{/* MENTION AUTOCOMPLETE POPOVER */}
				{mentionSuggestions.length > 0 && (
					<Paper
						data-testid="mention-autocomplete-menu"
						sx={{
							position: "absolute",
							bottom: "100%",
							left: 48,
							right: 16,
							mb: 1,
							maxHeight: 180,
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
							{mentionSuggestions.map((user, idx) => (
								<ListItemButton
									key={user.id || user.name}
									selected={idx === safeActiveMentionIndex}
									onClick={() => handleSelectMention(user)}
									sx={{
										py: 1,
										px: 1.5,
										display: "flex",
										justifyContent: "space-between",
									}}
								>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										<Avatar
											src={user.profilePic}
											sx={{ width: 24, height: 24, fontSize: "0.75rem" }}
										>
											{user.name.charAt(0)}
										</Avatar>
										<Typography variant="subtitle2">@{user.name}</Typography>
									</Box>
									{user.role && (
										<Chip label={user.role} size="small" />
									)}
								</ListItemButton>
							))}
						</List>
					</Paper>
				)}

				<Avatar
					src={currentUser?.profilePic}
					sx={{
						width: 32,
						height: 32,
						bgcolor: "primary.main",
						color: "primary.contrastText",
						mb: 0.5,
						flexShrink: 0,
					}}
					alt="User Avatar"
				>
					{!currentUser?.profilePic && currentUser?.name
						? currentUser.name.charAt(0).toUpperCase()
						: "?"}
				</Avatar>

				<OutlinedInput
					fullWidth
					inputRef={commentIme.inputRef}
					size="small"
					multiline
					maxRows={4}
					inputProps={{ "aria-label": "Write a comment", ...commentIme.compositionProps }}
					placeholder={
						currentUser ? "Write a comment... (type @ to mention)" : "Log in to comment"
					}
					value={newReplyText}
					onChange={handleTyping}
					onKeyDown={(e) => {
						if (isComposingKey(e)) return;
						if (mentionSuggestions.length > 0) {
							if (e.key === "ArrowDown") {
								e.preventDefault();
								setActiveMentionIndex((prev) => (prev + 1) % mentionSuggestions.length);
								return;
							}
							if (e.key === "ArrowUp") {
								e.preventDefault();
								setActiveMentionIndex((prev) => (prev - 1 + mentionSuggestions.length) % mentionSuggestions.length);
								return;
							}
							if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
								e.preventDefault();
								handleSelectMention(mentionSuggestions[safeActiveMentionIndex] || mentionSuggestions[0]);
								return;
							}
							if (e.key === "Escape") {
								e.preventDefault();
								setMentionQuery(null);
								return;
							}
						}
						if (e.key === "Enter" && !e.shiftKey) {
							e.preventDefault();
							handlePostMainComment();
						}
					}}
					disabled={!currentUser}
					sx={{
						minWidth: 0,
						borderRadius: 3,
						bgcolor: "action.hover",
						"& textarea, & input": {
							overflowWrap: "anywhere",
							resize: "none",
						},
					}}
				/>

				<IconButton
					color="primary"
					aria-label="Post"
					onClick={handlePostMainComment}
					disabled={!newReplyText.trim() || !currentUser || isPostingComment}
					sx={{ width: 40, height: 40, flexShrink: 0 }}
				>
					<SendIcon fontSize="small" />
				</IconButton>
			</Box>
		</Box>
	);
}

PostCommentsInline.propTypes = {
	localPost: PropTypes.object.isRequired,
	setLocalPost: PropTypes.func.isRequired,
	currentUser: PropTypes.object,
	highlightId: PropTypes.string,
	openLikes: PropTypes.func,
	isLoading: PropTypes.bool,
	error: PropTypes.string,
	onRetry: PropTypes.func,
};
