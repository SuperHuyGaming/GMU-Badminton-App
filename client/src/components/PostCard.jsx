// client/src/components/PostCard.jsx
// eslint-disable-next-line no-unused-vars
import React, { useState, useEffect, useRef, useMemo } from "react";
import { motion, useAnimation, useDragControls, AnimatePresence } from "framer-motion";
import socket from "../utils/socket";
import apiFetch from "../utils/api";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { toast } from "react-hot-toast";
import {
	Typography,
	Button,
	Box,
	Paper,
	Divider,
	CardActions,
	Avatar,
	AvatarGroup,
	Badge,
	IconButton,
	Menu,
	MenuItem,
	TextField,
	Collapse,
	Chip,
	Tooltip,
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	FormControl,
	Select,
	useTheme,
	ListItemIcon,
} from "@mui/material";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorder";
import ShareOutlinedIcon from "@mui/icons-material/ShareOutlined";
import OutlinedFlagIcon from "@mui/icons-material/OutlinedFlag";

// Facebook Reactions & Legacy Compatibility
import {
	FACEBOOK_REACTIONS,
	getReactionMeta,
	normalizeReactionEmoji,
} from "../constants/reactions";

const CATEGORY_CONFIG = {
	general: { label: "General" },
	match_result: { label: "Match Result" },
	gear_review: { label: "Gear Review" },
	meetup_rally: { label: "Meetup Rally" },
	training: { label: "Training" },
	find_partner: { label: "Find Players" },
	challenge_match: { label: "Match Challenge" },
	qa_forum: { label: "Badminton Q&A" },
	gear_exchange: { label: "Gear & Equipment" },
};

// Separated Sub-Components
import LikesModal from "./LikesModal";
import PostCommentsInline from "./PostCommentsInline";
import ConfirmDeleteDialog from "./ConfirmDeleteDialog";
import MediaLightbox from "./MediaLightbox";
import ShareModal from "./ShareModal";
import MemberHoverCard from "./MemberHoverCard";
import ReactionDock from "./ReactionDock";
import LinkPreviewCard from "./LinkPreviewCard";
import { ensureOk, errorMessage } from "./postRequest";

// In-memory cache for fetched comments to ensure instant re-rendering and prevent vanishing on re-renders
const postCommentsMemoryCache = new Map();
import {
	hasPopulatedComments,
	countCommentsTotal,
	isSamePost,
	resolveVisibility,
	autoTitleFrom,
	mergePostData,
} from "./postLiveSync";

// Stable fingerprint of the `post` prop. Parents (e.g. Forum) rebuild the prop
// object on every render, so syncing on identity would reset live state.
const postSignature = (p) => {
	try {
		return JSON.stringify(p);
	} catch {
		return null;
	}
};
import {
	ThumbUpOutline,
	ThumbUpFilled,
	MessageCircleIcon,
	ShareIcon,
	MoreVertIcon,
} from "./Icons";
import {
	FacebookReactionIcon,
} from "./FacebookReactionTokens";

// J6 Audience Privacy Indicator Icon
const renderPrivacyIcon = (visibility) => {
	switch (visibility) {
		case "ONLY_ME":
			return (
				<Tooltip title="Only Me" arrow placement="top">
					<Box
						component="span"
						role="img"
						data-testid="post-privacy-icon"
						aria-label="Privacy: Only Me"
						sx={{ display: "inline-flex", alignItems: "center", ml: 0.75, color: "text.secondary", verticalAlign: "middle" }}
					>
						<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
							<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
							<path d="M7 11V7a5 5 0 0 1 10 0v4" />
						</svg>
					</Box>
				</Tooltip>
			);
		case "FRIENDS_ONLY":
			return (
				<Tooltip title="Friends Only" arrow placement="top">
					<Box
						component="span"
						role="img"
						data-testid="post-privacy-icon"
						aria-label="Privacy: Friends Only"
						sx={{ display: "inline-flex", alignItems: "center", ml: 0.75, color: "text.secondary", verticalAlign: "middle" }}
					>
						<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
							<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
							<circle cx="9" cy="7" r="4" />
							<path d="M23 21v-2a4 4 0 0 0-3-3.87" />
							<path d="M16 3.13a4 4 0 0 1 0 7.75" />
						</svg>
					</Box>
				</Tooltip>
			);
		case "PUBLIC":
		default:
			return (
				<Tooltip title="Public" arrow placement="top">
					<Box
						component="span"
						role="img"
						data-testid="post-privacy-icon"
						aria-label="Privacy: Public"
						sx={{ display: "inline-flex", alignItems: "center", ml: 0.75, color: "text.secondary", verticalAlign: "middle" }}
					>
						<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
							<circle cx="12" cy="12" r="10" />
							<line x1="2" y1="12" x2="22" y2="12" />
							<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
						</svg>
					</Box>
				</Tooltip>
			);
	}
};

export default function PostCard({ post, isBookmarked, onBookmarkToggle, onDelete, currentUser: propUser, compact = false, isAuthorOnline = false }) {
	const navigate = useNavigate();
	const theme = useTheme();
	const currentUser = propUser || (typeof window !== "undefined" && localStorage.getItem("user") ? JSON.parse(localStorage.getItem("user")) : null);
	const currentUserId = currentUser?.id || currentUser?._id;
    const controls = useAnimation();
    const dragControls = useDragControls();
	const touchTimer = useRef(null);
	const hoverTimer = useRef(null);
	const leaveTimer = useRef(null);
	const reactionBoxRef = useRef(null);
	const isReactingRef = useRef(false);
	const isBookmarkingRef = useRef(false);
	const reactionVersionRef = useRef(0);
	const [localBookmarkOverride, setLocalBookmarkOverride] = useState(null);
	const effectiveIsBookmarked = isBookmarked !== undefined
		? isBookmarked
		: (localBookmarkOverride && localBookmarkOverride.postId === post?._id
			? localBookmarkOverride.value
			: Boolean(post?.isBookmarked));

	const [isCommentModalOpen, setIsCommentModalOpen] = useState(false);
	const [isCommentsLoading, setIsCommentsLoading] = useState(false);
	const [commentsError, setCommentsError] = useState(null);
	const [commentsRetryCount, setCommentsRetryCount] = useState(0);

	const handleRetryComments = () => {
		setCommentsError(null);
		setCommentsRetryCount((prev) => prev + 1);
	};

	const handleToggleComments = () => {
		setIsCommentModalOpen((prev) => {
			const next = !prev;
			if (next && import.meta.env.MODE !== "test") {
				const cached = postCommentsMemoryCache.get(localPost?._id);
				if (!hasPopulatedComments(localPost?.comments) && !hasPopulatedComments(cached)) {
					setIsCommentsLoading(true);
				}
			}
			return next;
		});
	};
	const [isLightboxOpen, setIsLightboxOpen] = useState(false);
	const [isShareModalOpen, setIsShareModalOpen] = useState(false);
	const [localPost, setLocalPost] = useState(post);
	const isAuthor = Boolean(localPost?.authorId && currentUserId && String(localPost.authorId) === String(currentUserId));
	// Scheduled challenge matches appear as "Upcoming" in the participants' Dashboard match list
	const canViewScheduledMatch = Boolean(
		localPost?.challengeMatch?.linkedMatchId && currentUserId && (
			isAuthor ||
			(localPost.challengeMatch.acceptedBy || []).some(a => String(a.userId) === String(currentUserId))
		)
	);

	const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
	const [reportReason, setReportReason] = useState("spam_advertising");
	const [reportDetails, setReportDetails] = useState("");
	const [isSubmittingReport, setIsSubmittingReport] = useState(false);
	const [hasReportedPost, setHasReportedPost] = useState(false);

	const handleSubmitReport = async () => {
		if (!currentUser) return;
		setIsSubmittingReport(true);
		try {
			const res = await apiFetch(`/api/forum/${localPost._id}/report`, {
				method: "POST",
				body: JSON.stringify({
					reason: reportReason,
					details: reportDetails,
				}),
			});
			await ensureOk(res, "Failed to submit report.");
			toast.success("Report submitted. Thank you for keeping the community safe.");
			setHasReportedPost(true);
			setIsReportDialogOpen(false);
			setReportDetails("");
		} catch (err) {
			toast.error(errorMessage(err, "Failed to submit report."));
		} finally {
			setIsSubmittingReport(false);
		}
	};

	const [likesModal, setLikesModal] = useState({
		open: false,
		title: "",
		list: [],
		reactions: [],
		initialTab: "all",
		target: null,
	});
	const [isRsvping, setIsRsvping] = useState(false);
	const [isAcceptingChallenge, setIsAcceptingChallenge] = useState(false);

	const handleToggleRsvp = async (e) => {
		e?.stopPropagation();
		if (!currentUser) {
			toast.error("Please log in to RSVP for this rally.");
			return;
		}
		if (isRsvping) return;
		setIsRsvping(true);

		const prevMatchmaking = localPost.playerMatchmaking;
		const rsvpList = Array.isArray(prevMatchmaking?.rsvpList) ? [...prevMatchmaking.rsvpList] : [];
		const idx = rsvpList.findIndex(r => String(r.userId) === String(currentUserId));
		const slots = prevMatchmaking?.slotsNeeded || 1;
		
		if (idx > -1) {
			rsvpList.splice(idx, 1);
		} else {
			const confirmedCount = rsvpList.filter(r => r.status === "confirmed").length;
			const status = confirmedCount < slots ? "confirmed" : "waitlist";
			rsvpList.push({
				userId: String(currentUserId),
				userName: currentUser.name || "Player",
				avatarUrl: currentUser.avatarUrl || currentUser.profilePic || "",
				status
			});
		}

		const isFilled = rsvpList.filter(r => r.status === "confirmed").length >= slots;
		const optimisticMatchmaking = {
			...prevMatchmaking,
			rsvpList,
			isFilled
		};

		setLocalPost(prev => ({ ...prev, playerMatchmaking: optimisticMatchmaking }));

		try {
			const res = await apiFetch(`/api/forum/${localPost._id}/rsvp`, { method: "POST" });
			await ensureOk(res, "Failed to update RSVP.");
			const data = await res.json();
			setLocalPost(prev => ({ ...prev, playerMatchmaking: data.playerMatchmaking, rsvp: data.rsvp }));
			const isNowWaitlisted = data.playerMatchmaking?.rsvpList?.some(r => String(r.userId) === String(currentUserId) && r.status === 'waitlist');
			toast.success(idx > -1 ? "Left the rally." : (isNowWaitlisted ? "Added to waitlist." : "You're in! RSVP confirmed."));
		} catch (err) {
			setLocalPost(prev => ({ ...prev, playerMatchmaking: prevMatchmaking }));
			toast.error(errorMessage(err, "Failed to update RSVP."));
		} finally {
			setIsRsvping(false);
		}
	};

	const handleAcceptChallenge = async (e) => {
		e?.stopPropagation();
		if (!currentUser) {
			toast.error("Please log in to accept this challenge.");
			return;
		}
		if (isAcceptingChallenge) return;
		setIsAcceptingChallenge(true);

		try {
			const res = await apiFetch(`/api/forum/${localPost._id}/accept-challenge`, { method: "PUT" });
			await ensureOk(res, "Failed to accept challenge.");
			const data = await res.json();
			setLocalPost(prev => ({ ...prev, challengeMatch: data.challengeMatch }));
			toast.success("Match challenge accepted! Prepare for the court.");
		} catch (err) {
			toast.error(errorMessage(err, "Failed to accept challenge."));
		} finally {
			setIsAcceptingChallenge(false);
		}
	};

	const [anchorEl, setAnchorEl] = useState(null);
	const [isEditing, setIsEditing] = useState(false);
	const [editTitle, setEditTitle] = useState(post.title);
	const [editContent, setEditContent] = useState(post.content);
	const [editVisibility, setEditVisibility] = useState(resolveVisibility(post));
	// The body as it was when the editor opened (used to refresh a stale auto-title).
	const [editOriginalContent, setEditOriginalContent] = useState(post.content || "");

	// Edit fields are filled only when the editor opens, so live updates to the
	// post (reactions, comments, RSVPs) never overwrite what the author is typing.
	const openEditor = () => {
		setEditTitle(localPost.title || "");
		setEditContent(localPost.content || "");
		setEditOriginalContent(localPost.content || "");
		setEditVisibility(resolveVisibility(localPost));
		setIsEditing(true);
	};

	// Toggles the imported dialog component
	const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

	const location = useLocation();
	const urlParams = useMemo(() => {
		const searchStr = location?.search || (typeof window !== "undefined" ? window.location.search : "");
		return new URLSearchParams(searchStr);
	}, [location?.search]);
	const hash = location?.hash || (typeof window !== "undefined" ? window.location.hash : "") || "";
	const hashCommentId = hash.startsWith("#comment-") ? hash.replace("#comment-", "") : null;
	const highlightId = urlParams.get("highlight") || urlParams.get("commentId") || hashCommentId;
	const { postId: routePostId } = useParams();
	const urlPostId = urlParams.get("postId") || routePostId;
	const highlightHandledRef = useRef(null);

	// Re-sync from the prop only when its content really changes (not on every
	// parent render), and merge so a stale or partial prop never wipes newer live data.
	const incomingSignature = postSignature(post);
	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setLocalPost((prev) => {
			const prevReal = hasPopulatedComments(prev?.comments);
			const incomingReal = hasPopulatedComments(post?.comments);
			const cached = postCommentsMemoryCache.get(post?._id);
			const cachedReal = hasPopulatedComments(cached);
			const samePost = Boolean(prev && String(prev._id) === String(post?._id));

			let comments = post.comments;
			if (incomingReal) {
				comments = post.comments;
				postCommentsMemoryCache.set(post._id, post.comments);
			} else if (post.commentCount === 0 && Array.isArray(post.comments) && post.comments.length === 0) {
				comments = [];
				postCommentsMemoryCache.set(post._id, []);
			} else if (prevReal && samePost) {
				comments = prev.comments;
			} else if (cachedReal && post.commentCount !== 0) {
				comments = cached;
			}

			if (!samePost) return { ...post, comments };
			return { ...mergePostData(prev, post), comments: comments ?? prev.comments };
		});
		// `post` is read through its signature so a new-but-identical object is ignored.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [incomingSignature ?? post]);

	// When a different post is shown in this card while the editor is closed,
	// start the edit fields from that post.
	useEffect(() => {
		if (isEditing) return;
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setEditTitle(post.title);
		setEditContent(post.content);
		setEditVisibility(resolveVisibility(post));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [post?._id]);

	// INSTANT COMMENT INJECTION & REAL-TIME SYNC
	useEffect(() => {
		const local = { _id: localPost._id, referenceId: localPost.referenceId, postId: localPost.postId };

		const handlePostUpdated = (updatedPost) => {
			if (!updatedPost || !isSamePost(updatedPost, local)) return;
			if (Array.isArray(updatedPost.reactions)) {
				reactionVersionRef.current += 1;
			}
			setLocalPost(prev => mergePostData(prev, updatedPost));
			if (
				Array.isArray(updatedPost.comments) &&
				(updatedPost.comments.length === 0 || hasPopulatedComments(updatedPost.comments))
			) {
				postCommentsMemoryCache.set(localPost._id, updatedPost.comments);
			}
		};

		const handleReactionUpdated = (payload) => {
			if (!payload || !isSamePost({ postId: payload.postId }, local)) return;
			// Only a real list replaces the reactions; a partial payload keeps the current count.
			if (!Array.isArray(payload.reactions)) return;
			reactionVersionRef.current += 1;
			setLocalPost(prev => ({ ...prev, reactions: payload.reactions }));
		};

		const handleCommentReactionUpdated = (payload) => {
			if (!payload || !isSamePost({ postId: payload.postId }, local)) return;
			if (!payload.commentId || !Array.isArray(payload.reactions)) return;
			setLocalPost((prev) => {
				if (!Array.isArray(prev.comments)) return prev;
				const nextComments = prev.comments.map((c) =>
					c && String(c._id) === String(payload.commentId)
						? { ...c, reactions: payload.reactions }
						: c
				);
				if (hasPopulatedComments(nextComments)) {
					postCommentsMemoryCache.set(localPost._id, nextComments);
				}
				return { ...prev, comments: nextComments };
			});
		};

		const handleRallyRsvpUpdated = (payload) => {
			if (!payload || !isSamePost({ postId: payload.postId }, local)) return;
			setLocalPost(prev => {
				const prevMatchmaking = prev.playerMatchmaking || {};
				const nextMatchmaking = { ...prevMatchmaking };
				if (Array.isArray(payload.rsvpList)) nextMatchmaking.rsvpList = payload.rsvpList;
				if (typeof payload.isFilled === "boolean") nextMatchmaking.isFilled = payload.isFilled;
				if (payload.slotsNeeded != null) nextMatchmaking.slotsNeeded = payload.slotsNeeded;
				return {
					...prev,
					playerMatchmaking: nextMatchmaking,
					...(payload.rsvp ? { rsvp: payload.rsvp } : {}),
				};
			});
		};

		const handlePostDeleted = (rawId) => {
			const deletedId = rawId && typeof rawId === "object" ? (rawId.postId || rawId._id) : rawId;
			if (!deletedId) return;
			const delStr = String(deletedId);
			setLocalPost((prev) => {
				const origId = prev?.originalPost?._id || prev?.originalPostId;
				if (!origId || String(origId) !== delStr) return prev;
				return { ...prev, originalPost: null, originalPostUnavailable: true };
			});
		};

		socket.on("postUpdated", handlePostUpdated);
		socket.on("reactionUpdated", handleReactionUpdated);
		socket.on("commentReactionUpdated", handleCommentReactionUpdated);
		socket.on("rallyRsvpUpdated", handleRallyRsvpUpdated);
		socket.on("postDeleted", handlePostDeleted);
		return () => {
			socket.off("postUpdated", handlePostUpdated);
			socket.off("reactionUpdated", handleReactionUpdated);
			socket.off("commentReactionUpdated", handleCommentReactionUpdated);
			socket.off("rallyRsvpUpdated", handleRallyRsvpUpdated);
			socket.off("postDeleted", handlePostDeleted);
		};
	}, [localPost._id, localPost.referenceId, localPost.postId]);

	useEffect(() => {
		const isTargetPost = urlPostId === localPost._id;
		const containsComment =
			highlightId &&
			localPost?.comments?.some(
				(c) =>
					String(c?._id || c?.id) === String(highlightId) ||
					(Array.isArray(c?.replies) && c.replies.some((r) => String(r?._id || r?.id) === String(highlightId))),
			);
		if (isTargetPost || containsComment) {
			const actionKey = `${localPost._id}_${urlPostId || ''}_${highlightId || ''}`;
			if (highlightHandledRef.current === actionKey) {
				return;
			}
			highlightHandledRef.current = actionKey;

			// eslint-disable-next-line react-hooks/set-state-in-effect
			if (highlightId) setIsCommentModalOpen(true);
			setTimeout(() => {
				document
					.getElementById(`post-${localPost._id}`)
					?.scrollIntoView({ behavior: "smooth", block: "center" });
			}, 300);
		}
	}, [urlPostId, highlightId, localPost._id, localPost.comments]);

	useEffect(() => {
		if (!isCommentModalOpen || import.meta.env.MODE === 'test') {
			return;
		}

		let isCancelled = false;
		const targetPostId = localPost._id;
		const cached = postCommentsMemoryCache.get(targetPostId);
		const hasCachedComments = hasPopulatedComments(cached);

		if (hasCachedComments) {
			// Instant 0ms cache seed for rapid rendering without disappearance
			// eslint-disable-next-line react-hooks/set-state-in-effect
			setLocalPost(prev => (hasPopulatedComments(prev?.comments) ? prev : { ...prev, comments: cached }));
		}

		setIsCommentsLoading(true);
		setCommentsError(null);

		apiFetch("/api/forum/" + targetPostId + "/comments")
			.then(async (res) => {
				if (isCancelled) return;
				if (!res || !res.ok) {
					throw new Error("Couldn't load comments. Please try again.");
				}
				const data = await res.json();
				if (isCancelled) return;
				const commentsList = Array.isArray(data?.comments) ? data.comments : [];
				postCommentsMemoryCache.set(targetPostId, commentsList);
				setLocalPost(prev => ({ ...prev, comments: commentsList, commentCount: countCommentsTotal(commentsList) }));
				setIsCommentsLoading(false);
				setCommentsError(null);
			})
			.catch((err) => {
				if (isCancelled) return;
				setIsCommentsLoading(false);
				// If comments are already displayed (including from postCommentsMemoryCache) and a refresh fails, keep showing them with no error.
				const currentCached = postCommentsMemoryCache.get(targetPostId);
				const hasExisting = hasPopulatedComments(localPost?.comments) || hasPopulatedComments(currentCached);
				if (!hasExisting) {
					setCommentsError(err?.message || "Couldn't load comments. Please try again.");
				}
			});

		return () => {
			isCancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isCommentModalOpen, localPost._id, commentsRetryCount]);
	const totalCommentsCount =
		hasPopulatedComments(localPost.comments)
			? localPost.comments.reduce(
					(acc, c) => acc + (c && (c._id || c.text || c.content) ? 1 + (c.replies?.length || 0) : 0),
					0,
				)
			: (typeof localPost.commentCount === 'number'
				? localPost.commentCount
				: (Array.isArray(localPost.comments) ? localPost.comments.length : 0));
	const effectiveReactions = useMemo(() => {
		const base = Array.isArray(localPost.reactions) ? [...localPost.reactions] : [];
		const seen = new Set(
			base.map((r) => (r && (r.userId || r._id || r.id) ? String(r.userId || r._id || r.id) : "")).filter(Boolean)
		);
		const likedDetailsMap = new Map();
		(Array.isArray(localPost.likedByDetails) ? localPost.likedByDetails : []).forEach((u) => {
			if (u && (u.id || u._id)) likedDetailsMap.set(String(u.id || u._id), u);
		});
		(Array.isArray(localPost.likedBy) ? localPost.likedBy : []).forEach((rawId) => {
			const id = rawId ? String(rawId) : "";
			if (!id || seen.has(id)) return;
			seen.add(id);
			const detail = likedDetailsMap.get(id);
			base.push({
				userId: id,
				userName: detail?.name || "Player",
				profilePic: detail?.profilePic || "",
				emoji: "👍",
				reactionType: "like",
			});
		});
		return base;
	}, [localPost.reactions, localPost.likedBy, localPost.likedByDetails]);

	const currentUserReaction = effectiveReactions.find(
		(r) => r && String(r.userId) === String(currentUserId)
	)?.emoji;

	const totalReactionsCount = effectiveReactions.length;
	const distinctReactionEmojis = useMemo(() => {
		const emojis = [];
		const seen = new Set();
		effectiveReactions.forEach((r) => {
			const rawEmoji = typeof r === 'string' ? r : r?.emoji;
			const emoji = normalizeReactionEmoji(rawEmoji);
			if (emoji && !seen.has(emoji)) {
				seen.add(emoji);
				emojis.push(emoji);
			}
		});
		return emojis;
	}, [effectiveReactions]);

	const [showHeart, setShowHeart] = useState(false);
	const [showReactions, setShowReactions] = useState(false);

	const handleReactionBoxMouseEnter = () => {
		if (leaveTimer.current) {
			clearTimeout(leaveTimer.current);
			leaveTimer.current = null;
		}
		hoverTimer.current = setTimeout(() => {
			setShowReactions(true);
		}, 320);
	};

	const handleReactionBoxMouseLeave = () => {
		if (hoverTimer.current) {
			clearTimeout(hoverTimer.current);
			hoverTimer.current = null;
		}
		leaveTimer.current = setTimeout(() => {
			setShowReactions(false);
		}, 250);
	};

	useEffect(() => {
		if (!showReactions) return undefined;
		const handleOutsidePointerDown = (event) => {
			if (reactionBoxRef.current && !reactionBoxRef.current.contains(event.target)) {
				setShowReactions(false);
			}
		};
		const handleKeyDown = (event) => {
			if (event.key === "Escape") {
				setShowReactions(false);
			}
		};
		document.addEventListener("pointerdown", handleOutsidePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", handleOutsidePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [showReactions]);

	useEffect(() => {
		return () => {
			if (hoverTimer.current) clearTimeout(hoverTimer.current);
			if (leaveTimer.current) clearTimeout(leaveTimer.current);
			if (touchTimer.current) clearTimeout(touchTimer.current);
		};
	}, []);

	const handleDoubleTap = (e) => {
		e.preventDefault();
		if (!currentUserReaction) {
			handleReaction('❤️');
		}
		setShowHeart(true);
		setTimeout(() => setShowHeart(false), 1000);
	};

	const openLikes = (e, title, list = [], reactions = [], initialTab = "all", target = null) => {
		e?.stopPropagation();
		if ((list && list.length > 0) || (reactions && reactions.length > 0)) {
			setLikesModal({ open: true, title, list: list || [], reactions: reactions || [], initialTab, target });
		}
	};

	const handleReaction = async (emoji) => {
		const targetPostId = localPost._id || localPost.referenceId;
		if (!currentUser) {
			toast.error("Log in to react to posts.");
			return;
		}
		if (isReactingRef.current) return;
		isReactingRef.current = true;
		setShowReactions(false);

		const reqVersion = ++reactionVersionRef.current;

		// Optimistic reaction update
		const prevReactions = effectiveReactions;
		const existingIndex = prevReactions.findIndex(
			(r) => r && String(r.userId || r._id || r.id) === String(currentUserId)
		);
		const myPrevEntry = existingIndex > -1 ? prevReactions[existingIndex] : null;
		let updatedReactions = [...prevReactions];
		const reactionMeta = getReactionMeta(emoji);
		if (existingIndex > -1) {
			if (prevReactions[existingIndex].emoji === emoji) {
				// Same emoji -> toggle off
				updatedReactions.splice(existingIndex, 1);
			} else {
				// Different emoji -> switch reaction
				updatedReactions[existingIndex] = {
					...updatedReactions[existingIndex],
					emoji,
					reactionType: reactionMeta?.type || "custom",
				};
			}
		} else {
			// New reaction
			updatedReactions.push({
				userId: currentUserId,
				userName: currentUser?.name || "Player",
				emoji,
				reactionType: reactionMeta?.type || "custom",
				createdAt: new Date(),
			});
		}
		setLocalPost((prev) => ({
			...prev,
			reactions: updatedReactions,
			likedBy: Array.isArray(prev.likedBy)
				? prev.likedBy.filter((id) => String(id) !== String(currentUserId))
				: prev.likedBy,
		}));

		try {
			const res = await apiFetch(`/api/forum/${targetPostId}/react`, {
				method: "POST",
				body: JSON.stringify({ emoji }),
			});
			await ensureOk(res, "Couldn't save your reaction. Please try again.");
			const updated = await res.json();
			if (updated && reactionVersionRef.current === reqVersion) {
				const reactionsList = updated.reactions || updated.post?.reactions;
				const incomingPost = updated.post || (updated._id ? updated : null);
				setLocalPost((prev) => {
					const merged = incomingPost ? mergePostData(prev, incomingPost) : { ...prev };
					return {
						...merged,
						_id: prev._id,
						reactions: Array.isArray(reactionsList) ? reactionsList : merged.reactions,
					};
				});
			}
		} catch (err) {
			setLocalPost((prev) => {
				const currentList = Array.isArray(prev.reactions) ? prev.reactions : [];
				const withoutMe = currentList.filter(
					(r) => !(r && String(r.userId || r._id || r.id) === String(currentUserId))
				);
				if (myPrevEntry) withoutMe.push(myPrevEntry);
				return { ...prev, reactions: withoutMe };
			});
			toast.error(errorMessage(err, "Couldn't save your reaction. Please try again."));
		} finally {
			isReactingRef.current = false;
		}
	};

	const handleTogglePin = async () => {
		if (!currentUser || currentUser.role !== "admin") return;
		try {
			const res = await apiFetch(`/api/forum/${localPost._id}/pin`, {
				method: "PUT",
			});
			await ensureOk(res, "Couldn't update the pin. Please try again.");
			const data = await res.json();
			setLocalPost((prev) => ({ ...prev, isPinned: data.isPinned }));
			toast.success(data.message || "Post pin status updated!");
		} catch (err) {
			toast.error(errorMessage(err, "Couldn't update the pin. Please try again."));
		}
	};

	const handleShare = (e) => {
		e?.stopPropagation();
		// Open the share sheet only; it offers "Copy Direct Link" (/post/:id).
		setIsShareModalOpen(true);
	};

	// Same rule as creating a post: the title is optional, but the post needs a
	// title or a body. The server requires both, so fill in the missing one the
	// same way the composer does (title from the body's first line, body from the title).
	const trimmedEditTitle = (editTitle || "").trim();
	const trimmedEditContent = (editContent || "").trim();
	const canSaveEdit = Boolean(trimmedEditTitle || trimmedEditContent);
	const [isSavingEdit, setIsSavingEdit] = useState(false);

	const handleSaveEdit = async () => {
		if (!canSaveEdit || isSavingEdit) return;
		// A title that was auto-copied from the old body's first line would go stale
		// once the body changes, so derive it again from the new body.
		const oldAutoTitle = autoTitleFrom(editOriginalContent);
		const titleIsStaleAutoTitle = Boolean(
			trimmedEditTitle &&
			oldAutoTitle &&
			trimmedEditTitle === oldAutoTitle &&
			trimmedEditContent &&
			trimmedEditContent !== (editOriginalContent || "").trim()
		);
		const titleToSave = (titleIsStaleAutoTitle ? "" : trimmedEditTitle)
			|| (autoTitleFrom(trimmedEditContent) || "Community Post");
		const contentToSave = trimmedEditContent || titleToSave;
		setIsSavingEdit(true);
		try {
			const res = await apiFetch(`/api/forum/${localPost._id}`, {
				method: "PUT",
				body: JSON.stringify({
					userId: currentUserId,
					title: titleToSave,
					content: contentToSave,
					visibility: editVisibility,
				}),
			});
			await ensureOk(res, "Failed to update post.");
			const data = await res.json();

			if (data.message === "Post submitted for review.") {
				toast("Your edit has been sent for admin review due to our spam filters.", { icon: "ℹ️" });
			} else {
				setLocalPost(prev => ({ ...mergePostData(prev, data), visibility: data?.visibility ? resolveVisibility(data) : editVisibility }));
				toast.success("Post updated");
			}

			setIsEditing(false);
		} catch (err) {
			toast.error(errorMessage(err, "Failed to update post."));
		} finally {
			setIsSavingEdit(false);
		}
	};

	const isDeletingRef = useRef(false);
	const confirmDeletePost = async () => {
		if (isDeletingRef.current) return;
		isDeletingRef.current = true;
		try {
			const res = await apiFetch(`/api/forum/${localPost._id}`, {
				method: "DELETE",
				body: JSON.stringify({ userId: currentUserId }),
			});
			await ensureOk(res, "Failed to delete post.");
			setDeleteConfirmOpen(false);
			setIsCommentModalOpen(false);
			toast.success("Post deleted");
			// Only tell the feed after the server confirmed the delete.
			onDelete?.(localPost._id);
		} catch (err) {
			setDeleteConfirmOpen(false);
			toast.error(errorMessage(err, "Failed to delete post."));
		} finally {
			isDeletingRef.current = false;
		}
	};

	const toggleBookmark = async () => {
		if (!currentUserId) {
			toast.error("Log in to save posts.");
			return;
		}
		if (isBookmarkingRef.current) return;
		isBookmarkingRef.current = true;
		try {
			const res = await apiFetch(`/api/forum/${localPost._id}/bookmark`, {
				method: "PUT",
			});
			await ensureOk(res, "Couldn't update saved posts. Please try again.");
			const data = await res.json();
			const nextSaved = Boolean(data.isBookmarked);
			setLocalBookmarkOverride({ postId: localPost._id, value: nextSaved });
			if (onBookmarkToggle) onBookmarkToggle(nextSaved);
			toast.success(nextSaved ? "Post saved. Find it under Saved Posts." : "Removed from Saved Posts.");
		} catch (err) {
			toast.error(errorMessage(err, "Couldn't update saved posts. Please try again."));
		} finally {
			isBookmarkingRef.current = false;
		}
	};

	const formatTime = (dateString) => {
		if (!dateString) return "Just now";
		// eslint-disable-next-line react-hooks/purity
		const diff = Date.now() - new Date(dateString).getTime();
		const mins = Math.floor(diff / 60000);
		if (mins < 1) return "Just now";
		if (mins < 60) return `${mins}m ago`;
		const hrs = Math.floor(mins / 60);
		if (hrs < 24) return `${hrs}h ago`;
		const days = Math.floor(hrs / 24);
		if (days < 7) return `${days}d ago`;
		return new Date(dateString).toLocaleDateString("en-US", { month: "short", day: "numeric" });
	};

	const actionBtnStyle = {
		textTransform: "none",
		fontWeight: 600,
		fontSize: "0.875rem",
		py: { xs: 0.8, sm: 1 },
		minHeight: 44,
		flex: 1,
		minWidth: 0,
		borderRadius: 1,
		whiteSpace: "nowrap",
		px: 1,
		"& .MuiButton-startIcon": { mr: { xs: 0.5, sm: 1 } },
		"&:hover": { bgcolor: "action.hover" },
	};
	const images = localPost.imageUrls?.length > 0
		? localPost.imageUrls
		: (localPost.mediaUrls?.length > 0
			? localPost.mediaUrls
			: (localPost.imageUrl ? [localPost.imageUrl] : []));
	const [activeLightboxIndex, setActiveLightboxIndex] = useState(0);

	const isTouchEvent = (event) => {
		if (!event) return false;
		if (typeof event.pointerType === "string") {
			return event.pointerType === "touch";
		}
		if (typeof event.type === "string" && event.type.startsWith("touch")) {
			return true;
		}
		return "touches" in event || "changedTouches" in event;
	};

	const handleCardPointerDown = (event) => {
		if (isTouchEvent(event)) {
			dragControls.start(event);
		}
	};

	const handleDragEnd = (event, info) => {
		if (!isTouchEvent(event)) {
			controls.start({ x: 0 });
			return;
		}
		const threshold = 100;
		if (info.offset.x > threshold) {
			if (currentUser && !currentUserReaction) {
				handleReaction("👍");
			}
		} else if (info.offset.x < -threshold) {
			toggleBookmark();
		}
		controls.start({ x: 0 });
	};

	return (
		<>
			<style>
				{`
					@keyframes highlightFlash { 0% { background-color: ${theme.palette.action.selected}; } 100% { background-color: transparent; } }
					.highlight-active { animation: highlightFlash 3s ease-out; border-radius: 8px; }
					@keyframes highlightPostFlash { 0% { box-shadow: 0 0 0 2px ${theme.palette.primary.main}; } 100% { box-shadow: 0 0 0 0 transparent; } }
					.highlight-post-active { animation: highlightPostFlash 3s ease-out; }
					@keyframes popAndFade { 
						0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; } 
						30% { transform: translate(-50%, -50%) scale(1.2); opacity: 1; } 
						50% { transform: translate(-50%, -50%) scale(1); opacity: 1; } 
						100% { transform: translate(-50%, -50%) scale(1.5); opacity: 0; } 
					}
				`}
			</style>

			<Paper
				component={motion.div}
				drag="x"
				dragListener={false}
				dragControls={dragControls}
				style={{ touchAction: "pan-y" }}
				dragConstraints={{ left: 0, right: 0 }}
				dragElastic={0.2}
				onPointerDown={handleCardPointerDown}
				onDragEnd={handleDragEnd}
				animate={controls}
				id={`post-${localPost._id}`}
				data-testid={compact ? "post-card-compact" : "post-card-comfortable"}
				elevation={0}
				className={
					urlPostId === localPost._id && !highlightId
						? "highlight-post-active"
						: ""
				}
				sx={{
					mx: { xs: -2, sm: 0 },
					width: { xs: "calc(100% + 32px)", sm: "100%" },
					maxWidth: { xs: "none", sm: "100%" },
					minWidth: 0,
					display: "block",
					boxSizing: "border-box",
					// Inherited by every text node in the card: long words/URLs wrap instead of widening the page.
					overflowWrap: "anywhere",
					p: compact ? 1.5 : 2,
					pb: compact ? 1 : 1,
					border: 1,
					borderLeft: { xs: 0, sm: 1 },
					borderRight: { xs: 0, sm: 1 },
					borderColor: "divider",
					borderRadius: { xs: 0, sm: 1.5 },
					boxShadow: { xs: 0, sm: 1 },
					userSelect: "none",
					bgcolor: 'background.paper',
				}}
			>
				{/* PINNED POST LABEL */}
				{localPost.isPinned && (
					<Box sx={{ mb: 1, display: "flex", alignItems: "center", gap: 0.5, color: "text.secondary" }}>
						<PushPinOutlinedIcon sx={{ fontSize: 16 }} aria-hidden="true" />
						<Typography variant="caption" fontWeight={600}>Pinned</Typography>
					</Box>
				)}

				{/* POST HEADER */}
				<Box
					sx={{
						display: "flex",
						alignItems: "flex-start",
						gap: 1.5,
						mb: 2,
					}}
				>
					<MemberHoverCard userId={localPost.authorId || ''} user={{ _id: localPost.authorId, name: localPost.authorName, profilePic: localPost.authorPic, isOnline: isAuthorOnline }}>
					<Badge
						overlap="circular"
						anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
						variant="dot"
						invisible={!isAuthorOnline}
						data-testid={isAuthorOnline ? "author-online-indicator" : undefined}
						sx={{
							'& .MuiBadge-badge': {
								bgcolor: 'success.main',
								boxShadow: (t) => `0 0 0 2px ${t.palette.background.paper}`,
							},
						}}
					>
						<Avatar
							src={localPost.authorPic}
							alt={localPost.authorName || "Post author"}
							role="link"
							tabIndex={0}
							aria-label={`View ${localPost.authorName || "author"}'s profile`}
							onClick={() =>
								localPost.authorId && navigate(`/profile/${localPost.authorId}`)
							}
							onKeyDown={(e) => {
								if (e.key === "Enter" || e.key === " ") {
									e.preventDefault();
									localPost.authorId && navigate(`/profile/${localPost.authorId}`);
								}
							}}
							sx={{
								width: compact ? 32 : 40,
								height: compact ? 32 : 40,
								cursor: "pointer",
							}}
						>
							{!localPost.authorPic &&
								(localPost.authorName
									? localPost.authorName?.charAt(0).toUpperCase()
									: "?")}
						</Avatar>
					</Badge>
					</MemberHoverCard>
					<Box sx={{ flexGrow: 1, minWidth: 0 }}>
						<Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5, flexWrap: "wrap", minWidth: 0 }}>
							{localPost.category && (
								<Chip
									label={CATEGORY_CONFIG[localPost.category]?.label || localPost.category}
									size="small"
									variant="outlined"
									sx={{ fontWeight: 600, fontSize: "0.6875rem", height: 20, borderRadius: 0.75, color: "text.secondary", borderColor: "divider" }}
								/>
							)}
							<Typography
								variant={compact ? "subtitle2" : "subtitle1"}
								component="h3"
								color="text.primary"
								className="post-title"
								sx={{
									lineHeight: 1.25,
									minWidth: 0,
									maxWidth: "100%",
									overflowWrap: "anywhere",
									wordBreak: "break-word",
									transition: "color 0.2s ease",
									display: (localPost.title && localPost.content && localPost.title.trim().toLowerCase() === localPost.content.trim().toLowerCase()) ? 'none' : 'block'
								}}
							>
								{localPost.title}
							</Typography>
						</Box>
						<Typography variant="caption" color="text.primary" sx={{ display: "block", overflowWrap: "anywhere" }}>
							<span
								role="button"
								tabIndex={0}
								onKeyDown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										if (localPost.authorId) navigate(`/profile/${localPost.authorId}`);
									}
								}}
								onClick={() =>
									localPost.authorId && navigate(`/profile/${localPost.authorId}`)
								}
								style={{ cursor: "pointer", display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', fontWeight: 'bold', maxWidth: '100%', overflowWrap: 'anywhere' }}
							>
								{localPost.authorName || "Unknown"}
								{localPost.authorRole === "admin" && (
									<Chip
										label="Club Exec"
										size="small"
										sx={{
											height: 20,
											fontSize: "0.65rem",
											fontWeight: "bold",
											bgcolor: "secondary.main",
											color: "secondary.contrastText",
											borderRadius: 1,
											ml: 0.5,
										}}
									/>
								)}
								{/* Streak Chip - disabled/commented out per UI content standards
								localPost.authorStreak > 0 && (
									<Chip
										label={`⚡ ${localPost.authorStreak} Streak`}
										size="small"
										sx={{
											height: 20,
											fontSize: "0.65rem",
											fontWeight: "bold",
											bgcolor: "warning.main",
											color: "#000",
											borderRadius: 1,
											ml: 0.5,
										}}
									/>
								)
								*/}
								{(hasReportedPost || localPost.reports?.some(r => String(r.reportedBy?._id || r.reportedBy) === String(currentUserId))) && (
									<Chip
										label="Reported"
										size="small"
										variant="outlined"
										color="warning"
										sx={{ height: 20, fontSize: "0.65rem", borderRadius: 1, ml: 0.5 }}
									/>
								)}
								{/* Synthetic gamification chips - disabled/commented out per UI content standards Section 7
								localPost.authorBadges?.includes("smash_master") && (
									<Chip 
										data-testid="badge-smash-master"
										label="Smash Master" 
										size="small" 
										icon={<span style={{ marginLeft: 4 }}>🏸</span>}
										sx={{ 
											height: 20, fontSize: '0.65rem', fontWeight: 'bold', 
											bgcolor: 'rgba(239, 68, 68, 0.15)', color: '#dc2626', 
											border: '1px solid rgba(239, 68, 68, 0.3)', ml: 0.5 
										}} 
									/>
								)
								*/}
								{/*
								localPost.authorBadges?.includes("clutch_performer") && (
									<Chip 
										data-testid="badge-clutch-performer"
										label="Clutch Performer" 
										size="small" 
										icon={<span style={{ marginLeft: 4 }}>⚡</span>}
										sx={{ 
											height: 20, fontSize: '0.65rem', fontWeight: 'bold', 
											bgcolor: 'rgba(234, 179, 8, 0.15)', color: '#ca8a04', 
											border: '1px solid rgba(234, 179, 8, 0.3)', ml: 0.5 
										}} 
									/>
								)
								*/}
								{/*
								localPost.authorBadges?.includes("community_guide") && (
									<Chip 
										data-testid="badge-community-guide"
										label="Community Guide" 
										size="small" 
										icon={<span style={{ marginLeft: 4 }}>🌟</span>}
										sx={{ 
											height: 20, fontSize: '0.65rem', fontWeight: 'bold', 
											bgcolor: 'rgba(16, 185, 129, 0.15)', color: '#059669', 
											border: '1px solid rgba(16, 185, 129, 0.3)', ml: 0.5 
										}} 
									/>
								)
								*/}
								{/* Top Contributor Badge - disabled/commented out per UI content standards
								localPost.authorBadges?.includes("top_contributor") && (
									<Chip 
										label="Top Contributor" 
										size="small" 
										icon={<span style={{ marginLeft: 4 }}>🏅</span>}
										sx={{ 
											height: 20, fontSize: '0.65rem', fontWeight: 'bold', 
											background: 'linear-gradient(45deg, #FFD700 0%, #FFA500 100%)', 
											color: '#000', ml: 0.5 
										}} 
									/>
								)
								*/}
							</span>{" "}
							• {formatTime(localPost.timestamp)}
							{renderPrivacyIcon(resolveVisibility(localPost))}
							{localPost.isEdited && (
								<Tooltip
									title={`Edited on ${formatTime(localPost.editedAt || localPost.updatedAt || localPost.timestamp)}`}
									arrow
									placement="top"
								>
									<span
										data-testid="post-edited-badge"
										style={{
											fontStyle: "italic",
											marginLeft: "6px",
											opacity: 0.7,
											cursor: "pointer",
										}}
									>
										(Edited)
									</span>
								</Tooltip>
							)}
						</Typography>
					</Box>

					{/* 3 DOTS MENU */}
					{Boolean(currentUser) && (
						<Box sx={{ flexShrink: 0 }}>
							<IconButton
								aria-label="More options"
								onClick={(e) => setAnchorEl(e.currentTarget)}
								size="small"
								sx={{ color: "text.primary", minWidth: { xs: 44, sm: "auto" }, minHeight: { xs: 44, sm: "auto" } }}
							>
								<MoreVertIcon />
							</IconButton>
							<Menu
								anchorEl={anchorEl}
								open={Boolean(anchorEl)}
								onClose={() => setAnchorEl(null)}
								// Keep the post actions (incl. Report Post) above the floating chat launcher.
								sx={{ zIndex: (theme) => theme.zIndex.modal + 100 }}
								slotProps={{
									paper: {
										elevation: 2,
										sx: { borderRadius: 2 },
									},
								}}
							>
								{String(currentUserId) === String(localPost.authorId) && (
									<MenuItem
										onClick={() => {
											openEditor();
											setAnchorEl(null);
										}}
										
									>
										<ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon>Edit Post
									</MenuItem>
								)}
								{currentUser?.role === "admin" && (
									<MenuItem
										onClick={() => {
											handleTogglePin();
											setAnchorEl(null);
										}}
										
									>
										<ListItemIcon><PushPinOutlinedIcon fontSize="small" /></ListItemIcon>{localPost.isPinned ? "Unpin Megathread" : "Pin Megathread"}
									</MenuItem>
								)}
								{(String(currentUserId) === String(localPost.authorId) || currentUser?.role === "admin") && (
									<MenuItem
										onClick={() => {
											setDeleteConfirmOpen(true);
											setAnchorEl(null);
										}}
										sx={{
											color: "error.main",
										}}
									>
										<ListItemIcon><DeleteOutlineIcon fontSize="small" /></ListItemIcon>Delete Post
									</MenuItem>
								)}
								{currentUserId && (
									<MenuItem
										onClick={() => {
											toggleBookmark();
											setAnchorEl(null);
										}}
										
									>
										<ListItemIcon><BookmarkBorderIcon fontSize="small" /></ListItemIcon>{effectiveIsBookmarked ? "Unsave Post" : "Save Post"}
									</MenuItem>
								)}
								<MenuItem
									onClick={(e) => {
										handleShare(e);
										setAnchorEl(null);
									}}
									
								>
									<ListItemIcon><ShareOutlinedIcon fontSize="small" /></ListItemIcon>Share Post
								</MenuItem>
								{String(currentUserId) !== String(localPost.authorId) && (
									<MenuItem
										onClick={() => {
											setIsReportDialogOpen(true);
											setAnchorEl(null);
										}}
										sx={{
											color: "error.main",
										}}
									>
										<ListItemIcon><OutlinedFlagIcon fontSize="small" /></ListItemIcon>Report Post
									</MenuItem>
								)}
								</Menu>
						</Box>
					)}
				</Box>

				{/* POST CONTENT / EDIT MODE */}
				{isEditing ? (
					<Box
						sx={{
							mb: 3,
							p: 2,
							bgcolor: "action.hover",
							borderRadius: 3,
							border: "1px dashed",
							borderColor: "divider",
						}}
					>
						<TextField
							fullWidth
							size="small"
							label="Edit Title"
							value={editTitle}
							onChange={(e) => setEditTitle(e.target.value)}
							sx={{ mb: 2, bgcolor: "background.paper" }}
						/>
						<TextField
							fullWidth
							multiline
							minRows={3}
							label="Edit Details"
							value={editContent}
							onChange={(e) => setEditContent(e.target.value)}
							error={!canSaveEdit}
							helperText={!canSaveEdit ? "Add a title or some details before saving." : undefined}
							sx={{ mb: 2, bgcolor: "background.paper" }}
						/>
						<Box sx={{ mb: 2, display: "flex", alignItems: "center", gap: 1 }}>
							<Typography variant="caption" sx={{ color: "text.secondary", fontWeight: "bold" }}>
								Audience:
							</Typography>
							<Select
								size="small"
								value={editVisibility}
								onChange={(e) => setEditVisibility(e.target.value)}
								sx={{ fontSize: "0.8rem", borderRadius: 2 }}
								inputProps={{ "aria-label": "Edit audience privacy" }}
							>
								<MenuItem value="PUBLIC">Public</MenuItem>
								<MenuItem value="FRIENDS_ONLY">Friends Only</MenuItem>
								<MenuItem value="ONLY_ME">Only Me</MenuItem>
							</Select>
						</Box>
						<Box sx={{ display: "flex", gap: 1 }}>
							<Button
								variant="contained"
								color="primary"
								onClick={handleSaveEdit}
								disabled={!canSaveEdit || isSavingEdit}
								sx={{
									fontWeight: "bold",
									borderRadius: 2,
									textTransform: "none",
								}}
							>
								Save Changes
							</Button>
							<Button
								variant="outlined"
								color="inherit"
								onClick={() => {
									setIsEditing(false);
									setEditTitle(localPost.title);
									setEditContent(localPost.content);
									setEditVisibility(resolveVisibility(localPost));
								}}
								sx={{
									fontWeight: "bold",
									borderRadius: 2,
									textTransform: "none",
								}}
							>
								Cancel
							</Button>
						</Box>
					</Box>
				) : (
					<Box 
						onDoubleClick={handleDoubleTap}
						sx={{
							position: 'relative',
							mb: 3,
							minWidth: 0,
							cursor: 'pointer',
							userSelect: 'none' // Prevent text selection on rapid double clicking
						}}
					>
						
						{/* PLAYER MATCHMAKING BANNER - ONLY on Find Partner / Rally posts */}
						{Boolean((localPost.category === 'find_partner' || localPost.category === 'meetup_rally') && localPost.playerMatchmaking && (localPost.playerMatchmaking.isEnabled || localPost.playerMatchmaking.timeWindow || (localPost.playerMatchmaking.rsvpList && localPost.playerMatchmaking.rsvpList.length > 0) || localPost.playerMatchmaking.isFilled || localPost.playerMatchmaking.preferredCourt)) && (
							<Paper
								variant="outlined"
								sx={{
									mb: 2,
									p: 2,
									borderRadius: 2.5,
									bgcolor: "action.hover",
									border: "1px solid",
									borderColor: "divider",
									boxShadow: "none",
									pointerEvents: "auto",
								}}
							>
								<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1, flexWrap: "wrap", gap: 1 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										<Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary", display: "flex", alignItems: "center", gap: 0.5 }}>
											Player Matchmaking
										</Typography>
										{localPost.playerMatchmaking?.format && (
											<Chip label={localPost.playerMatchmaking.format} size="small" sx={{ fontSize: "0.7rem", height: 20, fontWeight: "bold" }} />
										)}
										{localPost.playerMatchmaking?.skillLevelRequired && (
											<Chip label={`Level: ${localPost.playerMatchmaking.skillLevelRequired}`} size="small" variant="outlined" sx={{ fontSize: "0.7rem", height: 20 }} />
										)}
									</Box>
									<Chip
										label={localPost.playerMatchmaking?.isFilled ? "Rally full" : `Need ${Math.max(0, (localPost.playerMatchmaking?.slotsNeeded || 1) - (localPost.playerMatchmaking?.rsvpList?.filter(r => r.status === 'confirmed').length || 0))} more`}
										size="small"
										color={localPost.playerMatchmaking?.isFilled ? "default" : "success"}
										sx={{ fontWeight: "bold", fontSize: "0.72rem", height: 22 }}
									/>
								</Box>

								<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, my: 1, fontSize: "0.85rem", color: "text.secondary" }}>
									{localPost.playerMatchmaking?.preferredCourt && (
										<Typography variant="body2">
											<strong>Court:</strong> {localPost.playerMatchmaking.preferredCourt}
										</Typography>
									)}
									{localPost.playerMatchmaking?.timeWindow && (
										<Typography variant="body2">
											<strong>Time:</strong> {localPost.playerMatchmaking.timeWindow}
										</Typography>
									)}
								</Box>

								{/* RSVPs & 1-Tap Join Action */}
								{(() => {
									const rList = Array.isArray(localPost.playerMatchmaking?.rsvpList) ? localPost.playerMatchmaking.rsvpList : [];
									const confirmedAttendees = rList.filter(r => r.status === "confirmed");
									const waitlistedAttendees = rList.filter(r => r.status === "waitlist");
									const slots = localPost.playerMatchmaking?.slotsNeeded || 1;
									const isUserConfirmed = confirmedAttendees.some(r => String(r.userId) === String(currentUserId));
									const isUserWaitlisted = waitlistedAttendees.some(r => String(r.userId) === String(currentUserId));
									const userWaitlistIndex = waitlistedAttendees.findIndex(r => String(r.userId) === String(currentUserId));

									return (
										<Box sx={{ mt: 1.5, pt: 1, borderTop: "1px dashed", borderColor: "divider" }}>
											<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
												<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
													<Typography variant="caption" sx={{ fontWeight: "bold", color: "text.secondary" }}>
														Attendees ({confirmedAttendees.length}/{slots}):
													</Typography>
													{confirmedAttendees.length > 0 ? (
														<AvatarGroup max={4} sx={{ '& .MuiAvatar-root': { width: 24, height: 24, fontSize: '0.7rem' } }}>
															{confirmedAttendees.map((r, i) => (
																<Tooltip key={i} title={`${r.userName} (Confirmed)`}>
																	<Avatar src={r.avatarUrl} alt={r.userName}>{r.userName?.charAt(0)}</Avatar>
																</Tooltip>
															))}
														</AvatarGroup>
													) : (
														<Typography variant="caption" color="text.secondary" sx={{ fontStyle: "italic" }}>
															Be the first to join!
														</Typography>
													)}

													{waitlistedAttendees.length > 0 && (
														<Chip
															data-testid="waitlist-roster-chip"
															label={`Waitlist (${waitlistedAttendees.length})`}
															size="small"
															variant="outlined"
															color="warning"
															sx={{ height: 20, fontSize: "0.68rem", fontWeight: "bold" }}
														/>
													)}

													{isUserWaitlisted && (
														<Chip
															data-testid="user-waitlist-status"
															label={`In Waitlist (Position #${userWaitlistIndex + 1})`}
															size="small"
															color="warning"
															sx={{ height: 20, fontSize: "0.68rem", fontWeight: "bold" }}
														/>
													)}
												</Box>

												<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
													{currentUser && !isAuthor && (
														<Button
															size="small"
															variant={isUserConfirmed || isUserWaitlisted ? "outlined" : "contained"}
															color={isUserConfirmed ? "inherit" : isUserWaitlisted ? "warning" : "primary"}
															onClick={handleToggleRsvp}
															disabled={isRsvping}
															sx={{ borderRadius: 2, fontWeight: "bold", textTransform: "none", fontSize: "0.875rem", px: 2, minHeight: { xs: 44, sm: undefined } }}
														>
															{isUserConfirmed
																? "You're in (leave)"
																: isUserWaitlisted
																? "Leave Waitlist"
																: confirmedAttendees.length >= slots
																? "⏳ Join Waitlist"
																: "+ Join Rally (RSVP)"}
														</Button>
													)}
													{isAuthor && isUserConfirmed && (
														<Button
															size="small"
															variant="outlined"
															color="warning"
															onClick={handleToggleRsvp}
															disabled={isRsvping}
															sx={{ borderRadius: 2, fontWeight: "bold", textTransform: "none", fontSize: "0.875rem", px: 2, minHeight: { xs: 44, sm: undefined } }}
														>
															Leave Rally (Host)
														</Button>
													)}
													{isAuthor && !isUserConfirmed && (
														<Chip
															label="Host"
															size="small"
															color="primary"
															variant="outlined"
															sx={{ fontWeight: "bold", fontSize: "0.75rem", height: 24 }}
														/>
													)}
												</Box>
											</Box>
										</Box>
									);
								})()}
							</Paper>
						)}

						{/* MATCH CHALLENGE BANNER - ONLY on Challenge Match posts */}
						{Boolean(localPost.category === 'challenge_match' && localPost.challengeMatch) && (
							<Paper
								variant="outlined"
								sx={{
									mb: 2,
									p: 2,
									borderRadius: 2.5,
									bgcolor: "action.hover",
									border: "1px solid",
									borderColor: "divider",
									boxShadow: "none",
									pointerEvents: "auto",
								}}
							>
								<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1, flexWrap: "wrap", gap: 1 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										<Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary", display: "flex", alignItems: "center", gap: 0.5 }}>
											Match Challenge
										</Typography>
										{localPost.challengeMatch?.matchType && (
											<Chip label={localPost.challengeMatch.matchType} size="small" sx={{ fontSize: "0.7rem", height: 20, fontWeight: "bold" }} />
										)}
										{localPost.challengeMatch?.gameFormat && (
											<Chip label={localPost.challengeMatch.gameFormat} size="small" variant="outlined" sx={{ fontSize: "0.7rem", height: 20 }} />
										)}
									</Box>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										{localPost.challengeMatch?.matchStatus === 'accepted' ? (
											<Chip
												data-testid="scheduled-match-badge"
												label="Scheduled Match"
												color="primary"
												size="small"
												clickable={canViewScheduledMatch}
												onClick={(e) => {
													e.stopPropagation();
													if (canViewScheduledMatch) {
														navigate("/");
													}
												}}
												sx={{ fontWeight: "bold", fontSize: "0.72rem", height: 22, cursor: canViewScheduledMatch ? "pointer" : "default" }}
											/>
										) : (
											<Chip
												label="Open Challenge"
												size="small"
												color="warning"
												sx={{ fontWeight: "bold", fontSize: "0.72rem", height: 22 }}
											/>
										)}
									</Box>
								</Box>

								{localPost.challengeMatch?.stipulations && (
									<Typography variant="body2" sx={{ my: 0.5, fontStyle: "italic", color: "text.secondary" }}>
										<strong>Stipulations:</strong> "{localPost.challengeMatch.stipulations}"
									</Typography>
								)}

								<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 1.5, pt: 1, borderTop: "1px dashed", borderColor: "divider", flexWrap: "wrap", gap: 1 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
										<Typography variant="caption" color="text.secondary">
											{localPost.challengeMatch?.matchStatus === 'accepted'
												? `Accepted by ${localPost.challengeMatch?.acceptedBy?.map(a => a.userName).join(', ') || 'an opponent'}`
												: "Awaiting challenger response"}
										</Typography>
										{canViewScheduledMatch && (
											<Typography
												variant="caption"
												data-testid="linked-match-link"
												onClick={(e) => {
													e.stopPropagation();
													navigate("/");
												}}
												sx={{ color: "primary.main", fontWeight: "bold", cursor: "pointer", textDecoration: "underline" }}
											>
												View Scheduled Match #{String(localPost.challengeMatch.linkedMatchId).slice(-6)}
											</Typography>
										)}
									</Box>

									{currentUser && String(localPost.authorId) !== String(currentUserId) && localPost.challengeMatch?.matchStatus === 'open' && (
										<Button
											size="small"
											variant="contained"
											color="secondary"
											onClick={handleAcceptChallenge}
											disabled={isAcceptingChallenge}
											sx={{ borderRadius: 2, fontWeight: "bold", textTransform: "none", fontSize: "0.875rem", px: 2, minHeight: { xs: 44, sm: undefined } }}
										>
											Accept Challenge
										</Button>
									)}
								</Box>
							</Paper>
						)}

						{/* Q&A FORUM BANNER - ONLY on Q&A posts */}
						{Boolean(localPost.category === 'qa_forum' && localPost.qaDetails) && (
							<Paper
								variant="outlined"
								sx={{
									mb: 2,
									p: 2,
									borderRadius: 2.5,
									bgcolor: "action.hover",
									border: "1px solid",
									borderColor: localPost.qaDetails?.isResolved ? "success.main" : "divider",
									boxShadow: "none",
									pointerEvents: "auto",
								}}
							>
								<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										<Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary", display: "flex", alignItems: "center", gap: 0.5 }}>
											Badminton Q&A
										</Typography>
										{localPost.qaDetails?.subtopic && (
											<Chip label={localPost.qaDetails.subtopic} size="small" variant="outlined" sx={{ fontSize: "0.7rem", height: 20 }} />
										)}
									</Box>
									{localPost.qaDetails?.isResolved ? (
										<Chip
											label="Solution Accepted"
											size="small"
											color="success"
											sx={{ fontWeight: "bold", fontSize: "0.72rem", height: 22 }}
										/>
									) : (
										<Chip
											label="Needs Answer"
											size="small"
											sx={{ fontWeight: "bold", fontSize: "0.72rem", height: 22, bgcolor: "action.hover" }}
										/>
									)}
								</Box>
							</Paper>
						)}

						{/* GEAR EXCHANGE BANNER - ONLY on Gear posts */}
						{Boolean((localPost.category === 'gear_exchange' || localPost.category === 'gear_review') && localPost.gearDetails && (localPost.gearDetails.isEnabled || localPost.gearDetails.brand || localPost.gearDetails.price > 0 || localPost.gearDetails.specs?.currentString || localPost.gearDetails.specs?.weightCode)) && (
							<Paper
								variant="outlined"
								sx={{
									mb: 2,
									p: 2,
									borderRadius: 2.5,
									bgcolor: "action.hover",
									border: "1px solid",
									borderColor: "divider",
									boxShadow: "none",
									pointerEvents: "auto",
								}}
							>
								<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1, flexWrap: "wrap", gap: 1 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										<Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary", display: "flex", alignItems: "center", gap: 0.5 }}>
											{localPost.gearDetails.gearType}{localPost.gearDetails.brand ? ` • ${localPost.gearDetails.brand}` : ""}
										</Typography>
										{localPost.gearDetails.condition && (
											<Chip label={`Condition: ${localPost.gearDetails.condition}`} size="small" variant="outlined" sx={{ fontSize: "0.7rem", height: 20 }} />
										)}
									</Box>
									<Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
										{localPost.gearDetails.tradeType && (
											<Chip label={localPost.gearDetails.tradeType} size="small" sx={{ fontWeight: "bold", fontSize: "0.72rem", height: 22 }} />
										)}
										{localPost.gearDetails.price > 0 && (
											<Chip label={"$" + localPost.gearDetails.price} size="small" color="primary" sx={{ fontWeight: "bold", fontSize: "0.72rem", height: 22 }} />
										)}
									</Box>
								</Box>

								{localPost.gearDetails.specs && (localPost.gearDetails.specs.weightCode || localPost.gearDetails.specs.gripSize || localPost.gearDetails.specs.balancePoint || localPost.gearDetails.specs.currentString) && (
									<Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.8, mt: 1 }}>
										{localPost.gearDetails.specs.weightCode && <Chip label={localPost.gearDetails.specs.weightCode} size="small" sx={{ height: 20, fontSize: "0.7rem" }} />}
										{localPost.gearDetails.specs.gripSize && <Chip label={localPost.gearDetails.specs.gripSize} size="small" sx={{ height: 20, fontSize: "0.7rem" }} />}
										{localPost.gearDetails.specs.balancePoint && <Chip label={localPost.gearDetails.specs.balancePoint} size="small" sx={{ height: 20, fontSize: "0.7rem" }} />}
										{localPost.gearDetails.specs.currentString && <Chip label={`String: ${localPost.gearDetails.specs.currentString}`} size="small" sx={{ height: 20, fontSize: "0.7rem" }} />}
									</Box>
								)}
							</Paper>
						)}

						{/* MATCH SCORECARD BANNER - ONLY on Match Result posts */}
						{Boolean(localPost.category === 'match_result' && localPost.matchDetails && (localPost.matchDetails.score || localPost.matchDetails.partner || (localPost.matchDetails.opponents && (Array.isArray(localPost.matchDetails.opponents) ? localPost.matchDetails.opponents.length > 0 : Boolean(localPost.matchDetails.opponents))) || localPost.matchDetails.court || localPost.matchDetails.winner)) && (
							<Paper
								variant="outlined"
								sx={{
									mb: 2,
									p: 2,
									borderRadius: 2.5,
									bgcolor: "action.hover",
									border: "1px solid",
									borderColor: "divider",
									boxShadow: "none",
									pointerEvents: "auto",
								}}
							>
								<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1, flexWrap: "wrap", gap: 1 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										<Typography variant="subtitle2" sx={{ fontWeight: "900", color: "primary.main", display: "flex", alignItems: "center", gap: 0.5 }}>
											Match Scorecard
										</Typography>
										{localPost.matchDetails.court && (
											<Chip label={`Court: ${localPost.matchDetails.court}`} size="small" variant="outlined" sx={{ fontSize: "0.7rem", height: 20 }} />
										)}
									</Box>
									{localPost.matchDetails.winner && (
										<Chip
											label={`Winner: ${localPost.matchDetails.winner}`}
											size="small"
											color="success"
											sx={{ fontWeight: "bold", fontSize: "0.7rem", height: 20 }}
										/>
									)}
								</Box>

								{localPost.matchDetails.score && (
									<Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1, py: 0.5, px: 1, bgcolor: "background.paper", borderRadius: 1.5, border: "1px dashed", borderColor: "divider" }}>
										<Typography variant="body2" sx={{ fontWeight: 600, color: "text.secondary" }}>
											Final Score:
										</Typography>
										<Typography variant="body1" sx={{ fontWeight: "900", letterSpacing: "1px", color: "text.primary" }}>
											{localPost.matchDetails.score}
										</Typography>
									</Box>
								)}

								<Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, fontSize: "0.85rem" }}>
									<Typography variant="body2" color="text.secondary">
										<strong>Team / Partner:</strong> {localPost.matchDetails.partner ? `${localPost.authorName || "Player"} & ${localPost.matchDetails.partner}` : (localPost.authorName || "Player")}
									</Typography>
									{localPost.matchDetails.opponents && (Array.isArray(localPost.matchDetails.opponents) ? localPost.matchDetails.opponents.length > 0 : Boolean(localPost.matchDetails.opponents)) && (
										<Typography variant="body2" color="text.secondary">
											<strong>Opponents:</strong> {Array.isArray(localPost.matchDetails.opponents) ? localPost.matchDetails.opponents.join(", ") : localPost.matchDetails.opponents}
										</Typography>
									)}
								</Box>
							</Paper>
						)}

						<Typography
							variant="body1"
							color="text.primary"
							sx={{
								whiteSpace: "pre-wrap",
								overflowWrap: "anywhere",
								wordBreak: "break-word",
								pointerEvents: 'none',
								lineHeight: 1.6,
								fontSize: '1rem',
								mb: localPost.tags?.length ? 2 : 0, 
								...(compact ? { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {}) 
							}}
						>
							{localPost.sharedThought || localPost.content}
						</Typography>

						{/* QUOTE PREVIEW CARD ON REPOSTS */}
						{Boolean(localPost.originalPost || localPost.originalPostId) && (
							localPost.originalPost ? (
								<Paper
									variant="outlined"
									data-testid="post-quote-card"
									role="button"
									tabIndex={0}
									onClick={(e) => {
										e.stopPropagation();
										const origId = localPost.originalPost?._id || localPost.originalPostId;
										if (origId) {
											const targetEl = document.getElementById(`post-${origId}`);
											if (targetEl) targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
											else navigate(`/post/${origId}`);
										}
									}}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											const origId = localPost.originalPost?._id || localPost.originalPostId;
											if (origId) {
												const targetEl = document.getElementById(`post-${origId}`);
												if (targetEl) targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
												else navigate(`/post/${origId}`);
											}
										}
									}}
									sx={{
										mt: 1.5,
										mb: 1.5,
										p: 1.5,
										borderRadius: 2.5,
										bgcolor: "action.hover",
										borderColor: "divider",
										cursor: "pointer",
										transition: "all 0.2s ease",
										"&:hover": {
											borderColor: "primary.main",
											bgcolor: "action.selected",
										},
									}}
								>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
										<Avatar
											src={localPost.originalPost?.authorPic}
											alt={localPost.originalPost?.authorName || "Original author"}
											sx={{ width: 26, height: 26, bgcolor: "secondary.main", fontSize: "0.75rem" }}
										>
											{!localPost.originalPost?.authorPic && (localPost.originalPost?.authorName?.charAt(0).toUpperCase() || "A")}
										</Avatar>
										<Box>
											<Typography variant="subtitle2" fontWeight="bold" sx={{ fontSize: "0.82rem", lineHeight: 1.2 }}>
												{localPost.originalPost?.authorName || "Club Member"}
											</Typography>
											{localPost.originalPost?.category && (
												<Typography variant="caption" color="text.secondary" sx={{ fontSize: "0.7rem" }}>
													• {CATEGORY_CONFIG[localPost.originalPost.category]?.label || localPost.originalPost.category}
												</Typography>
											)}
										</Box>
									</Box>

									{localPost.originalPost?.title && (
										<Typography variant="body2" fontWeight="bold" sx={{ mb: 0.5, fontSize: "0.9rem", overflowWrap: "anywhere" }}>
											{localPost.originalPost.title}
										</Typography>
									)}

									<Box sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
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
												fontSize: "0.82rem",
												lineHeight: 1.5,
											}}
										>
											{localPost.originalPost?.content}
										</Typography>
										{(localPost.originalPost?.imageUrls?.[0] || localPost.originalPost?.imageUrl || localPost.originalPost?.mediaUrls?.[0]) && (
											<Box
												component="img"
												src={localPost.originalPost?.imageUrls?.[0] || localPost.originalPost?.imageUrl || localPost.originalPost?.mediaUrls?.[0]}
												alt="Original post thumbnail"
												sx={{
													width: 56,
													height: 56,
													borderRadius: 1.5,
													objectFit: "cover",
													flexShrink: 0,
												}}
											/>
										)}
									</Box>
								</Paper>
							) : (
								<Paper
									variant="outlined"
									data-testid="post-quote-card"
									onClick={(e) => e.stopPropagation()}
									sx={{
										mt: 1.5,
										mb: 1.5,
										p: 1.5,
										borderRadius: 2.5,
										bgcolor: "action.hover",
										borderColor: "divider",
										cursor: "default",
									}}
								>
									<Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic", fontSize: "0.82rem" }}>
										Original post is no longer available.
									</Typography>
								</Paper>
							)
						)}

                        {localPost.tags && localPost.tags.length > 0 && (
                            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mb: 1, pointerEvents: 'none' }}>
                                {localPost.tags.map(tag => (
                                    <Chip 
                                        key={tag} 
                                        label={tag} 
                                        size="small" 
                                        sx={{ 
                                            fontSize: '0.7rem', 
                                            fontWeight: 'bold', 
                                            color: 'primary.main', 
                                            bgcolor: 'action.selected' 
                                        }} 
                                    />
                                ))}
                            </Box>
                        )}

						{/* Video Media Player */}
						{Boolean(localPost.videoUrl) && (
							<Box
								data-testid="post-video-container"
								sx={{
									mt: 2,
									borderRadius: 3,
									overflow: "hidden",
									maxHeight: 460,
									bgcolor: "black",
									display: "flex",
									justifyContent: "center",
									alignItems: "center",
								}}
							>
								<video
									src={localPost.videoUrl}
									poster={localPost.videoThumbnail || undefined}
									controls
									playsInline
									data-testid="post-video-player"
									style={{ width: "100%", maxHeight: 460, borderRadius: 12 }}
								>
									<track kind="captions" />
									Your browser does not support the video tag.
								</video>
							</Box>
						)}

						{/* Audio Media Player */}
						{Boolean(localPost.audioUrl) && (
							<Box
								data-testid="post-audio-container"
								sx={{
									mt: 2,
									p: 1.5,
									borderRadius: 3,
									bgcolor: "action.hover",
									display: "flex",
									alignItems: "center",
									gap: 1.5,
								}}
							>
								<audio
									src={localPost.audioUrl}
									controls
									data-testid="post-audio-player"
									style={{ width: "100%", height: 38 }}
								>
									<track kind="captions" />
									Your browser does not support the audio element.
								</audio>
							</Box>
						)}

						{/* Link Preview Cards */}
						{Boolean(
							(Array.isArray(localPost.linkPreviews) && localPost.linkPreviews.length > 0) ||
							localPost.linkPreview
						) && (
							<Box data-testid="post-link-previews" sx={{ mt: 2, minWidth: 0, maxWidth: "100%" }}>
								{Array.isArray(localPost.linkPreviews) && localPost.linkPreviews.length > 0
									? localPost.linkPreviews.map((lp, idx) => (
											<LinkPreviewCard key={lp?.url || idx} preview={lp} sx={{ mb: 1 }} />
										))
									: localPost.linkPreview && <LinkPreviewCard preview={localPost.linkPreview} />}
							</Box>
						)}

						{images.length === 1 && (
							<Box 
								data-testid="collage-grid-1"
								role="button"
								tabIndex={0}
								aria-label="View post image in fullscreen preview"
								onClick={() => { setActiveLightboxIndex(0); setIsLightboxOpen(true); }}
								onKeyDown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										setActiveLightboxIndex(0);
										setIsLightboxOpen(true);
									}
								}}
								sx={{ 
									mt: 2, borderRadius: 3, overflow: "hidden", maxHeight: 420, 
									cursor: "pointer", position: "relative",
									'&:hover img': { transform: 'scale(1.02)' }
								}}
							>
								<img 
									src={images[0]} 
									alt="Post attachment" 
									style={{ width: "100%", height: "100%", maxHeight: 420, objectFit: "cover", transition: "transform 0.3s ease" }} 
								/>
							</Box>
						)}

						{images.length === 2 && (
							<Box 
								data-testid="collage-grid-2"
								sx={{ 
									mt: 2, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, 
									borderRadius: 3, overflow: "hidden", height: { xs: 200, sm: 260 } 
								}}
							>
								{images.slice(0, 2).map((url, i) => (
									<Box 
										key={i}
										role="button"
										tabIndex={0}
										aria-label={`View post image ${i + 1} in fullscreen preview`}
										onClick={() => { setActiveLightboxIndex(i); setIsLightboxOpen(true); }}
										onKeyDown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												setActiveLightboxIndex(i);
												setIsLightboxOpen(true);
											}
										}}
										sx={{ width: '100%', height: '100%', overflow: 'hidden', cursor: 'pointer', position: 'relative', '&:hover img': { transform: 'scale(1.03)' } }}
									>
										<img src={url} alt={`Post attachment ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s ease' }} />
									</Box>
								))}
							</Box>
						)}

						{images.length === 3 && (
							<Box 
								data-testid="collage-grid-3"
								sx={{ 
									mt: 2, display: 'grid', gridTemplateColumns: '2fr 1fr', gridTemplateRows: '1fr 1fr', gap: 1, 
									borderRadius: 3, overflow: "hidden", height: { xs: 220, sm: 300 } 
								}}
							>
								<Box 
									role="button"
									tabIndex={0}
									aria-label="View post image 1 in fullscreen preview"
									onClick={() => { setActiveLightboxIndex(0); setIsLightboxOpen(true); }}
									onKeyDown={(e) => {
										if (e.key === 'Enter' || e.key === ' ') {
											e.preventDefault();
											setActiveLightboxIndex(0);
											setIsLightboxOpen(true);
										}
									}}
									sx={{ gridRow: 'span 2', width: '100%', height: '100%', overflow: 'hidden', cursor: 'pointer', '&:hover img': { transform: 'scale(1.03)' } }}
								>
									<img src={images[0]} alt="Post attachment 1" style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s ease' }} />
								</Box>
								{images.slice(1, 3).map((url, i) => (
									<Box 
										key={i + 1}
										role="button"
										tabIndex={0}
										aria-label={`View post image ${i + 2} in fullscreen preview`}
										onClick={() => { setActiveLightboxIndex(i + 1); setIsLightboxOpen(true); }}
										onKeyDown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												setActiveLightboxIndex(i + 1);
												setIsLightboxOpen(true);
											}
										}}
										sx={{ width: '100%', height: '100%', overflow: 'hidden', cursor: 'pointer', '&:hover img': { transform: 'scale(1.03)' } }}
									>
										<img src={url} alt={`Post attachment ${i + 2}`} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s ease' }} />
									</Box>
								))}
							</Box>
						)}

						{images.length >= 4 && (
							<Box 
								data-testid="collage-grid-4"
								sx={{ 
									mt: 2, display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: 1, 
									borderRadius: 3, overflow: "hidden", height: { xs: 240, sm: 320 } 
								}}
							>
								{images.slice(0, 4).map((url, i) => {
									const isFourth = i === 3;
									const extraCount = images.length - 4;
									return (
										<Box 
											key={i}
											role="button"
											tabIndex={0}
											aria-label={`View post image ${i + 1} in fullscreen preview`}
											onClick={() => { setActiveLightboxIndex(i); setIsLightboxOpen(true); }}
											onKeyDown={(e) => {
												if (e.key === 'Enter' || e.key === ' ') {
													e.preventDefault();
													setActiveLightboxIndex(i);
													setIsLightboxOpen(true);
												}
											}}
											sx={{ width: '100%', height: '100%', overflow: 'hidden', cursor: 'pointer', position: 'relative', '&:hover img': { transform: 'scale(1.03)' } }}
										>
											<img src={url} alt={`Post attachment ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s ease' }} />
											{isFourth && extraCount > 0 && (
												<Box 
													sx={{ 
														position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, 
														bgcolor: 'rgba(0, 0, 0, 0.6)',
														display: 'flex', alignItems: 'center', justifyContent: 'center',
														color: 'white', fontWeight: 900, fontSize: '1.4rem' 
													}}
												>
													+{extraCount} more
												</Box>
											)}
										</Box>
									);
								})}
							</Box>
						)}

						{images.length > 0 && (
							<MediaLightbox
								open={isLightboxOpen}
								onClose={() => setIsLightboxOpen(false)}
								images={images}
								initialIndex={activeLightboxIndex}
								title={localPost.title}
								authorName={localPost.authorName}
								authorPic={localPost.authorPic}
							/>
						)}

						{/* Animated Heart Overlay */}
						{showHeart && (
							<Box
								sx={{
									position: 'absolute',
									top: '50%',
									left: '50%',
									transform: 'translate(-50%, -50%)',
									color: 'secondary.main',
									animation: 'popAndFade 1s ease-out forwards',
									pointerEvents: 'none',
									zIndex: 10,
									display: 'flex',
									justifyContent: 'center',
									alignItems: 'center'
								}}
							>
								<FacebookReactionIcon emoji="❤️" size={88} />
							</Box>
						)}
					</Box>
				)}

				{/* STATS (Facebook-style Reactions, Comments & Shares Summary) */}
				{(totalReactionsCount > 0 || totalCommentsCount > 0 || (Number(localPost.shareCount) || 0) > 0) && (
					<Box
						sx={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							px: 0,
							mb: 1,
						}}
					>
						{/* Facebook-style Reactions Cluster & Single Total Number */}
						{totalReactionsCount > 0 ? (
							<Box
								role="button"
								tabIndex={0}
								data-testid="view-reactions-btn"
								aria-label={`View ${totalReactionsCount} reactions`}
								onClick={(e) =>
									openLikes(
										e,
										"Post Reactions",
										[],
										effectiveReactions,
										"all",
										{ type: "post" }
									)
								}
								onKeyDown={(e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										openLikes(
											e,
											"Post Reactions",
											[],
											effectiveReactions,
											"all",
											{ type: "post" }
										);
									}
								}}
								sx={{
									display: "inline-flex",
									alignItems: "center",
									gap: 0.75,
									cursor: "pointer",
									py: 0.3,
									pl: 0,
									pr: 0.5,
									borderRadius: 4,
									userSelect: "none",
									"&:hover": {
										"& .reaction-count-total": {
											textDecoration: "underline",
										},
									},
								}}
							>
								{/* Overlapping distinct Facebook-style reaction badges */}
								<Box sx={{ display: "inline-flex", alignItems: "center" }}>
									{distinctReactionEmojis.slice(0, 3).map((rawEmoji, index) => {
										const emoji = normalizeReactionEmoji(rawEmoji);
										return (
											<Box
												key={`${emoji}-${index}`}
												component="span"
												onClick={(e) => {
													e.stopPropagation();
													const tab =
														emoji === "❤️"
															? "love"
															: emoji === "😂"
															? "haha"
															: emoji === "😮"
															? "wow"
															: emoji === "😢"
															? "sad"
															: emoji === "😡"
															? "angry"
															: "like";
													openLikes(
														e,
														"Post Reactions",
														[],
														effectiveReactions,
														tab,
														{ type: "post" }
													);
												}}
												sx={{
													display: "inline-flex",
													alignItems: "center",
													justifyContent: "center",
													position: "relative",
													borderRadius: "50%",
													border: 2, borderColor: "background.paper",
													ml: index > 0 ? "-6px" : 0,
													zIndex: 3 - index,
																										transition: "transform 0.15s ease",
													"&:hover": {
														transform: "translateY(-2px)",
														zIndex: 10,
													},
												}}
											>
												<FacebookReactionIcon emoji={emoji} size={18} />
											</Box>
										);
									})}
								</Box>

								{/* Only a single number total for those reactions */}
								<Typography
									className="reaction-count-total"
									variant="body2"
									color="text.secondary"
									sx={{
										fontSize: "0.85rem",
										fontWeight: 600,
										lineHeight: 1,
									}}
								>
									{totalReactionsCount}
								</Typography>
							</Box>
						) : (
							<Box />
						)}

						{/* COMMENTS & SHARES COUNTS */}
						<Box sx={{ display: "inline-flex", alignItems: "center", gap: 1.5 }}>
							{totalCommentsCount > 0 && (
								<Typography
									role="button"
									aria-label="View comments"
									tabIndex={0}
									variant="body2"
									color="text.secondary"
									sx={{
										cursor: "pointer",
										fontSize: "0.85rem",
										fontWeight: 500,
										"&:hover": { textDecoration: "underline" },
									}}
									onClick={handleToggleComments}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											handleToggleComments();
										}
									}}
								>
									{totalCommentsCount}{" "}
									{totalCommentsCount === 1 ? "comment" : "comments"}
								</Typography>
							)}
							{(Number(localPost.shareCount) || 0) > 0 && (
								<Typography
									data-testid="post-share-count"
									variant="body2"
									color="text.secondary"
									sx={{
										fontSize: "0.85rem",
										fontWeight: 500,
									}}
								>
									{Number(localPost.shareCount)}{" "}
									{Number(localPost.shareCount) === 1 ? "share" : "shares"}
								</Typography>
							)}
						</Box>
					</Box>
				)}

				<Divider sx={{ mb: 1 }} />

				{/* ACTION BAR */}
				<CardActions
					sx={{
						p: 0,
						justifyContent: "space-between",
						color: "text.primary",
					}}
				>
					<Box 
						ref={reactionBoxRef}
						onMouseEnter={handleReactionBoxMouseEnter} 
						onMouseLeave={handleReactionBoxMouseLeave}
						onTouchStart={() => {
							touchTimer.current = setTimeout(() => setShowReactions(true), 380);
						}}
						onTouchMove={() => {
							if (touchTimer.current) {
								clearTimeout(touchTimer.current);
								touchTimer.current = null;
							}
						}}
						onTouchEnd={() => {
							if (touchTimer.current) {
								clearTimeout(touchTimer.current);
								touchTimer.current = null;
							}
						}}
						sx={{ position: 'relative', flex: 1, display: 'flex' }}
					>
						{/* Floating Reaction Bar with Framer Motion Spring Pop-up & Hover Scaling */}
						<AnimatePresence>
							{showReactions && (
								<motion.div
									initial={{ opacity: 0, scale: 0.85, y: 6 }}
									animate={{ opacity: 1, scale: 1, y: -6 }}
									exit={{ opacity: 0, scale: 0.85, y: 6 }}
									transition={{ type: "spring", stiffness: 450, damping: 28 }}
									style={{ position: "absolute", bottom: "100%", left: 0, zIndex: 120, marginBottom: 6 }}
								>
									<ReactionDock
										data-testid="reactions-dock"
										reactions={localPost.reactions}
										userReaction={currentUserReaction}
										items={FACEBOOK_REACTIONS}
										showCounts={false}
										compact
										onMouseEnter={() => {
											if (leaveTimer.current) {
												clearTimeout(leaveTimer.current);
												leaveTimer.current = null;
											}
										}}
										onMouseLeave={handleReactionBoxMouseLeave}
										onReact={(emoji) => {
											if (hoverTimer.current) clearTimeout(hoverTimer.current);
											if (leaveTimer.current) clearTimeout(leaveTimer.current);
											setShowReactions(false);
											handleReaction(emoji);
										}}
										sx={{
											gap: "3px",
											px: "6px",
											py: "3px",
											borderRadius: "24px",
											bgcolor: (theme) =>
												theme.palette.mode === "dark"
													? theme.palette.grey[850]
													: theme.palette.background.paper,
											
											boxShadow: 4, border: 1, borderColor: "divider",
										}}
									/>
								</motion.div>
							)}
						</AnimatePresence>

						<Button
							aria-label="React to post"
							onClick={() => {
								if (hoverTimer.current) clearTimeout(hoverTimer.current);
								if (leaveTimer.current) clearTimeout(leaveTimer.current);
								setShowReactions(false);
								if (currentUserReaction) handleReaction(currentUserReaction);
								else handleReaction('👍');
							}}
							color={currentUserReaction ? "primary" : "inherit"}
							sx={{
								...actionBtnStyle,
								...(currentUserReaction
									? { color: "primary.main" }
									: { color: "text.secondary" }),
							}}
						>
							<Box sx={{ mr: { xs: 0.5, sm: 1 }, display: "flex", alignItems: "center" }}>
								{currentUserReaction ? (
									currentUserReaction === "👍" ? (
										<>
											<ThumbUpFilled style={{ width: 19, height: 19, color: theme.palette.primary.main }} />
											<span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0,0,0,0)", opacity: 0 }}>👍</span>
										</>
									) : (
										<Typography component="span" sx={{ fontSize: "1.15rem", lineHeight: 1 }}>
											{currentUserReaction}
										</Typography>
									)
								) : (
									<ThumbUpOutline style={{ width: 19, height: 19 }} />
								)}
							</Box>
							<Box sx={{ display: "inline-block", fontSize: "0.875rem", fontWeight: currentUserReaction ? 600 : 500 }}>
								{(() => {
									if (currentUserReaction) {
										const meta = getReactionMeta(currentUserReaction);
										return meta ? meta.label : "Like";
									}
									return "Like";
								})()}
							</Box>
						</Button>
					</Box>

					{/* INLINE COMMENT ACCORDION TRIGGER */}
					<Button
						onClick={handleToggleComments}
						color={isCommentModalOpen ? "primary" : "inherit"}
						sx={actionBtnStyle}
					>
						<Box
							sx={{
								mr: { xs: 0.5, sm: 1 },
								display: "flex",
								alignItems: "center",
							}}
						>
							<MessageCircleIcon />
						</Box>
						<Box
							sx={{ display: "inline-block", fontSize: "0.875rem" }}
						>
							Comment{totalCommentsCount > 0 ? ` (${totalCommentsCount})` : ""}
						</Box>
					</Button>

					{/* SHARE BUTTON */}
					<Button
						onClick={handleShare}
						color="inherit"
						sx={actionBtnStyle}
					>
						<Box
							sx={{
								mr: { xs: 0.5, sm: 1 },
								display: "flex",
								alignItems: "center",
							}}
						>
							<ShareIcon />
						</Box>
						<Box
							sx={{ display: "inline-block", fontSize: "0.875rem" }}
						>
							Share
						</Box>
					</Button>
				</CardActions>
			</Paper>

			{/* MODALS */}
			{(() => {
				let liveList = likesModal.list;
				let liveReactions = likesModal.reactions;
				if (likesModal.open && likesModal.target) {
					if (likesModal.target.type === "post") {
						liveList = [];
						liveReactions = effectiveReactions;
					} else if (likesModal.target.type === "comment") {
						const c = (localPost.comments || []).find(
							(item) => item && String(item._id) === String(likesModal.target.commentId)
						);
						liveList = c?.likedByDetails || [];
						liveReactions = c?.reactions || [];
					} else if (likesModal.target.type === "reply") {
						const c = (localPost.comments || []).find(
							(item) => item && String(item._id) === String(likesModal.target.commentId)
						);
						const rp = (c?.replies || []).find(
							(item) => item && String(item._id) === String(likesModal.target.replyId)
						);
						liveList = rp?.likedByDetails || [];
						liveReactions = rp?.reactions || [];
					}
				}
				return (
					<LikesModal
						open={likesModal.open}
						title={likesModal.title}
						list={liveList}
						reactions={liveReactions}
						initialTab={likesModal.initialTab}
						onClose={() =>
							setLikesModal({ open: false, title: "", list: [], reactions: [], initialTab: "all", target: null })
						}
					/>
				);
			})()}

			{/* SHARE / REPOST MODAL */}
			<ShareModal
				open={isShareModalOpen}
				onClose={() => setIsShareModalOpen(false)}
				post={localPost}
				currentUser={currentUser}
				onShareSuccess={(data) => {
					if (
						data &&
						!data.quarantined &&
						!data.pendingReview &&
						typeof data.originalShareCount === "number" &&
						(!data.originalPostId || String(data.originalPostId) === String(localPost._id))
					) {
						setLocalPost((prev) => ({ ...prev, shareCount: data.originalShareCount }));
					}
				}}
			/>

			{/* IMPORTED POST COMMENTS INLINE */}
			<Collapse in={isCommentModalOpen}>
				<PostCommentsInline
					localPost={localPost}
					setLocalPost={(updater) => {
						setLocalPost((prev) => {
							const next = typeof updater === "function" ? updater(prev) : updater;
							if (
								next &&
								next._id &&
								Array.isArray(next.comments) &&
								(next.comments.length === 0 || hasPopulatedComments(next.comments))
							) {
								postCommentsMemoryCache.set(next._id, next.comments);
							}
							return next;
						});
					}}
					currentUser={currentUser}
					highlightId={highlightId}
					openLikes={openLikes}
					isLoading={isCommentsLoading}
					error={commentsError}
					onRetry={handleRetryComments}
				/>
			</Collapse>

			{/* REPORT POST DIALOG */}
			<Dialog
				open={isReportDialogOpen}
				onClose={() => setIsReportDialogOpen(false)}
				maxWidth="xs"
				fullWidth
				slotProps={{ paper: { sx: { borderRadius: 3, p: 1 } } }}
			>
				<DialogTitle sx={{ fontWeight: "bold", pb: 1, display: "flex", alignItems: "center", gap: 1 }}>
					Report Community Post
				</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
						Help keep our badminton community safe, fair, and welcoming. Please select the primary reason for reporting this post.
					</Typography>
					<FormControl fullWidth size="small" sx={{ mb: 2 }}>
						<Select
							value={reportReason}
							onChange={(e) => setReportReason(e.target.value)}
							sx={{ borderRadius: 2 }}
							inputProps={{ "aria-label": "Select report reason" }}
						>
							<MenuItem value="spam_advertising">Spam, advertising, or unsolicited promotion</MenuItem>
							<MenuItem value="harassment_toxicity">Harassment, hate speech, or toxic conduct</MenuItem>
							<MenuItem value="misinformation">False match score or deceptive tournament info</MenuItem>
							<MenuItem value="inappropriate_content">Inappropriate, vulgar, or offensive media</MenuItem>
							<MenuItem value="other">Other community guideline violation</MenuItem>
						</Select>
					</FormControl>
					<TextField
						fullWidth
						size="small"
						multiline
						rows={3}
						placeholder="Additional context or details (optional)..."
						value={reportDetails}
						onChange={(e) => setReportDetails(e.target.value)}
						slotProps={{ htmlInput: { "aria-label": "Additional report details" } }}
						sx={{ "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
					/>
				</DialogContent>
				<DialogActions sx={{ px: 3, pb: 2 }}>
					<Button
						onClick={() => setIsReportDialogOpen(false)}
						sx={{ borderRadius: 2, textTransform: "none", color: "text.secondary" }}
					>
						Cancel
					</Button>
					<Button
						variant="contained"
						color="error"
						onClick={handleSubmitReport}
						disabled={isSubmittingReport}
						sx={{ borderRadius: 2, textTransform: "none", fontWeight: "bold" }}
					>
						{isSubmittingReport ? "Submitting..." : "Submit Report"}
					</Button>
				</DialogActions>
			</Dialog>

			{/* IMPORTED DELETE CONFIRMATION */}
			<ConfirmDeleteDialog
				open={deleteConfirmOpen}
				onClose={() => setDeleteConfirmOpen(false)}
				onConfirm={confirmDeletePost}
				itemName="post"
			/>
		</>
	);
}
