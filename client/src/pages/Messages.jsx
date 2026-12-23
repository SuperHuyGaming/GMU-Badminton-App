// client/src/pages/Messages.jsx
import { useState, useEffect, useRef, Fragment, useMemo, useDeferredValue, useCallback, memo } from "react";
import {
	Box, Typography, Paper, List, ListItemButton,
	ListItemAvatar, ListItemText, Avatar, TextField, OutlinedInput,
	InputAdornment, IconButton, Divider, Badge, CircularProgress,
	Dialog, DialogContent, DialogActions, Button, ButtonBase, Chip, Drawer,
	Tooltip, useTheme, useMediaQuery
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import SearchIcon from "@mui/icons-material/Search";
import SendIcon from "@mui/icons-material/Send";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import ThumbUpOutlinedIcon from "@mui/icons-material/ThumbUpOutlined";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import CloseIcon from "@mui/icons-material/Close";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import SportsTennisOutlinedIcon from "@mui/icons-material/SportsTennisOutlined";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";
import GroupAddOutlinedIcon from "@mui/icons-material/GroupAddOutlined";
import { useAuth } from "../context/AuthContext";
import apiFetch from "../utils/api";
import socket from "../utils/socket";
import chatCache from "../utils/chatCache";
import { getOptimizedAvatar } from "../utils/image";
import { idOf, notifyChatRead } from "../utils/chatState";
import { previewText } from "../components/chat/chatFormat";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import PageHeader from "../components/layout/PageHeader";
import EmptyState from "../components/EmptyState";
import MediaLightbox from "../components/MediaLightbox";
import { layout } from "../theme";
import { isComposingKey, useImeComposition } from "../utils/ime";
import useConversation from "../components/messages/useConversation";
import { PHOTO_TYPES } from "../components/messages/photoRules";
import useReconnect from "../hooks/useReconnect";
import MobileInbox from "../components/messages/MobileInbox";
import MobileConversation from "../components/messages/MobileConversation";
import LinkedText from "../components/messages/LinkedText";
import GroupChat from "../components/messages/GroupChat";
import GroupRow from "../components/messages/GroupRow";
import NewGroupDialog from "../components/messages/NewGroupDialog";
import useGroups from "../components/messages/useGroups";
import { toInboxItems } from "../components/messages/inbox";
import {
	applyMessageToInboxList,
	formatLastActive,
	formatRelativeTime,
	formatTime,
	getSenderId,
	chatText,
	isPhotoMessage,
} from "../components/messages/messageUtils";

const buildInitialInboxState = (selfId) => {
	if (!selfId) {
		return {
			userId: "",
			chats: [],
			hasCache: false,
			loaded: false,
			isLoading: false,
			error: null,
		};
	}
	const cached = chatCache.getInbox(selfId);
	return {
		userId: selfId,
		chats: cached || [],
		hasCache: cached !== null,
		loaded: false,
		isLoading: cached === null,
		error: null,
	};
};

const readSavedDesktopChat = (search, isMobileNow) => {
	if (isMobileNow) return null;
	if (search) {
		const params = new URLSearchParams(search);
		if (params.get("userId")) return null;
	}
	if (typeof window !== "undefined" && window.innerWidth < 900) return null;
	try {
		const saved = typeof localStorage !== "undefined" ? localStorage.getItem("activeChat") : null;
		return saved ? JSON.parse(saved) : null;
	} catch {
		return null;
	}
};

const ConversationRow = memo(function ConversationRow({
	chat,
	selfId,
	isSelected,
	isOnline,
	isTyping,
	onSelect,
}) {
	const friend = chat.friend || {};
	const name = friend.name || "Badminton Player";
	const hasUnread = (chat.unreadCount || 0) > 0;
	const lastTimestamp = chat.lastMessage?.timestamp || chat.lastMessage?.createdAt;

	return (
		<ListItemButton
			selected={isSelected}
			onClick={() => onSelect(friend)}
			aria-label={`Conversation with ${name}`}
			sx={{
				mb: 0.5,
				gap: 1.5,
				px: 1.5,
				py: 1,
				minHeight: 64,
				borderRadius: 2,
				transition: "background-color 0.15s ease, transform 0.12s ease",
				"&.Mui-selected": {
					bgcolor: "action.selected",
					"&:hover": { bgcolor: "action.selected" },
				},
				"&:hover": { bgcolor: "action.hover", transform: "translateY(-1px)" },
				"&:active": { transform: "scale(0.99)" },
				"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
			}}
		>
			<Badge
				color="success"
				variant="dot"
				invisible={!isOnline}
				overlap="circular"
				anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
				slotProps={{ badge: { "aria-label": isOnline ? "Online" : undefined, role: isOnline ? "img" : undefined } }}
				sx={{
					"& .MuiBadge-dot": {
						width: 12,
						height: 12,
						borderRadius: "50%",
						border: "2px solid",
						borderColor: "background.paper",
					},
				}}
			>
				<Avatar
					src={getOptimizedAvatar(friend.profilePic || "", 56)}
					alt=""
					sx={{
						width: 48,
						height: 48,
						bgcolor: "primary.main",
						color: "primary.contrastText",
						fontWeight: 700,
					}}
				>
					{name.charAt(0).toUpperCase()}
				</Avatar>
			</Badge>

			<Box sx={{ flex: 1, minWidth: 0 }}>
				<Typography
					variant="subtitle2"
					noWrap
					sx={{
						fontWeight: hasUnread ? 700 : 600,
						color: "text.primary",
					}}
				>
					{name}
				</Typography>
				{isTyping ? (
					<Typography variant="caption" sx={{ color: "primary.main", fontWeight: 600, display: "block" }}>
						typing...
					</Typography>
				) : (
					<Typography
						variant="body2"
						noWrap
						sx={{
							color: hasUnread ? "text.primary" : "text.secondary",
							fontWeight: hasUnread ? 700 : 400,
						}}
					>
						{previewText(chat, selfId)}
					</Typography>
				)}
			</Box>

			<Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "center", gap: 0.5, flexShrink: 0 }}>
				{lastTimestamp ? (
					<Typography
						variant="caption"
						sx={{
							color: hasUnread ? "primary.main" : "text.secondary",
							fontWeight: hasUnread ? 700 : 400,
							whiteSpace: "nowrap",
						}}
					>
						{formatRelativeTime(lastTimestamp)}
					</Typography>
				) : null}
				{hasUnread ? (
					<Box
						aria-label="Unread"
						sx={{
							minWidth: 20,
							height: 20,
							px: 0.75,
							borderRadius: 10,
							bgcolor: "primary.main",
							color: "primary.contrastText",
							fontSize: "0.7rem",
							fontWeight: 700,
							display: "flex",
							alignItems: "center",
							justifyContent: "center",
							lineHeight: 1,
						}}
					>
						{chat.unreadCount > 99 ? "99+" : chat.unreadCount}
					</Box>
				) : null}
			</Box>
		</ListItemButton>
	);
});

const Messages = () => {
	const { user } = useAuth();
	const location = useLocation();
	const navigate = useNavigate();
	const theme = useTheme();
	const isMobile = useMediaQuery(theme.breakpoints.down("md"));

	const selfId = String(user?.id || user?._id || "");
	const urlSearchParams = new URLSearchParams(location.search);
	const queryUserId = urlSearchParams.get("userId") || "";
	const routeTargetId = location.state?.targetUserId || queryUserId || "";
	// An open group chat lives in the URL (?group=<id>), which is also where group notifications point.
	const groupId = urlSearchParams.get("group") || "";
	const { groups, loaded: groupsLoaded, reload: reloadGroups } = useGroups(selfId);
	const [newGroupOpen, setNewGroupOpen] = useState(false);
	const [groupToOpen, setGroupToOpen] = useState("");

	const [inboxFilter, setInboxFilter] = useState("all");
	const [inboxState, setInboxState] = useState(() => buildInitialInboxState(selfId));
	const [inboxRefreshNonce, setInboxRefreshNonce] = useState(0);
	const [friendsState, setFriendsState] = useState({ userId: selfId, list: [], loaded: false, error: "" });
	const [friendsRetry, setFriendsRetry] = useState(0);

	const [activeChat, setActiveChat] = useState(() => {
		if (routeTargetId && selfId) {
			const cachedInbox = chatCache.getInbox(selfId);
			const cachedMatch = (cachedInbox || []).find((c) => idOf(c.friend) === routeTargetId)?.friend;
			if (cachedMatch) return cachedMatch;
			return null;
		}
		return readSavedDesktopChat(location.search, isMobile);
	});

	const [newMessage, setNewMessage] = useState("");
	const [onlineUsers, setOnlineUsers] = useState([]);
	const [searchQuery, setSearchQuery] = useState("");
	const deferredSearchQuery = useDeferredValue(searchQuery);
	const [searchResults, setSearchResults] = useState([]);
	const [isSearching, setIsSearching] = useState(false);
	const [typingUserIds, setTypingUserIds] = useState(() => new Set());
	const [profileDialogOpen, setProfileDialogOpen] = useState(false);
	const [profileData, setProfileData] = useState(null);
	const [profileFriendStatus, setProfileFriendStatus] = useState("none");

	const fileInputRef = useRef(null);
	const [inspectedMessage, setInspectedMessage] = useState(null);
	const [copyStatus, setCopyStatus] = useState("idle");
	const [lightboxPhoto, setLightboxPhoto] = useState(null);

	// Desktop-only viewport state (preserves desktop keyboard behavior and tests untouched)
	const [isDesktopKeyboardOpen, setIsDesktopKeyboardOpen] = useState(false);
	const [desktopVpHeight, setDesktopVpHeight] = useState(typeof window !== "undefined" ? window.innerHeight : 800);

	const messagesEndRef = useRef(null);
	const inboxScrollTopRef = useRef(0);
	const inFlightInboxMsgsRef = useRef([]);
	const isFetchingInboxRef = useRef(false);
	const inboxRequestIdRef = useRef(0);
	const activePartnerIdRef = useRef("");
	const desktopIme = useImeComposition();
	const draftSentRef = useRef(false);

	useEffect(() => {
		if (!newMessage) {
			draftSentRef.current = false;
		}
	}, [newMessage]);

	const effectiveInbox = inboxState.userId === selfId ? inboxState : buildInitialInboxState(selfId);
	const recentChats = effectiveInbox.chats;
	const friends = useMemo(
		() => (friendsState.userId === selfId ? friendsState.list : []),
		[friendsState.userId, friendsState.list, selfId]
	);
	const friendsLoaded = friendsState.userId === selfId ? friendsState.loaded : false;
	const friendsError = friendsState.userId === selfId ? friendsState.error || "" : "";
	const retryFriends = useCallback(() => {
		setFriendsState((s) => ({ ...s, error: "" }));
		setFriendsRetry((n) => n + 1);
	}, []);

	// Resolve effective active chat:
	// On mobile, URL ?userId= is the source of truth so returning to /messages never shows a stale chat.
	const effectiveActiveChat = useMemo(() => {
		// While a group is open no one-to-one chat is, so its messages aren't silently marked read.
		if (groupId) return null;
		if (isMobile) {
			if (!routeTargetId) return null;
			if (activeChat && idOf(activeChat) === routeTargetId) return activeChat;
			const fromChats = recentChats.find((c) => idOf(c.friend) === routeTargetId)?.friend;
			if (fromChats) return fromChats;
			const fromFriends = friends.find((f) => idOf(f) === routeTargetId);
			if (fromFriends) return fromFriends;
			return null;
		}
		if (routeTargetId) {
			if (activeChat && idOf(activeChat) === routeTargetId) return activeChat;
			const fromChats = recentChats.find((c) => idOf(c.friend) === routeTargetId)?.friend;
			if (fromChats) return fromChats;
			const fromFriends = friends.find((f) => idOf(f) === routeTargetId);
			if (fromFriends) return fromFriends;
		}
		return activeChat;
	}, [groupId, isMobile, routeTargetId, activeChat, recentChats, friends]);

	const activePartnerId = String(idOf(effectiveActiveChat) || (isMobile ? routeTargetId : "") || "");

	useEffect(() => {
		activePartnerIdRef.current = activePartnerId;
	}, [activePartnerId]);

	// Lock document scroll/bounce on /messages below md and restore on leave.
	useEffect(() => {
		if (!isMobile || typeof document === "undefined") return undefined;
		document.documentElement.classList.add("messages-mobile-lock");
		document.body.classList.add("messages-mobile-lock");
		return () => {
			document.documentElement.classList.remove("messages-mobile-lock");
			document.body.classList.remove("messages-mobile-lock");
		};
	}, [isMobile]);

	// Keep localStorage activeChat synced (and cleared when returning to inbox on mobile).
	useEffect(() => {
		if (isMobile && !routeTargetId) {
			localStorage.removeItem("activeChat");
			return;
		}
		if (effectiveActiveChat) {
			localStorage.setItem("activeChat", JSON.stringify(effectiveActiveChat));
		} else {
			localStorage.removeItem("activeChat");
		}
	}, [effectiveActiveChat, isMobile, routeTargetId]);

	// Synchronize URL search params / navigation state with activeChat and fetch unknown profiles.
	useEffect(() => {
		if (!user) return undefined;

		if (routeTargetId) {
			if (!queryUserId) {
				navigate(`/messages?userId=${routeTargetId}`, { replace: true, state: {} });
			}

			const found =
				(activeChat && idOf(activeChat) === routeTargetId ? activeChat : null) ||
				recentChats.find((c) => idOf(c.friend) === routeTargetId)?.friend ||
				friends.find((f) => idOf(f) === routeTargetId);

			if (found) return undefined;

			let cancelled = false;
			apiFetch(`/api/profile/${routeTargetId}`)
				.then((res) => {
					// Status 0 is a dropped connection, not a deleted account.
					if (!res || res.status === 0) return null;
					if (res.ok === false) {
						return { _id: routeTargetId, name: "Unavailable User", unavailable: true };
					}
					return res.json();
				})
				.then((data) => {
					if (cancelled) return;
					if (data && (data._id || data.id)) {
						setActiveChat(data);
					}
				})
				.catch((err) => {
					if (cancelled) return;
					if (err?.status === 404) {
						setActiveChat({ _id: routeTargetId, name: "Unavailable User", unavailable: true });
						return;
					}
					console.error("Error fetching target user", err);
				});

			return () => {
				cancelled = true;
			};
		}

		return undefined;
	}, [routeTargetId, queryUserId, user, recentChats, friends, activeChat, navigate]);

	const handleOptimisticRead = useCallback((partnerId) => {
		if (!selfId || !partnerId) return;
		setInboxState((prev) => {
			const base = prev.userId === selfId ? prev : buildInitialInboxState(selfId);
			let changed = false;
			const nextChats = base.chats.map((c) => {
				if (idOf(c.friend) === partnerId && c.unreadCount) {
					changed = true;
					return { ...c, unreadCount: 0 };
				}
				return c;
			});
			if (!changed) return prev.userId === selfId ? prev : base;
			return { ...base, chats: nextChats };
		});
	}, [selfId]);

	const handleMessageCommitted = useCallback((savedMsg) => {
		if (!selfId || !savedMsg) return;
		setInboxState((prev) => {
			const base = prev.userId === selfId ? prev : buildInitialInboxState(selfId);
			const nextChats = applyMessageToInboxList(base.chats, savedMsg, {
				selfId,
				activePartnerId: activePartnerIdRef.current,
			});
			if (nextChats === base.chats) return prev.userId === selfId ? prev : base;
			return { ...base, chats: nextChats };
		});
	}, [selfId]);

	const conversationPartner = useMemo(() => {
		if (effectiveActiveChat) return effectiveActiveChat;
		if (routeTargetId && !groupId) return { _id: routeTargetId };
		return null;
	}, [effectiveActiveChat, routeTargetId, groupId]);

	const conversation = useConversation({
		user,
		activeChat: conversationPartner,
		onOptimisticRead: handleOptimisticRead,
		onMessageCommitted: handleMessageCommitted,
	});

	const receiveSocketMessageRef = useRef(conversation.receiveSocketMessage);
	const receiveMessagesReadRef = useRef(conversation.receiveMessagesRead);
	useEffect(() => {
		receiveSocketMessageRef.current = conversation.receiveSocketMessage;
		receiveMessagesReadRef.current = conversation.receiveMessagesRead;
	}, [conversation.receiveSocketMessage, conversation.receiveMessagesRead]);

	// Fetch inbox independently (do NOT wait for friends!).
	useEffect(() => {
		if (!selfId) return undefined;
		let cancelled = false;
		const reqId = inboxRequestIdRef.current + 1;
		inboxRequestIdRef.current = reqId;
		inFlightInboxMsgsRef.current = [];
		isFetchingInboxRef.current = true;

		apiFetch(`/api/messages/recent/${selfId}`)
			.then((res) => {
				if (!res || res.ok === false) throw new Error("Could not load chats.");
				return res.json();
			})
			.then((chatsData) => {
				if (cancelled || inboxRequestIdRef.current !== reqId) return;
				const serverChats = Array.isArray(chatsData) ? chatsData : [];
				const liveDuringFetch = inFlightInboxMsgsRef.current.slice();
				isFetchingInboxRef.current = false;
				inFlightInboxMsgsRef.current = [];

				let merged = serverChats;
				for (const liveMsg of liveDuringFetch) {
					merged = applyMessageToInboxList(merged, liveMsg, {
						selfId,
						activePartnerId: activePartnerIdRef.current,
					});
				}
				// Ensure the currently open chat doesn't show stale unread count from a racing fetch.
				const openId = activePartnerIdRef.current;
				if (openId) {
					merged = merged.map((c) =>
						idOf(c.friend) === openId && c.unreadCount ? { ...c, unreadCount: 0 } : c
					);
				}

				chatCache.setInbox(selfId, merged);
				setInboxState({
					userId: selfId,
					chats: merged,
					hasCache: true,
					loaded: true,
					isLoading: false,
					error: null,
				});
			})
			.catch((err) => {
				if (cancelled || inboxRequestIdRef.current !== reqId) return;
				isFetchingInboxRef.current = false;
				inFlightInboxMsgsRef.current = [];
				console.error("Error loading recent chats:", err);

				// Keep any cached inbox rows when refresh fails.
				setInboxState((prev) => {
					const base = prev.userId === selfId ? prev : buildInitialInboxState(selfId);
					return {
						...base,
						isLoading: false,
						error: "Could not load chats.",
					};
				});
			});

		return () => {
			cancelled = true;
		};
	}, [selfId, inboxRefreshNonce]);
	useReconnect(() => setInboxRefreshNonce((n) => n + 1));

	// Fetch friends separately so chats appear immediately without waiting for friends.
	useEffect(() => {
		if (!selfId) return undefined;
		let cancelled = false;

		apiFetch(`/api/friends/${selfId}`)
			.then((res) => (res && res.ok !== false ? res.json() : Promise.reject(new Error(`friends ${res?.status}`))))
			.then((friendsData) => {
				if (cancelled) return;
				setFriendsState({
					userId: selfId,
					list: Array.isArray(friendsData?.friends) ? friendsData.friends : [],
					loaded: true,
					error: "",
				});
			})
			.catch((err) => {
				if (cancelled) return;
				console.error("Error loading friends:", err);
				// The New group form says so and offers Try again, instead of "you have no friends".
				setFriendsState((s) => ({ ...s, userId: selfId, error: "Couldn't load your friends." }));
			});

		return () => {
			cancelled = true;
		};
	}, [selfId, friendsRetry]);

	// Single socket subscription for Messages (exact 1 privateMessage listener even under StrictMode).
	useEffect(() => {
		if (!user || !selfId) return undefined;

		const seenMessageIds = new Set();
		const handlePrivateMessage = (msg) => {
			if (!msg || !msg.sender || !msg.receiver) return;
			const msgId = idOf(msg);
			if (msgId) {
				if (seenMessageIds.has(msgId)) return;
				seenMessageIds.add(msgId);
			}

			const isMine = idOf(msg.sender) === selfId;
			const otherUser = isMine ? msg.receiver : msg.sender;
			const otherId = idOf(otherUser);
			const isActive = Boolean(activePartnerIdRef.current) && activePartnerIdRef.current === otherId;

			if (isActive) {
				receiveSocketMessageRef.current?.(msg);

				if (!isMine && otherId) {
					Promise.resolve(apiFetch(`/api/messages/read/${selfId}/${otherId}`, { method: "PUT" }))
						.then(() => {
							chatCache.applyRead(selfId, otherId, { by: "self" });
							notifyChatRead(otherId);
						})
						.catch(console.error);
				}
			}

			if (isFetchingInboxRef.current) {
				inFlightInboxMsgsRef.current.push(msg);
			}

			chatCache.applyMessage(selfId, msg, { isActive });

			setInboxState((prev) => {
				const base = prev.userId === selfId ? prev : buildInitialInboxState(selfId);
				const nextChats = applyMessageToInboxList(base.chats, msg, {
					selfId,
					activePartnerId: activePartnerIdRef.current,
				});
				if (nextChats === base.chats) return prev.userId === selfId ? prev : base;
				return { ...base, chats: nextChats };
			});
		};

		const handleOnlineUsers = (users) => setOnlineUsers(users);

		const handleTyping = ({ senderId }) => {
			setTypingUserIds((prev) => new Set(prev).add(senderId));
		};

		const handleStopTyping = ({ senderId }) => {
			setTypingUserIds((prev) => {
				const next = new Set(prev);
				next.delete(senderId);
				return next;
			});
		};

		const handleMessagesRead = ({ readerId }) => {
			receiveMessagesReadRef.current?.(readerId);
		};

		socket.on("privateMessage", handlePrivateMessage);
		socket.on("onlineUsersUpdate", handleOnlineUsers);
		socket.on("typing", handleTyping);
		socket.on("stopTyping", handleStopTyping);
		socket.on("messagesRead", handleMessagesRead);

		return () => {
			socket.off("privateMessage", handlePrivateMessage);
			socket.off("onlineUsersUpdate", handleOnlineUsers);
			socket.off("typing", handleTyping);
			socket.off("stopTyping", handleStopTyping);
			socket.off("messagesRead", handleMessagesRead);
		};
	}, [user, selfId]);

	// Desktop-only scroll-to-bottom & visualViewport behavior (untouched on md+; mobile handles its own).
	useEffect(() => {
		if (isMobile) return;
		if (!conversation.isLoadingMore) {
			messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
		}
	}, [isMobile, conversation.messages, typingUserIds, conversation.isLoadingMore]);

	useEffect(() => {
		if (isMobile) return undefined;
		const handleResize = () => {
			if (typeof window !== "undefined" && window.visualViewport) {
				const curHeight = window.visualViewport.height;
				setDesktopVpHeight(curHeight);
				const keyboardOffset = Math.max(0, window.innerHeight - curHeight);
				setIsDesktopKeyboardOpen(keyboardOffset > 80);
			} else if (typeof window !== "undefined") {
				setDesktopVpHeight(window.innerHeight);
				setIsDesktopKeyboardOpen(false);
			}
			if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
				try {
					window.scrollTo(0, 0);
				} catch {
					// Ignore in headless/mock environments
				}
			}
		};

		if (typeof window !== "undefined" && window.visualViewport) {
			window.visualViewport.addEventListener("resize", handleResize);
			window.visualViewport.addEventListener("scroll", handleResize);
		} else if (typeof window !== "undefined") {
			window.addEventListener("resize", handleResize);
		}

		handleResize();

		return () => {
			if (typeof window !== "undefined" && window.visualViewport) {
				window.visualViewport.removeEventListener("resize", handleResize);
				window.visualViewport.removeEventListener("scroll", handleResize);
			} else if (typeof window !== "undefined") {
				window.removeEventListener("resize", handleResize);
			}
		};
	}, [isMobile]);

	useEffect(() => {
		if (isMobile) return undefined;
		if (isDesktopKeyboardOpen) {
			const timer = setTimeout(() => {
				messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
			}, 120);
			return () => clearTimeout(timer);
		}
		return undefined;
	}, [isMobile, isDesktopKeyboardOpen, desktopVpHeight]);

	const onlineUserSet = useMemo(() => {
		if (!Array.isArray(onlineUsers)) return new Set();
		return new Set(onlineUsers.map((u) => String(typeof u === "string" ? u : idOf(u))));
	}, [onlineUsers]);

	const recentChatIdSet = useMemo(() => {
		const set = new Set();
		(recentChats || []).forEach((c) => {
			const fid = idOf(c?.friend);
			if (fid) set.add(String(fid));
		});
		return set;
	}, [recentChats]);

	const friendIdSet = useMemo(() => {
		const set = new Set();
		(friends || []).forEach((f) => {
			const fid = idOf(f);
			if (fid) set.add(String(fid));
		});
		return set;
	}, [friends]);

	const onlineFriends = useMemo(() => {
		if (onlineUserSet.size === 0) return [];
		const map = new Map();

		(friends || []).forEach((f) => {
			const fid = idOf(f);
			if (fid && fid !== selfId && onlineUserSet.has(fid)) {
				map.set(fid, f);
			}
		});

		(recentChats || []).forEach((c) => {
			if (c?.friend) {
				const fid = idOf(c.friend);
				if (fid && fid !== selfId && onlineUserSet.has(fid) && !map.has(fid)) {
					map.set(fid, c.friend);
				}
			}
		});

		return Array.from(map.values());
	}, [friends, recentChats, onlineUserSet, selfId]);

	const unreadChatsCount = useMemo(() => {
		return (recentChats || []).filter((c) => (c.unreadCount || 0) > 0).length + groups.filter((g) => g.unread > 0).length;
	}, [recentChats, groups]);

	const displayedRecentChats = useMemo(() => {
		const q = deferredSearchQuery.trim().toLowerCase();
		if (q) {
			return (recentChats || []).filter((c) =>
				(c.friend?.name || "").toLowerCase().includes(q)
			);
		}
		if (inboxFilter === "unread") {
			return (recentChats || []).filter(
				(c) => (c.unreadCount || 0) > 0 || (!isMobile && effectiveActiveChat && idOf(c.friend) === idOf(effectiveActiveChat))
			);
		}
		return recentChats || [];
	}, [recentChats, inboxFilter, effectiveActiveChat, deferredSearchQuery, isMobile]);

	// One list for one-to-one chats and groups, newest first, filtered the same way.
	const inboxItems = useMemo(() => {
		const q = deferredSearchQuery.trim().toLowerCase();
		const items = toInboxItems({ directChats: displayedRecentChats, groups, selfId });
		return items.filter((item) => {
			if (item.kind === "direct") return true;
			if (q) return item.title.toLowerCase().includes(q);
			if (inboxFilter === "unread") return item.unread > 0 || item.id === groupId;
			return true;
		});
	}, [displayedRecentChats, groups, selfId, deferredSearchQuery, inboxFilter, groupId]);

	const handleOpenGroup = useCallback(
		(id) => {
			setActiveChat(null);
			setSearchQuery("");
			navigate(`/messages?group=${id}`, { state: { fromInbox: true } });
		},
		[navigate],
	);

	const handleBackFromGroup = useCallback(() => {
		if (location.state?.fromInbox) navigate(-1);
		else navigate("/messages", { replace: true });
	}, [location.state, navigate]);

	const handleGroupCreated = useCallback(
		(group) => {
			setNewGroupOpen(false);
			reloadGroups();
			// Opened once the dialog has removed its own history entry (its phone back-swipe step);
			// opening it sooner would be undone by that step back.
			if (group?._id) setGroupToOpen(String(group._id));
		},
		[reloadGroups],
	);
	useEffect(() => {
		if (!groupToOpen || newGroupOpen || location.state?.backToClose === "new-group") return;
		// eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot hand-off after the dialog's history step
		setGroupToOpen("");
		navigate(`/messages?group=${groupToOpen}`, { state: { fromInbox: true } });
	}, [groupToOpen, newGroupOpen, location.state, navigate]);

	const extraSearchResults = useMemo(() => {
		if (!deferredSearchQuery.trim()) return [];
		const matchedRecentIds = new Set(displayedRecentChats.map((c) => String(idOf(c.friend))));
		return (searchResults || []).filter((u) => !matchedRecentIds.has(String(idOf(u))));
	}, [searchResults, displayedRecentChats, deferredSearchQuery]);

	const friendsWithoutChat = useMemo(() => {
		return (friends || []).filter((f) => !recentChatIdSet.has(String(idOf(f))));
	}, [friends, recentChatIdSet]);

	const handleSelectConversation = useCallback((partner) => {
		setActiveChat(partner);
		setNewMessage("");
		setSearchQuery("");
		setSearchResults([]);
		const partnerId = idOf(partner);
		if (partnerId) {
			navigate(`/messages?userId=${partnerId}`, { state: { fromInbox: true } });
		}
	}, [navigate]);

	const handleBackToInbox = useCallback(() => {
		setActiveChat(null);
		setNewMessage("");
		localStorage.removeItem("activeChat");
		if (location.state?.fromInbox) {
			navigate(-1);
		} else {
			navigate("/messages", { replace: true });
		}
	}, [location.state, navigate]);

	const handleRetryInbox = useCallback(() => {
		setInboxState((prev) => {
			const base = prev.userId === selfId ? prev : buildInitialInboxState(selfId);
			return { ...base, isLoading: !base.hasCache, error: null };
		});
		setInboxRefreshNonce((n) => n + 1);
	}, [selfId]);

	const sendMessageText = useCallback(async (customText, { clearDraft = false } = {}) => {
		if (clearDraft && draftSentRef.current) return;
		const isCustom = typeof customText === "string";
		const raw = isCustom
			? customText
			: (clearDraft ? desktopIme.commitText(newMessage) : newMessage);
		const text = raw.trim();
		if (!text) return;
		if (clearDraft) {
			draftSentRef.current = true;
			setNewMessage("");
		}
		await conversation.sendMessage(text);
		if (!isMobile) {
			setTimeout(() => {
				messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
			}, 50);
		}
	}, [newMessage, desktopIme, conversation, isMobile]);

	const handleSendMessage = (e) => {
		if (e?.preventDefault) e.preventDefault();
		sendMessageText(undefined, { clearDraft: true });
	};

	const handleSendQuickLike = () => {
		sendMessageText("👍");
	};

	const handleImageUpload = async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		await conversation.uploadAndSendImage(file);
		if (fileInputRef.current) fileInputRef.current.value = "";
	};

	const handleTypingChange = (e) => {
		draftSentRef.current = false;
		setNewMessage(e.target.value);
		conversation.emitTyping();
	};

	const openPhotoLightbox = useCallback((msg) => {
		if (!isPhotoMessage(msg)) return;
		const isMe = getSenderId(msg) === selfId;
		const timestamp = msg.timestamp || msg.createdAt;
		setLightboxPhoto({
			url: msg.content.trim(),
			authorName: isMe ? "You" : (effectiveActiveChat?.name || "Partner"),
			authorPic: isMe ? (user?.profilePic || "") : (effectiveActiveChat?.profilePic || ""),
			title: timestamp ? formatTime(timestamp) : "",
		});
	}, [selfId, effectiveActiveChat?.name, effectiveActiveChat?.profilePic, user?.profilePic]);

	const handleReport = async (msgId) => {
		if (window.confirm("Are you sure you want to report this message to admins?")) {
			try {
				await apiFetch(`/api/messages/report/${msgId}`, { method: "POST" });
				alert("Message reported successfully.");
			} catch (error) {
				console.error(error);
				alert("Failed to report message.");
			}
		}
	};

	const handleCopyMessageText = async (content) => {
		try {
			if (navigator?.clipboard?.writeText) {
				await navigator.clipboard.writeText(content);
			} else {
				const textArea = document.createElement("textarea");
				textArea.value = content;
				textArea.style.position = "fixed";
				textArea.style.left = "-999999px";
				document.body.appendChild(textArea);
				textArea.focus();
				textArea.select();
				document.execCommand("copy");
				textArea.remove();
			}
			setCopyStatus("copied");
			setTimeout(() => {
				setCopyStatus("idle");
				setInspectedMessage(null);
			}, 800);
		} catch (err) {
			console.error("Clipboard copy failed", err);
			setCopyStatus("failed");
		}
	};

	const searchReqIdRef = useRef(0);
	const handleSearch = async (e) => {
		const query = e.target.value;
		setSearchQuery(query);
		if (!query.trim()) {
			searchReqIdRef.current += 1;
			setSearchResults([]);
			setIsSearching(false);
			return;
		}
		const reqId = searchReqIdRef.current + 1;
		searchReqIdRef.current = reqId;
		setIsSearching(true);
		try {
			const res = await apiFetch(`/api/friends/search/${encodeURIComponent(query)}`);
			const data = await res.json();
			if (searchReqIdRef.current !== reqId) return;
			setSearchResults((Array.isArray(data) ? data : []).filter((u) => idOf(u) !== selfId));
		} catch (error) {
			if (searchReqIdRef.current === reqId) console.error(error);
		} finally {
			if (searchReqIdRef.current === reqId) setIsSearching(false);
		}
	};

	const handleClearSearch = () => {
		searchReqIdRef.current += 1;
		setSearchQuery("");
		setSearchResults([]);
		setIsSearching(false);
	};

	const handleProfileClick = async () => {
		const partnerId = idOf(effectiveActiveChat);
		if (!partnerId) return;
		try {
			const res = await apiFetch(`/api/profile/${partnerId}`);
			const data = await res.json();
			setProfileData(data);

			let status = "none";
			if (data.friendshipStatus) {
				status = data.friendshipStatus === "pending" ? "request_sent" : data.friendshipStatus;
			} else if (data.friends?.includes(selfId)) status = "friends";
			else if (data.friendRequests?.includes(selfId)) status = "request_sent";
			else if (data.sentFriendRequests?.includes(selfId)) status = "request_received";
			setProfileFriendStatus(status);

			setProfileDialogOpen(true);
		} catch (error) {
			console.error("Error fetching profile", error);
		}
	};

	const handleFriendAction = async () => {
		if (!profileData || !user) return;
		try {
			if (profileFriendStatus === "none") {
				await apiFetch(`/api/friends/request`, {
					method: "POST",
					body: JSON.stringify({ requesterId: selfId, recipientId: profileData._id }),
				});
				setProfileFriendStatus("request_sent");
			} else if (profileFriendStatus === "request_received") {
				await apiFetch(`/api/friends/accept`, {
					method: "POST",
					body: JSON.stringify({ userId: selfId, requesterId: profileData._id }),
				});
				setProfileFriendStatus("friends");
			} else if (profileFriendStatus === "request_sent" || profileFriendStatus === "friends") {
				const endpoint = profileFriendStatus === "friends" ? "/api/friends/remove" : "/api/friends/reject";
				const payload = profileFriendStatus === "friends"
					? { userId: selfId, friendId: profileData._id }
					: { userId: selfId, targetId: profileData._id };
				await apiFetch(endpoint, {
					method: "POST",
					body: JSON.stringify(payload),
				});
				setProfileFriendStatus("none");
			}
		} catch (error) {
			console.error(error);
		}
	};

	const renderSidebar = () => (
		<Box sx={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", bgcolor: "background.paper", minWidth: 0 }}>
			<Box sx={{ px: 2, pt: 2, pb: 1.5, borderBottom: "1px solid", borderColor: "divider", flexShrink: 0 }}>
				<Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
					<Typography variant="h6" color="text.primary">Messages</Typography>
					<Button size="small" startIcon={<GroupAddOutlinedIcon />} onClick={() => setNewGroupOpen(true)} sx={{ minHeight: 36 }}>
						New group
					</Button>
				</Box>
				<TextField
					fullWidth
					size="small"
					placeholder="Search users..."
					aria-label="Search users"
					slotProps={{
						htmlInput: { "aria-label": "Search users" },
						input: {
							startAdornment: (
								<InputAdornment position="start">
									<SearchIcon fontSize="small" color="action" />
								</InputAdornment>
							),
						},
					}}
					value={searchQuery}
					onChange={handleSearch}
					sx={{ mt: 1.5 }}
				/>
			</Box>

			{/* Active Now Carousel: collapses gracefully when 0 online or during search */}
			{!searchQuery && onlineFriends.length > 0 && (
				<Box sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider", flexShrink: 0 }}>
					<Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
						<Typography variant="overline" sx={{ color: "text.secondary" }}>
							Active Now
						</Typography>
						<Typography variant="caption" sx={{ color: "success.main", fontWeight: 600 }}>
							{onlineFriends.length} online
						</Typography>
					</Box>
					<Box
						sx={{
							display: "flex",
							gap: 1.5,
							overflowX: "auto",
							pb: 0.5,
							scrollbarWidth: "none",
							"&::-webkit-scrollbar": { display: "none" },
						}}
					>
						{onlineFriends.map((friend) => {
							const fid = idOf(friend);
							return (
								<Box
									key={fid}
									component="button"
									type="button"
									aria-label={`Chat with ${friend.name || "friend"}`}
									onClick={() => handleSelectConversation(friend)}
									sx={{
										display: "flex",
										flexDirection: "column",
										alignItems: "center",
										background: "none",
										border: "none",
										p: 0.5,
										borderRadius: 1,
										cursor: "pointer",
										minWidth: 56,
										maxWidth: 64,
										"&:hover": { bgcolor: "action.hover" },
									}}
								>
									<Badge
										color="success"
										variant="dot"
										overlap="circular"
										anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
										sx={{
											"& .MuiBadge-badge": {
												width: 10,
												height: 10,
												borderRadius: "50%",
												border: "2px solid",
												borderColor: "background.paper",
											},
										}}
									>
										<Avatar
											src={getOptimizedAvatar(friend.profilePic || "", 60)}
											alt={friend.name || "User Avatar"}
											sx={{ width: 40, height: 40 }}
										/>
									</Badge>
									<Typography
										variant="caption"
										noWrap
										sx={{
											maxWidth: 56,
											textAlign: "center",
											mt: 0.5,
											fontWeight: 600,
											color: "text.primary",
										}}
									>
										{friend.name ? friend.name.split(" ")[0] : "User"}
									</Typography>
								</Box>
							);
						})}
					</Box>
				</Box>
			)}

			{/* Filter Chips */}
			{!searchQuery && (
				<Box sx={{ display: "flex", gap: 1, px: 2, py: 1, borderBottom: "1px solid", borderColor: "divider", flexShrink: 0 }}>
					<Chip
						label="All"
						size="small"
						clickable
						aria-label="Show all messages"
						onClick={() => setInboxFilter("all")}
						color={inboxFilter === "all" ? "primary" : "default"}
						variant={inboxFilter === "all" ? "filled" : "outlined"}
					/>
					<Chip
						label={unreadChatsCount > 0 ? `Unread (${unreadChatsCount})` : "Unread"}
						size="small"
						clickable
						aria-label={`Show unread messages${unreadChatsCount > 0 ? ` (${unreadChatsCount})` : ""}`}
						onClick={() => setInboxFilter("unread")}
						color={inboxFilter === "unread" ? "primary" : "default"}
						variant={inboxFilter === "unread" ? "filled" : "outlined"}
					/>
				</Box>
			)}

			<List sx={{
				flex: 1,
				overflowY: "auto",
				p: 1,
				minHeight: 0,
				"&::-webkit-scrollbar": { width: 6 },
				"&::-webkit-scrollbar-track": { bgcolor: "transparent" },
				"&::-webkit-scrollbar-thumb": { bgcolor: "divider", borderRadius: 3 },
			}}>
				{searchQuery ? (
					<>
						{displayedRecentChats.length > 0 ? (
							displayedRecentChats.map((chat) => {
								const partnerId = idOf(chat.friend);
								return (
									<ConversationRow
										key={partnerId}
										chat={chat}
										selfId={selfId}
										isSelected={Boolean(effectiveActiveChat && idOf(effectiveActiveChat) === partnerId)}
										isOnline={onlineUserSet.has(String(partnerId))}
										isTyping={typingUserIds.has(partnerId)}
										onSelect={handleSelectConversation}
									/>
								);
							})
						) : null}
						{inboxItems.filter((item) => item.kind === "group").map((item) => (
							<GroupRow key={item.key} item={item} isSelected={item.id === groupId} onSelect={handleOpenGroup} />
						))}
						<Box sx={{ px: 1.5, pt: 1, pb: 0.5 }}>
							<Typography variant="overline" color="text.secondary">Search results</Typography>
						</Box>
						{displayedRecentChats.length === 0 && extraSearchResults.length === 0 ? (
							<EmptyState
								type="no-results"
								title="No users found"
								description="Try a different name or spelling."
								compact
								bordered={false}
							/>
						) : (
							extraSearchResults.map((resultUser) => (
								<ListItemButton
									key={resultUser._id}
									onClick={() => handleSelectConversation(resultUser)}
									aria-label={`Conversation with ${resultUser.name}`}
									sx={{
										mb: 0.5,
										px: 1.5,
										py: 1,
										minHeight: 64,
										borderRadius: 2,
										"&:hover": { bgcolor: "action.hover" },
										"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
									}}
								>
									<ListItemAvatar sx={{ minWidth: 56 }}>
										<Avatar
											src={getOptimizedAvatar(resultUser.profilePic || "", 56)}
											alt=""
											sx={{ width: 48, height: 48, bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 }}
										>
											{(resultUser.name || "P").charAt(0).toUpperCase()}
										</Avatar>
									</ListItemAvatar>
									<ListItemText
										primary={resultUser.name}
										secondary={resultUser.skillLevel}
										slotProps={{
											primary: { variant: "subtitle2", noWrap: true },
											secondary: { variant: "body2", color: "text.secondary", noWrap: true },
										}}
									/>
								</ListItemButton>
							))
						)}
						<Divider sx={{ my: 1 }} />
					</>
				) : null}

				{!searchQuery && effectiveInbox.loaded && groupsLoaded && recentChats.length === 0 && groups.length === 0 ? (
					<EmptyState
						type="no-messages"
						title="No recent chats"
						description="Search for a player or select a friend below to start messaging."
						compact
						bordered={false}
					/>
				) : null}

				{!searchQuery && (recentChats.length > 0 || groups.length > 0) && inboxFilter === "unread" && inboxItems.length === 0 ? (
					<EmptyState
						type="no-messages"
						title="No unread messages."
						description="You are all caught up."
						compact
						bordered={false}
					/>
				) : null}

				{!searchQuery ? inboxItems.map((item) => {
					if (item.kind === "group") {
						return <GroupRow key={item.key} item={item} isSelected={item.id === groupId} onSelect={handleOpenGroup} />;
					}
					const chat = item.source;
					const partnerId = idOf(chat.friend);
					return (
						<ConversationRow
							key={partnerId}
							chat={chat}
							selfId={selfId}
							isSelected={Boolean(!groupId && effectiveActiveChat && idOf(effectiveActiveChat) === partnerId)}
							isOnline={onlineUserSet.has(String(partnerId))}
							isTyping={typingUserIds.has(partnerId)}
							onSelect={handleSelectConversation}
						/>
					);
				}) : null}

				{!searchQuery && inboxFilter === "all" ? (
					<>
						<Divider sx={{ my: 1 }} />
						<Box sx={{ px: 1.5, py: 1 }}>
							<Typography variant="overline" color="text.secondary">All friends</Typography>
						</Box>

						{friendsLoaded && friends.length === 0 ? (
							<EmptyState
								type="no-buddies"
								title="You have no friends yet"
								description="Add club players to see them here and send messages."
								compact
								bordered={false}
							/>
						) : null}
						{friendsWithoutChat.map((friend) => {
							const fid = idOf(friend);
							const isFriendOnline = onlineUserSet.has(String(fid));
							return (
								<ListItemButton
									key={fid}
									onClick={() => handleSelectConversation(friend)}
									aria-label={`Conversation with ${friend.name}`}
									sx={{
										mb: 0.5,
										px: 1.5,
										py: 1,
										minHeight: 64,
										borderRadius: 2,
										"&:hover": { bgcolor: "action.hover" },
										"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
									}}
								>
									<ListItemAvatar sx={{ minWidth: 56 }}>
										<Badge
											color="success"
											variant="dot"
											invisible={!isFriendOnline}
											overlap="circular"
											anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
											slotProps={{ badge: { "aria-label": isFriendOnline ? "Online" : undefined, role: isFriendOnline ? "img" : undefined } }}
											sx={{
												"& .MuiBadge-dot": {
													width: 12,
													height: 12,
													borderRadius: "50%",
													border: "2px solid",
													borderColor: "background.paper",
												},
											}}
										>
											<Avatar
												src={getOptimizedAvatar(friend.profilePic || "", 56)}
												alt=""
												sx={{ width: 48, height: 48, bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 }}
											>
												{(friend.name || "P").charAt(0).toUpperCase()}
											</Avatar>
										</Badge>
									</ListItemAvatar>
									<ListItemText
										primary={friend.name}
										slotProps={{ primary: { variant: "subtitle2", noWrap: true } }}
									/>
								</ListItemButton>
							);
						})}
					</>
				) : null}
			</List>
		</Box>
	);

	const renderConversation = () => {
		const active = effectiveActiveChat;
		const isActiveOnline = active ? onlineUserSet.has(String(idOf(active))) : false;
		const messages = conversation.messages;

		return (
			<Box sx={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", bgcolor: "background.paper", minWidth: 0 }}>
				{active ? (
					<>
						{/* Conversation Header */}
						<Box
							sx={{
								px: { xs: 1.5, sm: 2 },
								py: 1.25,
								borderBottom: "1px solid",
								borderColor: "divider",
								display: "flex",
								alignItems: "center",
								justifyContent: "space-between",
								gap: 1,
								flexShrink: 0,
								bgcolor: "background.paper",
							}}
						>
							<Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flex: 1 }}>
								<IconButton
									sx={{
										display: { md: "none" },
										width: 44,
										height: 44,
										minWidth: 44,
										flexShrink: 0,
										"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
									}}
									onClick={handleBackToInbox}
									aria-label="Back to conversations"
								>
									<ArrowBackIcon fontSize="small" />
								</IconButton>

								<Box
									role="button"
									tabIndex={0}
									aria-label={`View ${active.name}'s profile details`}
									onClick={handleProfileClick}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											handleProfileClick();
										}
									}}
									sx={{
										display: "flex",
										alignItems: "center",
										gap: 1.5,
										minWidth: 0,
										px: 1,
										py: 0.5,
										borderRadius: 1,
										cursor: "pointer",
										"&:hover": { bgcolor: "action.hover" },
									}}
								>
									<Badge
										color="success"
										variant="dot"
										invisible={!isActiveOnline}
										overlap="circular"
										anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
									>
										<Avatar
											src={getOptimizedAvatar(active.profilePic || "", 50)}
											alt={active.name || "User Avatar"}
											sx={{ width: 40, height: 40 }}
										/>
									</Badge>
									<Box sx={{ minWidth: 0 }}>
										<Typography variant="subtitle1" noWrap color="text.primary">
											{active.name}
										</Typography>
										<Typography
											variant="caption"
											sx={{
												display: "block",
												color: isActiveOnline ? "success.main" : "text.secondary",
											}}
										>
											{isActiveOnline ? "Online" : formatLastActive(active.lastActive)}
										</Typography>
									</Box>
								</Box>
							</Box>

							<Tooltip title="Player profile">
								<IconButton
									onClick={handleProfileClick}
									aria-label="Player profile"
									sx={{
										width: 44,
										height: 44,
										color: "text.secondary",
										flexShrink: 0,
										transition: "background-color 0.15s ease, transform 0.15s ease",
										"&:hover": { bgcolor: "action.hover", transform: "translateY(-2px)" },
										"&:active": { transform: "scale(0.95)" },
										"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
									}}
								>
									<InfoOutlinedIcon fontSize="small" />
								</IconButton>
							</Tooltip>
						</Box>

						{/* Messages Scroll Area */}
						<Box sx={{
							flex: 1,
							overflowY: "auto",
							p: { xs: 2, sm: 3 },
							display: "flex",
							flexDirection: "column",
							gap: 1,
							bgcolor: "background.default",
							minHeight: 0,
							"&::-webkit-scrollbar": { width: 6 },
							"&::-webkit-scrollbar-track": { bgcolor: "transparent" },
							"&::-webkit-scrollbar-thumb": { bgcolor: "divider", borderRadius: 3 },
						}}>
							{conversation.isLoading && !conversation.hasCache ? (
								<Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%" }}>
									<CircularProgress color="primary" size={28} />
								</Box>
							) : conversation.hasLoaded && messages.length === 0 ? (
								<Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", textAlign: "center", gap: 1 }}>
									<Avatar
										src={getOptimizedAvatar(active.profilePic || "", 120)}
										sx={{ width: 72, height: 72, mb: 1 }}
										alt={active.name || "User Avatar"}
									/>
									<Typography variant="h6" color="text.primary">{active.name}</Typography>
									<Typography variant="body2" color="text.secondary">
										{friendIdSet.has(String(idOf(active))) ? "You are friends on GMU Badminton Connect" : "Not friends yet"}
									</Typography>
									{active.checkInLocation && (
										<Typography variant="body2" color="text.secondary">
											Usually plays at {active.checkInLocation}
										</Typography>
									)}
									{active.homeUniversity && (
										<Typography variant="body2" color="text.secondary">
											Studied at {active.homeUniversity}
										</Typography>
									)}
									<Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
										Say hi to {active.name}.
									</Typography>
								</Box>
							) : (
								<>
									{!conversation.hasMore && conversation.hasLoaded && (
										<Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", mt: 2, mb: 4, gap: 0.5 }}>
											<Avatar
												src={getOptimizedAvatar(active.profilePic || "", 120)}
												sx={{ width: 64, height: 64, mb: 1 }}
												alt={active.name || "User Avatar"}
											/>
											<Typography variant="h6" color="text.primary">{active.name}</Typography>
											<Typography variant="body2" color="text.secondary">
												{friendIdSet.has(String(idOf(active))) ? "You are friends on GMU Badminton Connect" : "Not friends yet"}
											</Typography>
											{active.checkInLocation && (
												<Typography variant="body2" color="text.secondary">
													Usually plays at {active.checkInLocation}
												</Typography>
											)}
											{active.homeUniversity && (
												<Typography variant="body2" color="text.secondary">
													Studied at {active.homeUniversity}
												</Typography>
											)}
										</Box>
									)}
									{conversation.hasMore && (
										<Box sx={{ display: "flex", justifyContent: "center", mb: 2 }}>
											<Button
												variant="outlined"
												size="small"
												onClick={conversation.loadOlder}
												disabled={conversation.isLoadingMore}
											>
												{conversation.isLoadingMore ? "Loading..." : "Load older messages"}
											</Button>
										</Box>
									)}
									{(() => {
										let lastReadMsgIndex = -1;
										for (let i = messages.length - 1; i >= 0; i--) {
											if (getSenderId(messages[i]) === selfId && messages[i].read) {
												lastReadMsgIndex = i;
												break;
											}
										}

										return messages.map((msg, idx) => {
											const isMe = getSenderId(msg) === selfId;
											const isFailed = msg.status === "failed";
											const nextMsg = messages[idx + 1];
											const prevMsg = messages[idx - 1];

											const isNextSame = nextMsg && getSenderId(nextMsg) === getSenderId(msg) && (new Date(nextMsg.timestamp) - new Date(msg.timestamp) < 5 * 60 * 1000);
											const isPrevSame = prevMsg && getSenderId(prevMsg) === getSenderId(msg) && (new Date(msg.timestamp) - new Date(prevMsg.timestamp) < 5 * 60 * 1000);

											const showTopTimestamp = !prevMsg || (new Date(msg.timestamp) - new Date(prevMsg.timestamp) > 15 * 60 * 1000);
											const isThumbsUp = msg.content === "👍";

											return (
												<Fragment key={msg._id || idx}>
													{showTopTimestamp && (
														<Typography
															variant="caption"
															color="text.secondary"
															sx={{ textAlign: "center", width: "100%", display: "block", my: 1.5 }}
														>
															{formatTime(msg.timestamp)}
														</Typography>
													)}
													<Box sx={{
														display: "flex",
														flexDirection: "column",
														alignItems: isMe ? "flex-end" : "flex-start",
														mb: isNextSame ? 0.5 : 1.5,
													}}>
														<Box sx={{
															display: "flex",
															justifyContent: isMe ? "flex-end" : "flex-start",
															alignItems: "center",
															width: "100%",
															"&:hover .report-btn": { opacity: 1 },
														}}>
															{/* Desktop hover report button (hidden on mobile) */}
															{!isMe && !msg.isDeletedByAdmin && (
																<IconButton
																	className="report-btn"
																	size="small"
																	onClick={() => handleReport(msg._id)}
																	sx={{
																		opacity: 0,
																		transition: "opacity 0.15s ease",
																		color: "error.main",
																		mr: 1,
																		display: { xs: "none", md: "inline-flex" },
																	}}
																	title="Report message"
																	aria-label="Report message"
																>
																	<FlagOutlinedIcon fontSize="small" />
																</IconButton>
															)}
															<Box
																onClick={() => (isFailed ? conversation.retryMessage(msg) : setInspectedMessage(msg))}
																sx={{
																	maxWidth: "75%",
																	py: isThumbsUp ? 0.5 : 1,
																	px: isThumbsUp ? 1 : 1.75,
																	bgcolor: isThumbsUp ? "transparent" : (isMe ? "primary.main" : "action.hover"),
																	color: isMe ? "primary.contrastText" : "text.primary",
																	opacity: isFailed ? 0.72 : 1,
																	border: msg.isDeletedByAdmin
																		? "1px dashed"
																		: (isFailed ? "1px solid" : "none"),
																	borderColor: msg.isDeletedByAdmin
																		? (isMe ? "primary.contrastText" : "error.main")
																		: (isFailed ? "error.main" : undefined),
																	borderRadius: "16px",
																	borderTopRightRadius: isMe && isPrevSame ? "4px" : "16px",
																	borderBottomRightRadius: isMe ? "4px" : "16px",
																	borderTopLeftRadius: !isMe && isPrevSame ? "4px" : "16px",
																	borderBottomLeftRadius: !isMe ? "4px" : "16px",
																	cursor: "pointer",
																	wordBreak: "break-word",
																}}
															>
																{msg.isDeletedByAdmin ? (
																	<Typography
																		variant="body2"
																		sx={{
																			fontStyle: "italic",
																			color: isMe ? "primary.contrastText" : "error.main",
																			opacity: isMe ? 0.8 : 1,
																		}}
																	>
																		[This message was removed by an Admin]
																	</Typography>
																) : isPhotoMessage(msg) ? (
																	<Box sx={{ display: "flex", flexDirection: "column" }}>
																		{/* Preserved body1 typography for accessibility and test selectors */}
																		<Typography variant="body1" sx={{ display: "none" }}>{msg.content}</Typography>
																		<ButtonBase
																			type="button"
																			aria-label={`View photo from ${isMe ? "You" : (active.name || "partner")}`}
																			onClick={(e) => {
																				if (isFailed) return;
																				e.stopPropagation();
																				openPhotoLightbox(msg);
																			}}
																			sx={{
																				display: "block",
																				borderRadius: 1,
																				overflow: "hidden",
																				"&.Mui-focusVisible": {
																					outline: "2px solid",
																					outlineColor: isMe ? "primary.contrastText" : "primary.main",
																					outlineOffset: 2,
																				},
																			}}
																		>
																			<Box
																				component="img"
																				src={msg.content.trim()}
																				alt="Shared attachment"
																				loading="lazy"
																				sx={{
																					maxWidth: "100%",
																					maxHeight: 280,
																					borderRadius: 1,
																					display: "block",
																					objectFit: "cover",
																				}}
																			/>
																		</ButtonBase>
																	</Box>
																) : isThumbsUp ? (
																	<Typography variant="body1" sx={{ fontSize: "2rem", lineHeight: 1, py: 0.25, userSelect: "none" }}>
																		👍
																	</Typography>
																) : (
																	<Typography variant="body1">
																		<LinkedText text={msg.content} />
																	</Typography>
																)}
																{!isFailed && !isNextSame && (isMe && (!msg.read || idx === lastReadMsgIndex)) && (
																	<Box sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center", mt: 0.5, gap: 0.75 }}>
																		{isMe && !msg.read && (
																			<Typography variant="caption" sx={{ opacity: 0.75, color: "inherit" }}>
																				Sent
																			</Typography>
																		)}
																		{isMe && idx === lastReadMsgIndex && (
																			<Avatar src={getOptimizedAvatar(active.profilePic || "", 20)} sx={{ width: 14, height: 14 }} alt="User Avatar" />
																		)}
																	</Box>
																)}
															</Box>
														</Box>
														{isFailed && (
															<Button
																size="small"
																color="error"
																startIcon={<ErrorOutlineIcon fontSize="small" />}
																onClick={() => conversation.retryMessage(msg)}
																sx={{ mt: 0.25, textTransform: "none", fontSize: "0.75rem" }}
															>
																Not sent. Tap to retry
															</Button>
														)}
													</Box>
												</Fragment>
											);
										});
									})()}
									{typingUserIds.has(idOf(active)) && (
										<Box sx={{ display: "flex", justifyContent: "flex-start", mb: 1.5, alignItems: "flex-end", gap: 1 }}>
											<Avatar src={getOptimizedAvatar(active.profilePic, 30)} sx={{ width: 24, height: 24 }} alt="User Avatar" />
											<Box sx={{
												px: 1.75,
												py: 1,
												borderRadius: "16px 16px 16px 4px",
												bgcolor: "action.hover",
												color: "text.secondary",
											}}>
												<Typography variant="caption" color="text.secondary">
													{active.name.split(" ")[0]} is typing...
												</Typography>
											</Box>
										</Box>
									)}
									<div ref={messagesEndRef} />
								</>
							)}
						</Box>

						{/* Composer Form (a deleted account can't be messaged) */}
						{active?.unavailable ? (
							<Box sx={{ p: 2, borderTop: "1px solid", borderColor: "divider", textAlign: "center" }}>
								<Typography variant="body2" color="text.secondary">
									This account is no longer available. You can&apos;t reply.
								</Typography>
							</Box>
						) : (
							<Box
								component="form"
								onSubmit={handleSendMessage}
								sx={{
									p: { xs: 1, sm: 1.5 },
									pb: isDesktopKeyboardOpen
										? 1
										: { xs: "calc(8px + env(safe-area-inset-bottom, 0px))", md: 1.5 },
									borderTop: "1px solid",
									borderColor: "divider",
									display: "flex",
									gap: 1,
									bgcolor: "background.paper",
									alignItems: "center",
									flexShrink: 0,
								}}
							>
								{/* Attachment Button & Hidden File Input */}
								<Tooltip title="Attach photo">
									<span>
										<IconButton
											type="button"
											aria-label="Attach photo or image"
											disabled={conversation.isUploadingImage || !active}
											onClick={() => fileInputRef.current?.click()}
											sx={{
												color: "primary.main",
												width: 44,
												height: 44,
												minWidth: 44,
												flexShrink: 0,
												transition: "background-color 0.15s ease, transform 0.15s ease",
												"&:hover": { bgcolor: "action.hover", transform: "translateY(-2px)" },
												"&:active": { transform: "scale(0.95)" },
												"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
											}}
										>
											{conversation.isUploadingImage ? (
												<CircularProgress size={20} color="primary" />
											) : (
												<ImageOutlinedIcon fontSize="small" />
											)}
										</IconButton>
									</span>
								</Tooltip>
								<input
									type="file"
									ref={fileInputRef}
									accept={PHOTO_TYPES.join(",")}
									style={{ display: "none" }}
									onChange={handleImageUpload}
								/>

								{/* Message Input */}
								<OutlinedInput
									fullWidth
									inputRef={desktopIme.inputRef}
									size="small"
									placeholder="Type a message..."
									multiline
									maxRows={4}
									value={newMessage}
									onChange={handleTypingChange}
									onFocus={() => {
										setTimeout(() => {
											messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
										}, 200);
									}}
									onKeyDown={(e) => {
										if (isComposingKey(e)) return;
										if (e.key === "Enter" && !e.shiftKey) {
											e.preventDefault();
											handleSendMessage(e);
										}
									}}
									inputProps={{ "aria-label": "Type a message", ...desktopIme.compositionProps }}
									sx={{
										borderRadius: 3,
										bgcolor: "background.default",
										"& .MuiOutlinedInput-input": {
											py: 1,
											px: 0.5,
										},
									}}
								/>

								{/* Dynamic Send / Quick Like Button */}
								{newMessage.trim() ? (
									<IconButton
										type="submit"
										aria-label="Send message"
										sx={{
											bgcolor: "primary.main",
											color: "primary.contrastText",
											transition: "background-color 0.15s ease, transform 0.15s ease",
											"&:hover": { bgcolor: "primary.dark", transform: "translateY(-2px)" },
											"&:active": { transform: "scale(0.95)" },
											"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
											width: 44,
											height: 44,
											minWidth: 44,
											flexShrink: 0,
										}}
									>
										<SendIcon fontSize="small" />
									</IconButton>
								) : (
									<Tooltip title="Send a thumbs-up">
										<span>
											<IconButton
												type="button"
												aria-label="Send a thumbs-up"
												onClick={handleSendQuickLike}
												disabled={!active}
												sx={{
													color: "primary.main",
													width: 44,
													height: 44,
													minWidth: 44,
													flexShrink: 0,
													transition: "background-color 0.15s ease, transform 0.15s ease",
													"&:hover": { bgcolor: "action.hover", transform: "translateY(-2px)" },
													"&:active": { transform: "scale(0.95)" },
													"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
												}}
											>
												<ThumbUpOutlinedIcon fontSize="small" />
											</IconButton>
										</span>
									</Tooltip>
								)}
							</Box>
						)}
					</>
				) : (
					<Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", p: 3 }}>
						<EmptyState
							type="no-messages"
							title="Select a friend to start chatting"
							description="Choose a conversation from the list or search for a player."
							compact
							bordered={false}
						/>
					</Box>
				)}
			</Box>
		);
	};

	return (
		<Box sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
			{isMobile ? (
				groupId ? (
					<GroupChat key={groupId} groupId={groupId} selfId={selfId} onBack={handleBackFromGroup} fullScreen />
				) : routeTargetId ? (
					<MobileConversation
						selfId={selfId}
						partner={effectiveActiveChat}
						partnerId={routeTargetId}
						isOnline={onlineUserSet.has(String(routeTargetId))}
						isFriend={friendIdSet.has(String(routeTargetId))}
						isPartnerTyping={typingUserIds.has(routeTargetId)}
						messages={conversation.messages}
						hasMore={conversation.hasMore}
						hasCache={conversation.hasCache}
						hasLoaded={conversation.hasLoaded}
						isLoading={conversation.isLoading}
						isLoadingMore={conversation.isLoadingMore}
						error={conversation.error}
						isUploadingImage={conversation.isUploadingImage}
						draftValue={newMessage}
						onDraftChange={handleTypingChange}
						onSend={(text) => sendMessageText(text, { clearDraft: true })}
						onQuickLike={handleSendQuickLike}
						onSelectImage={(file) => conversation.uploadAndSendImage(file)}
						onRetryMessage={conversation.retryMessage}
						onLoadOlder={conversation.loadOlder}
						onRetryLoad={conversation.retryLoad}
						onInspectMessage={setInspectedMessage}
						onOpenPhoto={openPhotoLightbox}
						onOpenProfile={handleProfileClick}
						onBack={handleBackToInbox}
					/>
				) : (
					<MobileInbox
						selfId={selfId}
						recentChats={recentChats}
						displayedRecentChats={displayedRecentChats}
						friendsWithoutChat={friendsWithoutChat}
						onlineFriends={onlineFriends}
						onlineUserSet={onlineUserSet}
						typingUserIds={typingUserIds}
						inboxFilter={inboxFilter}
						onFilterChange={setInboxFilter}
						unreadChatsCount={unreadChatsCount}
						searchQuery={searchQuery}
						onSearchChange={handleSearch}
						onClearSearch={handleClearSearch}
						extraSearchResults={extraSearchResults}
						isSearching={isSearching}
						hasInboxCache={effectiveInbox.hasCache}
						inboxLoaded={effectiveInbox.loaded && groupsLoaded}
						isLoadingInbox={effectiveInbox.isLoading}
						inboxError={effectiveInbox.error}
						onRetryInbox={handleRetryInbox}
						friendsLoaded={friendsLoaded}
						onSelectConversation={handleSelectConversation}
						savedScrollTopRef={inboxScrollTopRef}
						inboxItems={inboxItems}
						hasGroups={groups.length > 0}
						onOpenGroup={handleOpenGroup}
						onNewGroup={() => setNewGroupOpen(true)}
					/>
				)
			) : (
				<>
					<PageHeader
						title="Messages"
						subtitle="Chats with club members and your groups."
						sx={{ mb: 2 }}
					/>

					<Paper
						variant="outlined"
						sx={{
							display: "flex",
							width: "100%",
							height: `calc(100vh - ${layout.appBarHeight}px - 168px)`,
							minHeight: 500,
							overflow: "hidden",
							position: "relative",
							boxShadow: 1,
							bgcolor: "background.paper",
						}}
					>
						<Box sx={{
							width: 320,
							flexShrink: 0,
							display: "flex",
							flexDirection: "column",
							borderRight: "1px solid",
							borderColor: "divider",
							height: "100%",
							bgcolor: "background.paper",
							minWidth: 0,
						}}>
							{renderSidebar()}
						</Box>
						<Box sx={{
							flex: 1,
							display: "flex",
							flexDirection: "column",
							height: "100%",
							bgcolor: "background.paper",
							minWidth: 0,
						}}>
							{groupId ? (
								<GroupChat key={groupId} groupId={groupId} selfId={selfId} onBack={handleBackFromGroup} />
							) : (
								renderConversation()
							)}
						</Box>
					</Paper>
				</>
			)}

			<NewGroupDialog
				open={newGroupOpen}
				friends={friends}
				friendsLoaded={friendsLoaded}
				friendsError={friendsError}
				onRetryFriends={retryFriends}
				onClose={() => setNewGroupOpen(false)}
				onCreated={handleGroupCreated}
			/>

			{/* Inspect / Long-press Message Action Sheet */}
			<Drawer
				anchor="bottom"
				open={Boolean(inspectedMessage)}
				onClose={() => { setInspectedMessage(null); setCopyStatus("idle"); }}
				slotProps={{
					paper: {
						sx: {
							borderTopLeftRadius: 12,
							borderTopRightRadius: 12,
							p: 2.5,
							pb: { xs: "calc(20px + env(safe-area-inset-bottom, 0px))", sm: 3 },
							maxWidth: 520,
							mx: "auto",
							bgcolor: "background.paper",
						},
					},
				}}
			>
				{inspectedMessage && (() => {
					const senderId = getSenderId(inspectedMessage);
					const isSenderMe = senderId === selfId;
					const senderName = isSenderMe ? "You" : (effectiveActiveChat?.name || "Partner");
					const preciseTime = inspectedMessage.timestamp
						? new Date(inspectedMessage.timestamp).toLocaleString(undefined, {
							dateStyle: "full",
							timeStyle: "medium",
						})
						: "";

					return (
						<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
							<Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 0.5 }} />

							<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
								<Box>
									<Typography variant="subtitle2" color="text.primary">
										{senderName}
									</Typography>
									<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
										{preciseTime}
									</Typography>
								</Box>
								<IconButton
									size="small"
									onClick={() => { setInspectedMessage(null); setCopyStatus("idle"); }}
									aria-label="Close message details"
									sx={{ color: "text.secondary", minWidth: 44, minHeight: 44 }}
								>
									<CloseIcon fontSize="small" />
								</IconButton>
							</Box>

							<Paper
								variant="outlined"
								sx={{
									p: 1.5,
									bgcolor: "background.default",
									maxHeight: 180,
									overflowY: "auto",
									wordBreak: "break-word",
								}}
							>
								{isPhotoMessage(inspectedMessage) ? (
									<ButtonBase
										type="button"
										aria-label={`View photo from ${senderName}`}
										onClick={() => {
											const target = inspectedMessage;
											setInspectedMessage(null);
											setCopyStatus("idle");
											openPhotoLightbox(target);
										}}
										sx={{
											display: "block",
											mx: "auto",
											borderRadius: 1,
											overflow: "hidden",
											"&.Mui-focusVisible": {
												outline: "2px solid",
												outlineColor: "primary.main",
												outlineOffset: 2,
											},
										}}
									>
										<Box
											component="img"
											src={inspectedMessage.content.trim()}
											alt="Shared attachment"
											sx={{ maxWidth: "100%", maxHeight: 150, borderRadius: 1, display: "block", mx: "auto" }}
										/>
									</ButtonBase>
								) : (
									<Typography variant="body2" sx={{ whiteSpace: "pre-wrap", color: "text.primary" }}>
										<LinkedText text={inspectedMessage.content} />
									</Typography>
								)}
							</Paper>

							<Box sx={{ display: "flex", gap: 1, mt: 0.5 }}>
								<Button
									variant="outlined"
									fullWidth
									color={copyStatus === "copied" ? "success" : "inherit"}
									onClick={() => handleCopyMessageText(chatText(inspectedMessage.content))}
									sx={{ minHeight: 44 }}
								>
									{copyStatus === "copied" ? "✓ Copied to clipboard" : "Copy Text"}
								</Button>

								{!isSenderMe && !inspectedMessage.isDeletedByAdmin && (
									<Button
										variant="outlined"
										color="error"
										fullWidth
										sx={{ minHeight: 44 }}
										onClick={() => {
											const msgId = inspectedMessage._id;
											setInspectedMessage(null);
											handleReport(msgId);
										}}
									>
										Report
									</Button>
								)}
							</Box>
						</Box>
					);
				})()}
			</Drawer>

			{/* Profile Dialog */}
			<Dialog
				open={profileDialogOpen}
				onClose={() => setProfileDialogOpen(false)}
				disableRestoreFocus
				aria-labelledby="messages-profile-dialog-name"
				maxWidth="xs"
				fullWidth
				slotProps={{
					paper: {
						sx: {
							overflow: "hidden",
							bgcolor: "background.paper",
						},
					},
				}}
			>
				<DialogContent sx={{ p: 0, position: "relative", overflowY: "auto" }}>
					<Box sx={{
						height: 112,
						bgcolor: "primary.main",
						backgroundImage: profileData?.coverPic ? `url(${profileData.coverPic})` : "none",
						backgroundSize: "cover",
						backgroundPosition: "center",
						position: "relative",
					}}>
						<IconButton
							onClick={() => setProfileDialogOpen(false)}
							aria-label="Close profile dialog"
							sx={{
								position: "absolute",
								top: 8,
								right: 8,
								width: 44,
								height: 44,
								color: "text.primary",
								bgcolor: "background.paper",
								boxShadow: 2,
								"&:hover": { bgcolor: "action.hover" },
								zIndex: 10,
							}}
						>
							<CloseIcon fontSize="small" />
						</IconButton>
					</Box>

					{profileData ? (
						<Box sx={{ px: 3, pb: 3, display: "flex", flexDirection: "column", alignItems: "center", mt: -6, position: "relative" }}>
							<Avatar
								src={getOptimizedAvatar(profileData.profilePic || "", 150)}
								alt={profileData.name || "User profile photo"}
								sx={{
									width: 96,
									height: 96,
									border: "4px solid",
									borderColor: "background.paper",
									boxShadow: 2,
									bgcolor: "background.default",
								}}
							/>
							<Box sx={{ mt: 1.5, textAlign: "center" }}>
								<Typography id="messages-profile-dialog-name" variant="h5" color="text.primary">
									{profileData.name}
								</Typography>
								<Chip
									size="small"
									label={profileData.skillLevel || "N/A"}
									sx={{
										mt: 0.75,
										bgcolor: "action.selected",
										color: "primary.main",
										fontWeight: 600,
									}}
								/>
							</Box>

							<Box sx={{ width: "100%", mt: 2.5, display: "flex", flexDirection: "column", gap: 2 }}>
								{profileData.bio && (
									<Box>
										<Typography variant="overline" color="text.secondary">About</Typography>
										<Typography variant="body2" color="text.primary" sx={{ mt: 0.5 }}>{profileData.bio}</Typography>
									</Box>
								)}

								<Box sx={{ display: "flex", gap: 1.5 }}>
									<Box sx={{ flex: 1, p: 1.5, bgcolor: "background.default", borderRadius: 1.5, border: "1px solid", borderColor: "divider" }}>
										<Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.5, color: "primary.main" }}>
											<EditOutlinedIcon sx={{ fontSize: 16 }} />
											<Typography variant="overline" color="text.secondary">Play Style</Typography>
										</Box>
										<Typography variant="body2" fontWeight={600} color="text.primary">{profileData.preferredPlay || "Any"}</Typography>
									</Box>

									<Box sx={{ flex: 1, p: 1.5, bgcolor: "background.default", borderRadius: 1.5, border: "1px solid", borderColor: "divider" }}>
										<Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.5, color: "primary.main" }}>
											<SportsTennisOutlinedIcon sx={{ fontSize: 16 }} />
											<Typography variant="overline" color="text.secondary">Racket</Typography>
										</Box>
										<Typography variant="body2" fontWeight={600} color="text.primary">{profileData.racket || "N/A"}</Typography>
									</Box>
								</Box>
							</Box>
						</Box>
					) : (
						<Box sx={{ display: "flex", justifyContent: "center", my: 6 }}>
							<CircularProgress size={28} />
						</Box>
					)}
				</DialogContent>
				{profileData && (
					<DialogActions sx={{ px: 3, pb: 3, pt: 0, display: "flex", flexDirection: "column", gap: 1 }}>
						<Button
							variant="contained"
							component={RouterLink}
							to={`/profile/${profileData._id}`}
							fullWidth
							sx={{ minHeight: 44 }}
							onClick={() => setProfileDialogOpen(false)}
						>
							View Full Profile
						</Button>
						{user && selfId !== profileData._id && (
							<Button
								variant="outlined"
								fullWidth
								sx={{ minHeight: 44 }}
								color={
									profileFriendStatus === "friends"
										? "error"
										: profileFriendStatus === "request_sent"
										? "secondary"
										: "primary"
								}
								onClick={handleFriendAction}
							>
								{profileFriendStatus === "friends"
									? "Remove Friend"
									: profileFriendStatus === "request_sent"
									? "Cancel Request"
									: profileFriendStatus === "request_received"
									? "Accept Request"
									: "Add Friend"}
							</Button>
						)}
					</DialogActions>
				)}
			</Dialog>

			<MediaLightbox
				open={Boolean(lightboxPhoto)}
				onClose={() => setLightboxPhoto(null)}
				images={lightboxPhoto ? [lightboxPhoto.url] : []}
				authorName={lightboxPhoto?.authorName || ""}
				authorPic={lightboxPhoto?.authorPic || ""}
				title={lightboxPhoto?.title || ""}
			/>
		</Box>
	);
};

export default Messages;
