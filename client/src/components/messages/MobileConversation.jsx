// client/src/components/messages/MobileConversation.jsx
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
	Avatar,
	Badge,
	Box,
	Button,
	ButtonBase,
	IconButton,
	Skeleton,
	Typography,
	useTheme,
} from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import { getOptimizedAvatar } from "../../utils/image";
import { idOf } from "../../utils/chatState";
import MessageBubble from "./MessageBubble";
import Composer from "./Composer";
import { formatLastActive, getSenderId } from "./messageUtils";

const NEAR_BOTTOM_PX = 100;

function readViewportMetrics() {
	if (typeof window === "undefined") {
		return { height: null, offsetTop: 0, isKeyboardOpen: false };
	}
	const vv = window.visualViewport;
	if (vv) {
		const height = Math.round(vv.height);
		const offsetTop = Math.max(0, Math.round(vv.offsetTop || 0));
		const isKeyboardOpen = Math.max(0, window.innerHeight - height) > 100;
		return { height, offsetTop, isKeyboardOpen };
	}
	return { height: window.innerHeight, offsetTop: 0, isKeyboardOpen: false };
}

function ConversationSkeleton() {
	return (
		<Box
			aria-label="Loading messages"
			aria-busy="true"
			sx={{
				flex: 1,
				display: "flex",
				flexDirection: "column",
				justifyContent: "flex-end",
				gap: 1.5,
				py: 1,
			}}
		>
			<Box sx={{ display: "flex", alignItems: "flex-end", gap: 1 }}>
				<Skeleton variant="circular" width={28} height={28} />
				<Skeleton variant="rounded" width="58%" height={40} sx={{ borderRadius: "18px" }} />
			</Box>
			<Box sx={{ display: "flex", justifyContent: "flex-end" }}>
				<Skeleton variant="rounded" width="46%" height={36} sx={{ borderRadius: "18px" }} />
			</Box>
			<Box sx={{ display: "flex", alignItems: "flex-end", gap: 1 }}>
				<Skeleton variant="circular" width={28} height={28} />
				<Skeleton variant="rounded" width="66%" height={48} sx={{ borderRadius: "18px" }} />
			</Box>
			<Box sx={{ display: "flex", justifyContent: "flex-end" }}>
				<Skeleton variant="rounded" width="52%" height={40} sx={{ borderRadius: "18px" }} />
			</Box>
		</Box>
	);
}

export default function MobileConversation({
	selfId,
	partner,
	partnerId,
	isOnline,
	isFriend,
	isPartnerTyping,
	messages,
	hasMore,
	hasCache,
	hasLoaded,
	isLoading,
	isLoadingMore,
	error,
	isUploadingImage,
	draftValue,
	onDraftChange,
	onSend,
	onQuickLike,
	onSelectImage,
	onRetryMessage,
	onLoadOlder,
	onRetryLoad,
	onInspectMessage,
	onOpenPhoto,
	onOpenProfile,
	onBack,
}) {
	const theme = useTheme();
	const containerRef = useRef(null);
	const listRef = useRef(null);
	const isNearBottomRef = useRef(true);
	const pinnedForPartnerRef = useRef("");
	const prependAnchorRef = useRef(null);
	const prevTrackRef = useRef({ partnerId: "", count: 0, lastId: "", firstId: "" });

	const [viewport, setViewport] = useState(readViewportMetrics);
	const [unseenState, setUnseenState] = useState({ partnerId: "", count: 0 });
	const unseenCount = unseenState.partnerId === partnerId ? unseenState.count : 0;

	const partnerName = partner?.name || "Chat";
	const isUnavailable = Boolean(partner?.unavailable);
	const typingBg = theme.palette.mode === "dark" ? theme.palette.grey[800] : theme.palette.grey[100];

	// Track visualViewport height & offsetTop for Android and iOS keyboards without window.scrollTo fighting.
	useEffect(() => {
		if (typeof window === "undefined") return undefined;
		const update = () => {
			setViewport((prev) => {
				const next = readViewportMetrics();
				if (
					prev.height === next.height &&
					prev.offsetTop === next.offsetTop &&
					prev.isKeyboardOpen === next.isKeyboardOpen
				) {
					return prev;
				}
				return next;
			});
		};

		const vv = window.visualViewport;
		if (vv) {
			vv.addEventListener("resize", update);
			vv.addEventListener("scroll", update);
		} else {
			window.addEventListener("resize", update);
		}
		update();

		return () => {
			if (vv) {
				vv.removeEventListener("resize", update);
				vv.removeEventListener("scroll", update);
			} else {
				window.removeEventListener("resize", update);
			}
		};
	}, []);

	// Keep newest message visible when the virtual keyboard shrinks the viewport while already near bottom.
	useLayoutEffect(() => {
		const el = listRef.current;
		if (el && isNearBottomRef.current) {
			el.scrollTop = el.scrollHeight;
		}
	}, [viewport.height]);

	// Move screen-reader focus to the conversation region when opening a thread without popping the keyboard.
	useEffect(() => {
		if (partnerId && containerRef.current && typeof containerRef.current.focus === "function") {
			containerRef.current.focus({ preventScroll: true });
		}
	}, [partnerId]);

	// Pin to bottom before first paint on open, preserve scroll position on prepend,
	// and auto-scroll incoming messages only when within 100px of the bottom.
	useLayoutEffect(() => {
		const el = listRef.current;
		if (!el || !partnerId) return;

		const firstId = messages.length > 0 ? String(idOf(messages[0]) || "") : "";
		const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
		const lastId = lastMsg ? String(idOf(lastMsg) || "") : "";
		const prev = prevTrackRef.current;

		// 1. Switched conversation or waiting for initial pin-to-bottom.
		if (prev.partnerId !== partnerId) {
			prependAnchorRef.current = null;
			isNearBottomRef.current = true;
			el.scrollTop = el.scrollHeight;
			pinnedForPartnerRef.current = messages.length > 0 || hasLoaded ? partnerId : "";
			prevTrackRef.current = { partnerId, count: messages.length, lastId, firstId };
			return;
		}

		// Initial data just arrived for an uncached conversation: pin synchronously before paint.
		if (pinnedForPartnerRef.current !== partnerId && (messages.length > 0 || hasLoaded)) {
			el.scrollTop = el.scrollHeight;
			isNearBottomRef.current = true;
			pinnedForPartnerRef.current = partnerId;
			prevTrackRef.current = { partnerId, count: messages.length, lastId, firstId };
			return;
		}

		// 2. Older messages were prepended at the top: preserve exact reading position.
		if (prependAnchorRef.current && messages.length > prev.count && firstId !== prev.firstId) {
			const delta = el.scrollHeight - prependAnchorRef.current.scrollHeight;
			el.scrollTop = prependAnchorRef.current.scrollTop + delta;
			prependAnchorRef.current = null;
			prevTrackRef.current = { partnerId, count: messages.length, lastId, firstId };
			return;
		}

		// 3. New message appended at the bottom.
		if (lastId && lastId !== prev.lastId) {
			const isMine = getSenderId(lastMsg) === String(selfId);
			if (isMine || isNearBottomRef.current) {
				el.scrollTop = el.scrollHeight;
				isNearBottomRef.current = true;
			} else {
				// Schedule indicator update outside layout commit to avoid cascading layout thrash.
				queueMicrotask(() => {
					setUnseenState((curr) => ({
						partnerId,
						count: curr.partnerId === partnerId ? curr.count + 1 : 1,
					}));
				});
			}
		}

		prevTrackRef.current = { partnerId, count: messages.length, lastId, firstId };
	}, [partnerId, messages, hasLoaded, selfId]);

	// Keep typing bubble visible when already near bottom.
	useLayoutEffect(() => {
		const el = listRef.current;
		if (el && isPartnerTyping && isNearBottomRef.current) {
			el.scrollTop = el.scrollHeight;
		}
	}, [isPartnerTyping]);

	const handleScroll = () => {
		const el = listRef.current;
		if (!el) return;
		const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
		const nearBottom = distanceFromBottom <= NEAR_BOTTOM_PX;
		isNearBottomRef.current = nearBottom;
		if (nearBottom && unseenCount > 0) {
			setUnseenState({ partnerId, count: 0 });
		}
	};

	const handleJumpToBottom = () => {
		const el = listRef.current;
		if (el) {
			el.scrollTop = el.scrollHeight;
		}
		isNearBottomRef.current = true;
		setUnseenState({ partnerId, count: 0 });
	};

	const handleLoadOlderClick = async () => {
		const el = listRef.current;
		if (el) {
			prependAnchorRef.current = {
				scrollHeight: el.scrollHeight,
				scrollTop: el.scrollTop,
			};
		}
		const loaded = await onLoadOlder?.();
		if (!loaded) {
			prependAnchorRef.current = null;
		}
	};

	const { lastReadIdx, lastOwnDeliveredIdx } = useMemo(() => {
		let readIdx = -1;
		let ownIdx = -1;
		for (let i = messages.length - 1; i >= 0; i -= 1) {
			const m = messages[i];
			if (getSenderId(m) !== String(selfId)) continue;
			if (ownIdx < 0 && m.status !== "sending" && m.status !== "failed") {
				ownIdx = i;
			}
			if (readIdx < 0 && m.read) {
				readIdx = i;
			}
			if (readIdx >= 0 && ownIdx >= 0) break;
		}
		return { lastReadIdx: readIdx, lastOwnDeliveredIdx: ownIdx };
	}, [messages, selfId]);

	const statusText = isPartnerTyping
		? "Typing..."
		: isUnavailable
			? "Unavailable"
			: isOnline
				? "Active now"
				: formatLastActive(partner?.lastActive);

	const statusColor = isPartnerTyping
		? "primary.main"
		: isOnline && !isUnavailable
			? "success.main"
			: "text.secondary";

	return (
		<Box
			ref={containerRef}
			tabIndex={-1}
			data-testid="mobile-conversation"
			aria-label={`Conversation with ${partnerName}`}
			sx={{
				position: "fixed",
				left: 0,
				right: 0,
				top: `${viewport.offsetTop}px`,
				height: viewport.height ? `${viewport.height}px` : "100dvh",
				display: "flex",
				flexDirection: "column",
				bgcolor: "background.paper",
				zIndex: (t) => t.zIndex.appBar + 1,
				overflow: "hidden",
				outline: "none",
			}}
		>
			{/* Conversation Header */}
			<Box
				component="header"
				sx={{
					pt: "env(safe-area-inset-top, 0px)",
					bgcolor: "background.paper",
					borderBottom: "1px solid",
					borderColor: "divider",
					flexShrink: 0,
				}}
			>
				<Box
					sx={{
						minHeight: 56,
						px: 0.5,
						display: "flex",
						alignItems: "center",
						gap: 0.5,
					}}
				>
					<IconButton
						onClick={onBack}
						aria-label="Back to conversations"
						sx={{
							width: 44,
							height: 44,
							minWidth: 44,
							minHeight: 44,
							color: "primary.main",
							flexShrink: 0,
							"&:active": { bgcolor: "action.hover" },
						}}
					>
						<ChevronLeftIcon sx={{ fontSize: 30 }} />
					</IconButton>

					{partner ? (
						<ButtonBase
							onClick={onOpenProfile}
							aria-label={`View ${partnerName}'s profile details`}
							sx={{
								flex: 1,
								minWidth: 0,
								minHeight: 44,
								px: 0.75,
								py: 0.5,
								borderRadius: 1.5,
								display: "flex",
								alignItems: "center",
								justifyContent: "flex-start",
								gap: 1.25,
								textAlign: "left",
								"&:active": { bgcolor: "action.hover" },
							}}
						>
							<Badge
								color="success"
								variant="dot"
								invisible={!isOnline || isUnavailable}
								overlap="circular"
								anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
								sx={{
									flexShrink: 0,
									"& .MuiBadge-dot": {
										width: 11,
										height: 11,
										borderRadius: "50%",
										border: "2px solid",
										borderColor: "background.paper",
									},
								}}
							>
								<Avatar
									src={getOptimizedAvatar(partner.profilePic || "", 56)}
									alt=""
									sx={{
										width: 36,
										height: 36,
										bgcolor: "primary.main",
										color: "primary.contrastText",
										fontWeight: 700,
										fontSize: "0.9375rem",
									}}
								>
									{partnerName.charAt(0).toUpperCase()}
								</Avatar>
							</Badge>

							<Box sx={{ flex: 1, minWidth: 0 }}>
								<Typography
									noWrap
									sx={{
										fontSize: "1rem",
										fontWeight: 700,
										lineHeight: 1.25,
										color: "text.primary",
									}}
								>
									{partnerName}
								</Typography>
								<Typography
									variant="caption"
									noWrap
									sx={{
										display: "block",
										color: statusColor,
										fontWeight: isPartnerTyping || (isOnline && !isUnavailable) ? 600 : 400,
									}}
								>
									{statusText}
								</Typography>
							</Box>
						</ButtonBase>
					) : (
						<Box sx={{ flex: 1, display: "flex", alignItems: "center", gap: 1.25, px: 0.75, minWidth: 0 }}>
							<Skeleton variant="circular" width={36} height={36} />
							<Box sx={{ flex: 1, minWidth: 0 }}>
								<Skeleton variant="text" width={120} height={20} />
								<Skeleton variant="text" width={72} height={14} />
							</Box>
						</Box>
					)}

					<IconButton
						onClick={onOpenProfile}
						disabled={!partner}
						aria-label="Player profile"
						sx={{
							width: 44,
							height: 44,
							minWidth: 44,
							minHeight: 44,
							color: "primary.main",
							flexShrink: 0,
							"&:active": { bgcolor: "action.hover" },
						}}
					>
						<InfoOutlinedIcon fontSize="small" />
					</IconButton>
				</Box>
			</Box>

			{/* Messages Scroll Log */}
			<Box sx={{ flex: 1, minHeight: 0, position: "relative", display: "flex", flexDirection: "column" }}>
				<Box
					ref={listRef}
					role="log"
					aria-live="polite"
					aria-relevant="additions"
					aria-label={`Messages with ${partnerName}`}
					data-testid="mobile-message-list"
					onScroll={handleScroll}
					sx={{
						flex: 1,
						minHeight: 0,
						overflowY: "auto",
						WebkitOverflowScrolling: "touch",
						overscrollBehaviorY: "contain",
						px: 1.5,
						py: 1.5,
						display: "flex",
						flexDirection: "column",
						bgcolor: "background.paper",
					}}
				>
					{isLoading && !hasCache ? (
						<ConversationSkeleton />
					) : error && !hasCache ? (
						<Box
							sx={{
								flex: 1,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								justifyContent: "center",
								textAlign: "center",
								px: 2,
								gap: 1.5,
							}}
						>
							<Typography variant="body1" fontWeight={600} color="text.primary">
								Could not load messages
							</Typography>
							<Typography variant="body2" color="text.secondary">
								Check your connection and try again.
							</Typography>
							<Button variant="outlined" onClick={onRetryLoad} sx={{ minHeight: 44, px: 3 }}>
								Retry
							</Button>
						</Box>
					) : hasLoaded && messages.length === 0 ? (
						<Box
							sx={{
								flex: 1,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								justifyContent: "center",
								textAlign: "center",
								px: 2,
								gap: 0.75,
							}}
						>
							<Avatar
								src={getOptimizedAvatar(partner?.profilePic || "", 120)}
								alt=""
								sx={{
									width: 72,
									height: 72,
									mb: 0.5,
									bgcolor: "primary.main",
									color: "primary.contrastText",
									fontSize: "1.75rem",
									fontWeight: 700,
								}}
							>
								{partnerName.charAt(0).toUpperCase()}
							</Avatar>
							<Typography variant="h6" color="text.primary">
								{partnerName}
							</Typography>
							<Typography variant="body2" color="text.secondary">
								{isFriend ? "You are friends on GMU Badminton Connect" : "Not friends yet"}
							</Typography>
							{partner?.checkInLocation ? (
								<Typography variant="body2" color="text.secondary">
									Usually plays at {partner.checkInLocation}
								</Typography>
							) : null}
							{partner?.homeUniversity ? (
								<Typography variant="body2" color="text.secondary">
									Studied at {partner.homeUniversity}
								</Typography>
							) : null}
							<Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
								Say hi to {partnerName}.
							</Typography>
						</Box>
					) : (
						<>
							{error && hasCache ? (
								<Box
									sx={{
										display: "flex",
										alignItems: "center",
										justifyContent: "center",
										gap: 1,
										mb: 1.5,
										py: 0.5,
									}}
								>
									<Typography variant="caption" color="text.secondary">
										Showing saved messages.
									</Typography>
									<Button size="small" onClick={onRetryLoad} sx={{ minHeight: 36 }}>
										Retry
									</Button>
								</Box>
							) : null}

							{!hasMore && hasLoaded && partner ? (
								<Box
									sx={{
										display: "flex",
										flexDirection: "column",
										alignItems: "center",
										textAlign: "center",
										mt: 1.5,
										mb: 3,
										gap: 0.5,
									}}
								>
									<Avatar
										src={getOptimizedAvatar(partner.profilePic || "", 120)}
										alt=""
										sx={{
											width: 64,
											height: 64,
											mb: 0.5,
											bgcolor: "primary.main",
											color: "primary.contrastText",
											fontSize: "1.5rem",
											fontWeight: 700,
										}}
									>
										{partnerName.charAt(0).toUpperCase()}
									</Avatar>
									<Typography variant="subtitle1" fontWeight={700} color="text.primary">
										{partnerName}
									</Typography>
									<Typography variant="body2" color="text.secondary">
										{isFriend ? "You are friends on GMU Badminton Connect" : "Not friends yet"}
									</Typography>
								</Box>
							) : null}

							{hasMore ? (
								<Box sx={{ display: "flex", justifyContent: "center", mb: 2 }}>
									<Button
										variant="outlined"
										size="small"
										onClick={handleLoadOlderClick}
										disabled={isLoadingMore}
										sx={{ minHeight: 44, px: 2.5, borderRadius: "9999px" }}
									>
										{isLoadingMore ? "Loading..." : "Load older messages"}
									</Button>
								</Box>
							) : null}

							<Box sx={{ mt: "auto", display: "flex", flexDirection: "column" }}>
								{messages.map((msg, idx) => {
									const senderId = getSenderId(msg);
									const isMe = senderId === String(selfId);
									const prevMsg = messages[idx - 1];
									const nextMsg = messages[idx + 1];
									const curTime = new Date(msg.timestamp || msg.createdAt || 0).getTime();
									const prevTime = prevMsg ? new Date(prevMsg.timestamp || prevMsg.createdAt || 0).getTime() : 0;
									const nextTime = nextMsg ? new Date(nextMsg.timestamp || nextMsg.createdAt || 0).getTime() : 0;

									const isPrevSame = Boolean(
										prevMsg &&
										getSenderId(prevMsg) === senderId &&
										curTime - prevTime < 5 * 60 * 1000
									);
									const isNextSame = Boolean(
										nextMsg &&
										getSenderId(nextMsg) === senderId &&
										nextTime - curTime < 5 * 60 * 1000
									);
									const showDateSeparator = !prevMsg || curTime - prevTime > 15 * 60 * 1000;

									return (
										<MessageBubble
											key={msg._id || idx}
											message={msg}
											isMe={isMe}
											isPrevSame={isPrevSame}
											isNextSame={isNextSame}
											showDateSeparator={showDateSeparator}
											isLastRead={idx === lastReadIdx}
											showSentLabel={idx === lastOwnDeliveredIdx}
											partner={partner}
											onInspect={onInspectMessage}
											onRetry={onRetryMessage}
											onOpenPhoto={onOpenPhoto}
										/>
									);
								})}

								{isPartnerTyping ? (
									<Box
										sx={{
											display: "flex",
											alignItems: "flex-end",
											gap: 1,
											mt: 0.5,
											mb: 1,
										}}
									>
										<Avatar
											src={getOptimizedAvatar(partner?.profilePic || "", 40)}
											alt=""
											sx={{ width: 28, height: 28, fontSize: "0.75rem" }}
										>
											{partnerName.charAt(0).toUpperCase()}
										</Avatar>
										<Box
											sx={{
												px: 1.75,
												py: 1,
												borderRadius: "18px 18px 18px 4px",
												bgcolor: typingBg,
												color: "text.secondary",
											}}
										>
											<Typography variant="caption" color="text.secondary">
												{partnerName.split(" ")[0]} is typing...
											</Typography>
										</Box>
									</Box>
								) : null}
							</Box>
						</>
					)}
				</Box>

				{/* Floating New message pill when scrolled up > 100px */}
				{unseenCount > 0 ? (
					<Box
						sx={{
							position: "absolute",
							left: 0,
							right: 0,
							bottom: 12,
							display: "flex",
							justifyContent: "center",
							pointerEvents: "none",
							zIndex: 2,
						}}
					>
						<Button
							variant="contained"
							size="small"
							onClick={handleJumpToBottom}
							endIcon={<KeyboardArrowDownIcon fontSize="small" />}
							aria-label={unseenCount > 1 ? "Jump to new messages" : "Jump to new message"}
							sx={{
								pointerEvents: "auto",
								minHeight: 44,
								px: 2,
								borderRadius: "9999px",
								boxShadow: 3,
								textTransform: "none",
								fontWeight: 600,
							}}
						>
							{unseenCount > 1 ? "New messages" : "New message"}
						</Button>
					</Box>
				) : null}
			</Box>

			{/* Bottom Composer */}
			<Composer
				value={draftValue}
				onChange={onDraftChange}
				onSend={onSend}
				onQuickLike={onQuickLike}
				onSelectImage={onSelectImage}
				onFocus={() => {
					if (isNearBottomRef.current && listRef.current) {
						listRef.current.scrollTop = listRef.current.scrollHeight;
					}
				}}
				isUploadingImage={isUploadingImage}
				isKeyboardOpen={viewport.isKeyboardOpen}
				unavailable={isUnavailable}
				disabled={!partner}
			/>
		</Box>
	);
}
