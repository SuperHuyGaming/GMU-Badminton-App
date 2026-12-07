/* eslint-disable react-hooks/set-state-in-effect */
// eslint-disable-next-line no-unused-vars
import React, { useState, useEffect, useRef, Fragment, useMemo, useDeferredValue, memo } from "react";
import {
	Box, Typography, Paper, List, ListItemButton,
	ListItemAvatar, ListItemText, Avatar, TextField, OutlinedInput,
	InputAdornment, IconButton, Divider, Badge, CircularProgress,
	Dialog, DialogContent, DialogActions, Button, Chip, Drawer,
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
import { useAuth } from "../context/AuthContext";
import apiFetch from "../utils/api";
import socket from "../utils/socket";
import { getOptimizedAvatar } from "../utils/image";
import { idOf, mergeMessage, markChatVisible, notifyChatRead } from "../utils/chatState";
import { previewText } from "../components/chat/chatFormat";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import PageHeader from "../components/layout/PageHeader";
import EmptyState from "../components/EmptyState";
import { layout } from "../theme";

const formatTime = (dateString) => {
	if (!dateString) return "";
	const date = new Date(dateString);
	const now = new Date();
	const isToday = now.toDateString() === date.toDateString();
	if (isToday) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	const isThisYear = now.getFullYear() === date.getFullYear();
	if (isThisYear) return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
	return date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const formatLastActive = (dateString) => {
	if (!dateString) return "Offline";
	const date = new Date(dateString);
	const diffInSeconds = Math.floor((new Date() - date) / 1000);
	if (diffInSeconds < 60) return "Active just now";
	if (diffInSeconds < 3600) return `Active ${Math.floor(diffInSeconds / 60)}m ago`;
	if (diffInSeconds < 86400) return `Active ${Math.floor(diffInSeconds / 3600)}h ago`;
	if (diffInSeconds < 604800) return `Active ${Math.floor(diffInSeconds / 86400)}d ago`;
	return `Active on ${date.toLocaleDateString()}`;
};

const formatRelativeTime = (dateString) => {
	if (!dateString) return "";
	const date = new Date(dateString);
	if (isNaN(date.getTime())) return "";
	const now = new Date();
	const diffInSec = Math.floor((now.getTime() - date.getTime()) / 1000);

	if (diffInSec < 60) return "now";
	if (diffInSec < 3600) return `${Math.floor(diffInSec / 60)}m`;
	if (diffInSec < 86400 && now.toDateString() === date.toDateString()) {
		return `${Math.floor(diffInSec / 3600)}h`;
	}

	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	if (yesterday.toDateString() === date.toDateString()) {
		return "Yesterday";
	}

	if (now.getFullYear() === date.getFullYear()) {
		return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
	}

	return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: '2-digit' });
};

const isImageUrl = (url) => {
	if (typeof url !== "string") return false;
	const trimmed = url.trim();
	if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return false;
	return (
		trimmed.includes("cloudinary.com") ||
		trimmed.includes("res.cloudinary.com") ||
		/\.(jpeg|jpg|gif|png|webp|svg)($|\?)/i.test(trimmed)
	);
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

	const [inboxFilter, setInboxFilter] = useState("all");
	const [recentChats, setRecentChats] = useState([]);
	const [activeChat, setActiveChat] = useState(() => {
		if (typeof window !== "undefined") {
			const params = new URLSearchParams(window.location.search);
			if (params.get("userId")) return null;
			if (window.innerWidth < 900) return null;
		}
		const saved = typeof localStorage !== "undefined" ? localStorage.getItem("activeChat") : null;
		return saved ? JSON.parse(saved) : null;
	});
	const [messages, setMessages] = useState([]);
	const [newMessage, setNewMessage] = useState("");
	const [friends, setFriends] = useState([]);
	const [onlineUsers, setOnlineUsers] = useState([]);
	const [searchQuery, setSearchQuery] = useState("");
	const deferredSearchQuery = useDeferredValue(searchQuery);
	const [searchResults, setSearchResults] = useState([]);
	const [isLoadingChat, setIsLoadingChat] = useState(false);
	const [typingUserIds, setTypingUserIds] = useState(new Set());
	const [profileDialogOpen, setProfileDialogOpen] = useState(false);
	const [profileData, setProfileData] = useState(null);
	const [profileFriendStatus, setProfileFriendStatus] = useState("none");
	const [page, setPage] = useState(1);
	const [hasMore, setHasMore] = useState(false);
	const [isLoadingMore, setIsLoadingMore] = useState(false);

	const [isUploadingImage, setIsUploadingImage] = useState(false);
	const fileInputRef = useRef(null);

	const [inspectedMessage, setInspectedMessage] = useState(null);
	const [copyStatus, setCopyStatus] = useState("idle");

	const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
	const [vpHeight, setVpHeight] = useState(typeof window !== "undefined" ? window.innerHeight : 800);

	const typingTimeoutRef = useRef(null);
	const messagesEndRef = useRef(null);
	const activeChatRef = useRef(null);

	const selfId = String(user?.id || user?._id || "");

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
		return (recentChats || []).filter((c) => (c.unreadCount || 0) > 0).length;
	}, [recentChats]);

	const displayedRecentChats = useMemo(() => {
		const q = deferredSearchQuery.trim().toLowerCase();
		if (q) {
			return (recentChats || []).filter((c) =>
				(c.friend?.name || "").toLowerCase().includes(q)
			);
		}
		if (inboxFilter === "unread") {
			return (recentChats || []).filter(
				(c) => (c.unreadCount || 0) > 0 || (activeChat && idOf(c.friend) === idOf(activeChat))
			);
		}
		return recentChats || [];
	}, [recentChats, inboxFilter, activeChat, deferredSearchQuery]);

	const extraSearchResults = useMemo(() => {
		if (!deferredSearchQuery.trim()) return [];
		const matchedRecentIds = new Set(displayedRecentChats.map((c) => String(idOf(c.friend))));
		return (searchResults || []).filter((u) => !matchedRecentIds.has(String(idOf(u))));
	}, [searchResults, displayedRecentChats, deferredSearchQuery]);

	const handleSelectConversation = (partner) => {
		setActiveChat(partner);
		setSearchQuery("");
		setSearchResults([]);
		const partnerId = idOf(partner);
		if (partnerId) {
			navigate(`/messages?userId=${partnerId}`);
		}
	};

	const handleBackToInbox = () => {
		setActiveChat(null);
		navigate("/messages");
	};

	// Listen to popstate (browser/hardware back button)
	useEffect(() => {
		const handlePopState = () => {
			const searchParams = new URLSearchParams(window.location.search);
			const userIdParam = searchParams.get("userId");
			if (!userIdParam) {
				setActiveChat(null);
			}
		};
		window.addEventListener("popstate", handlePopState);
		return () => window.removeEventListener("popstate", handlePopState);
	}, []);

	// Synchronize URL search params and location.state with activeChat
	useEffect(() => {
		const searchParams = new URLSearchParams(location.search);
		const queryUserId = searchParams.get("userId");
		const targetId = location.state?.targetUserId || queryUserId;

		if (targetId && user) {
			const currentChatId = idOf(activeChat);
			if (currentChatId !== targetId) {
				const found = (recentChats || []).find(c => idOf(c.friend) === targetId)?.friend
					|| (friends || []).find(f => idOf(f) === targetId);

				if (found) {
					setActiveChat(found);
				} else {
					apiFetch(`/api/profile/${targetId}`)
						.then(res => res && res.ok ? res.json() : null)
						.then(data => {
							if (data && (data._id || data.id)) {
								setActiveChat(data);
							}
						})
						.catch(err => console.error("Error fetching target user", err));
				}
			}

			if (!queryUserId && targetId) {
				navigate(`/messages?userId=${targetId}`, { replace: true, state: {} });
			}
		} else if (!targetId) {
			if (isMobile && activeChat) {
				setActiveChat(null);
			}
		}
	}, [location.search, location.state, user, recentChats, friends, isMobile, activeChat, navigate]);

	useEffect(() => {
		activeChatRef.current = activeChat;
		if (activeChat) {
			localStorage.setItem("activeChat", JSON.stringify(activeChat));
		} else {
			localStorage.removeItem("activeChat");
		}
	}, [activeChat]);

	useEffect(() => {
		if (!user) return;
		
		Promise.all([
			apiFetch(`/api/friends/${user.id}`).then(res => res.json()),
			apiFetch(`/api/messages/recent/${user.id}`).then(res => res.json())
		]).then(([friendsData, chatsData]) => {
			setFriends(friendsData.friends || []);
			setRecentChats(chatsData || []);
		}).catch(console.error);

		const myId = String(user.id || user._id);
		const seenMessageIds = new Set();
		const handlePrivateMessage = (msg) => {
			if (!msg || !msg.sender || !msg.receiver) return;
			const msgId = idOf(msg);
			if (msgId) {
				if (seenMessageIds.has(msgId)) return;
				seenMessageIds.add(msgId);
			}
			const isMine = idOf(msg.sender) === myId;
			const otherUser = isMine ? msg.receiver : msg.sender;
			const otherId = idOf(otherUser);
			const current = activeChatRef.current;
			const isActive = Boolean(current) && idOf(current) === otherId;

			if (isActive) {
				setMessages(prev => mergeMessage(prev, msg, { selfId: myId }));

				if (!isMine) {
					Promise.resolve(apiFetch(`/api/messages/read/${user.id}/${otherId}`, { method: "PUT" }))
						.then(() => notifyChatRead(otherId))
						.catch(console.error);
				}
			}

			setRecentChats(prev => {
				const existingIndex = prev.findIndex(c => idOf(c.friend) === otherId);
				const existing = existingIndex >= 0 ? prev[existingIndex] : null;
				if (existing && idOf(existing.lastMessage) === idOf(msg)) return prev;

				const newChats = [...prev];
				const newChatObj = {
					friend: existing?.friend || otherUser,
					lastMessage: msg,
					unreadCount: isActive ? 0 : (existing?.unreadCount || 0) + (isMine ? 0 : 1)
				};

				if (existingIndex >= 0) {
					newChats.splice(existingIndex, 1);
				}
				
				newChats.unshift(newChatObj);
				return newChats;
			});
		};

		const handleOnlineUsers = (users) => setOnlineUsers(users);

		const handleTyping = ({ senderId }) => {
			setTypingUserIds(prev => new Set(prev).add(senderId));
		};

		const handleStopTyping = ({ senderId }) => {
			setTypingUserIds(prev => {
				const next = new Set(prev);
				next.delete(senderId);
				return next;
			});
		};

		const handleMessagesRead = ({ readerId }) => {
			setMessages(prev => prev.map(m => 
				(m.receiver === readerId || m.receiver?._id === readerId) ? { ...m, read: true } : m
			));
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
	}, [user]);

	useEffect(() => {
		if (activeChat && user) {
			let cancelled = false;
			const partnerId = idOf(activeChat);
			setIsLoadingChat(true);
			setPage(1);
			setHasMore(false);

			setRecentChats(prev => prev.map(c =>
				idOf(c.friend) === partnerId && c.unreadCount ? { ...c, unreadCount: 0 } : c
			));
			notifyChatRead(partnerId, { optimistic: true });

			apiFetch(`/api/messages/${user.id}/${partnerId}?page=1&limit=50`)
				.then(res => res.json())
				.then(data => {
					if (cancelled) return;
					setMessages(data.messages || []);
					setHasMore(data.hasMore || false);
					notifyChatRead(partnerId);
				})
				.catch(console.error)
				.finally(() => { if (!cancelled) setIsLoadingChat(false); });
			return () => { cancelled = true; };
		}
	}, [activeChat, user]);

	const activeChatId = idOf(activeChat);
	useEffect(() => markChatVisible(activeChatId), [activeChatId]);

	const loadMoreMessages = async () => {
		const partnerId = idOf(activeChat);
		if (!hasMore || isLoadingMore || !activeChat || !user || !partnerId) return;
		
		setIsLoadingMore(true);
		const nextPage = page + 1;
		
		try {
			const res = await apiFetch(`/api/messages/${user.id}/${partnerId}?page=${nextPage}&limit=50`);
			const data = await res.json();
			
			setMessages(prev => [...(data.messages || []), ...prev]);
			setHasMore(data.hasMore || false);
			setPage(nextPage);
		} catch (err) {
			console.error("Error loading older messages", err);
		} finally {
			setIsLoadingMore(false);
		}
	};

	useEffect(() => {
		if (!isLoadingMore) {
			messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
		}
	}, [messages, typingUserIds, isLoadingMore]);

	// Viewport & Virtual Keyboard awareness
	useEffect(() => {
		const handleResize = () => {
			if (typeof window !== "undefined" && window.visualViewport) {
				const curHeight = window.visualViewport.height;
				setVpHeight(curHeight);
				const keyboardOffset = Math.max(0, window.innerHeight - curHeight);
				setIsKeyboardOpen(keyboardOffset > 80);
			} else if (typeof window !== "undefined") {
				setVpHeight(window.innerHeight);
				setIsKeyboardOpen(false);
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
	}, []);

	// Auto-scroll on virtual keyboard toggle
	useEffect(() => {
		if (isKeyboardOpen) {
			const timer = setTimeout(() => {
				messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
			}, 120);
			return () => clearTimeout(timer);
		}
	}, [isKeyboardOpen, vpHeight]);

	const sendMessageText = async (customText) => {
		const text = (typeof customText === "string" ? customText : newMessage).trim();
		const partnerId = idOf(activeChat);
		if (!text || !activeChat || !partnerId) return;

		socket.emit("stopTyping", partnerId);
		if (typingTimeoutRef.current) {
			clearTimeout(typingTimeoutRef.current);
		}
		
		const tempMsg = {
			sender: { ...user, _id: user.id },
			receiver: activeChat,
			content: text,
			timestamp: new Date().toISOString(),
			_id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			read: false,
		};
		setMessages(prev => [...prev, tempMsg]);

		if (typeof customText !== "string") {
			setNewMessage("");
		}

		setTimeout(() => {
			messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
		}, 50);

		try {
			const res = await apiFetch("/api/messages", {
				method: "POST",
				body: JSON.stringify({
					senderId: user.id,
					receiverId: partnerId,
					content: text
				})
			});
			if (res && res.ok === false) throw new Error("Failed to send message");
			const saved = res && typeof res.json === "function" ? await res.json().catch(() => null) : null;
			if (saved && saved._id && idOf(activeChatRef.current) === idOf(activeChat)) {
				setMessages(prev => mergeMessage(prev, saved, { selfId: String(user.id || user._id), tempId: tempMsg._id }));
			}
		} catch (error) {
			console.error("Error sending message:", error);
			setMessages(prev => prev.filter(m => m._id !== tempMsg._id));
		}
	};

	const handleSendMessage = (e) => {
		if (e?.preventDefault) e.preventDefault();
		sendMessageText();
	};

	const handleSendQuickLike = () => {
		sendMessageText("👍");
	};

	const handleImageUpload = async (e) => {
		const file = e.target.files?.[0];
		if (!file || !activeChat) return;

		if (!file.type.startsWith("image/")) {
			alert("Please select a valid image file (PNG, JPG, WebP, GIF).");
			return;
		}

		if (file.size > 10 * 1024 * 1024) {
			alert("Image file size exceeds 10MB limit.");
			return;
		}

		setIsUploadingImage(true);
		try {
			const formData = new FormData();
			formData.append("image", file);
			formData.append("type", "postAttachment");

			const res = await apiFetch("/api/upload/image", {
				method: "POST",
				body: formData
			});

			const data = await res.json();
			if (res.ok && data?.imageUrl) {
				await sendMessageText(data.imageUrl);
			} else {
				alert(data?.message || "Failed to upload image.");
			}
		} catch (err) {
			console.error("Image upload failed:", err);
			alert("Network error occurred while uploading image.");
		} finally {
			setIsUploadingImage(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	};

	const handleTypingChange = (e) => {
		setNewMessage(e.target.value);
		const partnerId = idOf(activeChat);
		if (partnerId) {
			socket.emit("typing", partnerId);
			if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
			typingTimeoutRef.current = setTimeout(() => {
				socket.emit("stopTyping", partnerId);
			}, 2000);
		}
	};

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

	const handleSearch = async (e) => {
		const query = e.target.value;
		setSearchQuery(query);
		if (!query.trim()) {
			setSearchResults([]);
			return;
		}
		try {
			const res = await apiFetch(`/api/friends/search/${query}`);
			const data = await res.json();
			setSearchResults((Array.isArray(data) ? data : []).filter(u => idOf(u) !== user.id));
		} catch (error) {
			console.error(error);
		}
	};

	const handleProfileClick = async () => {
		const partnerId = idOf(activeChat);
		if (!partnerId) return;
		try {
			const res = await apiFetch(`/api/profile/${partnerId}`);
			const data = await res.json();
			setProfileData(data);
			
			let status = "none";
			if (data.friendshipStatus) {
				status = data.friendshipStatus === "pending" ? "request_sent" : data.friendshipStatus;
			} else if (data.friends?.includes(user.id)) status = "friends";
			else if (data.friendRequests?.includes(user.id)) status = "request_sent";
			else if (data.sentFriendRequests?.includes(user.id)) status = "request_received";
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
					body: JSON.stringify({ requesterId: user.id, recipientId: profileData._id })
				});
				setProfileFriendStatus("request_sent");
			} else if (profileFriendStatus === "request_received") {
				await apiFetch(`/api/friends/accept`, {
					method: "POST",
					body: JSON.stringify({ userId: user.id, requesterId: profileData._id })
				});
				setProfileFriendStatus("friends");
			} else if (profileFriendStatus === "request_sent" || profileFriendStatus === "friends") {
				const endpoint = profileFriendStatus === "friends" ? "/api/friends/remove" : "/api/friends/reject";
				const payload = profileFriendStatus === "friends" ? { userId: user.id, friendId: profileData._id } : { userId: user.id, targetId: profileData._id };
				await apiFetch(endpoint, {
					method: "POST",
					body: JSON.stringify(payload)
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
				<Typography variant="h6" color="text.primary">Messages</Typography>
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
							"&::-webkit-scrollbar": { display: "none" }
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
										"&:hover": { bgcolor: "action.hover" }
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
												borderColor: "background.paper"
											}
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
											color: "text.primary"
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
										isSelected={Boolean(activeChat && idOf(activeChat) === partnerId)}
										isOnline={onlineUserSet.has(String(partnerId))}
										isTyping={typingUserIds.has(partnerId)}
										onSelect={handleSelectConversation}
									/>
								);
							})
						) : null}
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
							extraSearchResults.map(resultUser => (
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

				{!searchQuery && recentChats.length === 0 ? (
					<EmptyState
						type="no-messages"
						title="No recent chats"
						description="Search for a player or select a friend below to start messaging."
						compact
						bordered={false}
					/>
				) : null}

				{!searchQuery && recentChats.length > 0 && inboxFilter === "unread" && displayedRecentChats.length === 0 ? (
					<EmptyState
						type="no-messages"
						title="No unread messages."
						description="You are all caught up."
						compact
						bordered={false}
					/>
				) : null}

				{!searchQuery ? displayedRecentChats.map((chat) => {
					const partnerId = idOf(chat.friend);
					return (
						<ConversationRow
							key={partnerId}
							chat={chat}
							selfId={selfId}
							isSelected={Boolean(activeChat && idOf(activeChat) === partnerId)}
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

						{friends.length === 0 ? (
							<EmptyState
								type="no-buddies"
								title="You have no friends yet"
								description="Add club players to see them here and send messages."
								compact
								bordered={false}
							/>
						) : null}
						{friends.filter(f => !recentChatIdSet.has(String(idOf(f)))).map(friend => {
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
		const isActiveOnline = activeChat
			? onlineUserSet.has(String(idOf(activeChat)))
			: false;

		return (
			<Box sx={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", bgcolor: "background.paper", minWidth: 0 }}>
				{activeChat ? (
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
									aria-label={`View ${activeChat.name}'s profile details`}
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
											src={getOptimizedAvatar(activeChat.profilePic || "", 50)}
											alt={activeChat.name || "User Avatar"}
											sx={{ width: 40, height: 40 }}
										/>
									</Badge>
									<Box sx={{ minWidth: 0 }}>
										<Typography variant="subtitle1" noWrap color="text.primary">
											{activeChat.name}
										</Typography>
										<Typography
											variant="caption"
											sx={{
												display: "block",
												color: isActiveOnline ? "success.main" : "text.secondary",
											}}
										>
											{isActiveOnline ? "Online" : formatLastActive(activeChat.lastActive)}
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
							{isLoadingChat ? (
								<Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%" }}>
									<CircularProgress color="primary" size={28} />
								</Box>
							) : messages.length === 0 ? (
								<Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", textAlign: "center", gap: 1 }}>
									<Avatar
										src={getOptimizedAvatar(activeChat.profilePic || "", 120)}
										sx={{ width: 72, height: 72, mb: 1 }}
										alt={activeChat.name || "User Avatar"}
									/>
									<Typography variant="h6" color="text.primary">{activeChat.name}</Typography>
									<Typography variant="body2" color="text.secondary">
										{friendIdSet.has(String(idOf(activeChat))) ? "You are friends on GMU Badminton Connect" : "Not friends yet"}
									</Typography>
									{activeChat.checkInLocation && (
										<Typography variant="body2" color="text.secondary">
											Usually plays at {activeChat.checkInLocation}
										</Typography>
									)}
									{activeChat.homeUniversity && (
										<Typography variant="body2" color="text.secondary">
											Studied at {activeChat.homeUniversity}
										</Typography>
									)}
									<Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
										Say hi to {activeChat.name}.
									</Typography>
								</Box>
							) : (
								<>
									{!hasMore && (
										<Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", mt: 2, mb: 4, gap: 0.5 }}>
											<Avatar
												src={getOptimizedAvatar(activeChat.profilePic || "", 120)}
												sx={{ width: 64, height: 64, mb: 1 }}
												alt={activeChat.name || "User Avatar"}
											/>
											<Typography variant="h6" color="text.primary">{activeChat.name}</Typography>
											<Typography variant="body2" color="text.secondary">
												{friendIdSet.has(String(idOf(activeChat))) ? "You are friends on GMU Badminton Connect" : "Not friends yet"}
											</Typography>
											{activeChat.checkInLocation && (
												<Typography variant="body2" color="text.secondary">
													Usually plays at {activeChat.checkInLocation}
												</Typography>
											)}
											{activeChat.homeUniversity && (
												<Typography variant="body2" color="text.secondary">
													Studied at {activeChat.homeUniversity}
												</Typography>
											)}
										</Box>
									)}
									{hasMore && (
										<Box sx={{ display: "flex", justifyContent: "center", mb: 2 }}>
											<Button
												variant="outlined"
												size="small"
												onClick={loadMoreMessages}
												disabled={isLoadingMore}
											>
												{isLoadingMore ? "Loading..." : "Load older messages"}
											</Button>
										</Box>
									)}
									{(() => {
										let lastReadMsgIndex = -1;
										for (let i = messages.length - 1; i >= 0; i--) {
											const senderId = messages[i]?.sender?._id || messages[i]?.sender?.id || messages[i]?.sender;
											if (senderId === user.id && messages[i].read) {
												lastReadMsgIndex = i;
												break;
											}
										}

										return messages.map((msg, idx) => {
											const getSenderId = (m) => m?.sender?._id || m?.sender?.id || m?.sender;
											const isMe = getSenderId(msg) === user.id;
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
														justifyContent: isMe ? "flex-end" : "flex-start",
														mb: isNextSame ? 0.5 : 1.5,
														alignItems: "center",
														"&:hover .report-btn": { opacity: 1 }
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
																	display: { xs: "none", md: "inline-flex" }
																}}
																title="Report message"
																aria-label="Report message"
															>
																<FlagOutlinedIcon fontSize="small" />
															</IconButton>
														)}
														<Box
															onClick={() => setInspectedMessage(msg)}
															sx={{
																maxWidth: "75%",
																py: isThumbsUp ? 0.5 : 1,
																px: isThumbsUp ? 1 : 1.75,
																bgcolor: isThumbsUp ? "transparent" : (isMe ? "primary.main" : "action.hover"),
																color: isMe ? "primary.contrastText" : "text.primary",
																border: msg.isDeletedByAdmin ? "1px dashed" : "none",
																borderColor: msg.isDeletedByAdmin ? (isMe ? "primary.contrastText" : "error.main") : undefined,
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
															) : isImageUrl(msg.content) ? (
																<Box sx={{ display: "flex", flexDirection: "column" }}>
																	{/* Preserved body1 typography for accessibility and test selectors */}
																	<Typography variant="body1" sx={{ display: "none" }}>{msg.content}</Typography>
																	<Box
																		component="img"
																		src={msg.content}
																		alt="Shared attachment"
																		loading="lazy"
																		sx={{
																			maxWidth: "100%",
																			maxHeight: 280,
																			borderRadius: 1,
																			display: "block",
																			objectFit: "cover"
																		}}
																	/>
																</Box>
															) : isThumbsUp ? (
																<Typography variant="body1" sx={{ fontSize: "2rem", lineHeight: 1, py: 0.25, userSelect: "none" }}>
																	👍
																</Typography>
															) : (
																<Typography variant="body1">{msg.content}</Typography>
															)}
															{!isNextSame && (isMe && (!msg.read || idx === lastReadMsgIndex)) && (
																<Box sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center", mt: 0.5, gap: 0.75 }}>
																	{isMe && !msg.read && (
																		<Typography variant="caption" sx={{ opacity: 0.75, color: "inherit" }}>
																			Sent
																		</Typography>
																	)}
																	{isMe && idx === lastReadMsgIndex && (
																		<Avatar src={getOptimizedAvatar(activeChat.profilePic || "", 20)} sx={{ width: 14, height: 14 }} alt="User Avatar" />
																	)}
																</Box>
															)}
														</Box>
													</Box>
												</Fragment>
											);
										});
									})()}
									{typingUserIds.has(idOf(activeChat)) && (
										<Box sx={{ display: "flex", justifyContent: "flex-start", mb: 1.5, alignItems: "flex-end", gap: 1 }}>
											<Avatar src={getOptimizedAvatar(activeChat.profilePic, 30)} sx={{ width: 24, height: 24 }} alt="User Avatar" />
											<Box sx={{
												px: 1.75,
												py: 1,
												borderRadius: "16px 16px 16px 4px",
												bgcolor: "action.hover",
												color: "text.secondary",
											}}>
												<Typography variant="caption" color="text.secondary">
													{activeChat.name.split(" ")[0]} is typing...
												</Typography>
											</Box>
										</Box>
									)}
									<div ref={messagesEndRef} />
								</>
							)}
						</Box>

						{/* Composer Form (a deleted account can't be messaged) */}
						{activeChat?.unavailable ? (
							<Box sx={{ p: 2, borderTop: "1px solid", borderColor: "divider", textAlign: "center" }}>
								<Typography variant="body2" color="text.secondary">
									This account is no longer available. You can't reply.
								</Typography>
							</Box>
						) : (
						<Box
							component="form"
							onSubmit={handleSendMessage}
							sx={{
								p: { xs: 1, sm: 1.5 },
								pb: isKeyboardOpen
									? 1
									: { xs: "calc(8px + env(safe-area-inset-bottom, 0px))", md: 1.5 },
								borderTop: "1px solid",
								borderColor: "divider",
								display: "flex",
								gap: 1,
								bgcolor: "background.paper",
								alignItems: "center",
								flexShrink: 0
							}}
						>
							{/* Attachment Button & Hidden File Input */}
							<Tooltip title="Attach photo">
								<span>
									<IconButton
										type="button"
										aria-label="Attach photo or image"
										disabled={isUploadingImage || !activeChat}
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
										{isUploadingImage ? (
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
								accept="image/*"
								style={{ display: "none" }}
								onChange={handleImageUpload}
							/>

							{/* Message Input */}
							<OutlinedInput
								fullWidth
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
									if (e.key === "Enter" && !e.shiftKey) {
										e.preventDefault();
										handleSendMessage(e);
									}
								}}
								inputProps={{ "aria-label": "Type a message" }}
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
											disabled={!activeChat}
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

	const mobilePaneHeight = isKeyboardOpen
		? `${Math.max(260, vpHeight - layout.appBarHeight - 24)}px`
		: activeChat
			? `${Math.max(360, vpHeight - layout.appBarHeight - layout.bottomNavHeight - 40)}px`
			: `${Math.max(360, vpHeight - layout.appBarHeight - layout.bottomNavHeight - 104)}px`;

	return (
		<Box sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
			<PageHeader
				title="Messages"
				subtitle="Direct conversations with club members."
				sx={{
					mb: 2,
					display: { xs: activeChat ? "none" : "block", md: "block" },
				}}
			/>

			<Paper
				variant="outlined"
				sx={{
					display: "flex",
					width: "100%",
					height: {
						xs: mobilePaneHeight,
						md: `calc(100vh - ${layout.appBarHeight}px - 168px)`,
					},
					minHeight: { md: 500 },
					overflow: "hidden",
					position: "relative",
					boxShadow: 1,
					bgcolor: "background.paper",
				}}
			>
				{isMobile ? (
					!activeChat ? renderSidebar() : renderConversation()
				) : (
					<>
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
							{renderConversation()}
						</Box>
					</>
				)}
			</Paper>

			{/* Tap-to-Inspect Message Sheet */}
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
						}
					}
				}}
			>
				{inspectedMessage && (() => {
					const senderId = inspectedMessage?.sender?._id || inspectedMessage?.sender?.id || inspectedMessage?.sender;
					const isSenderMe = senderId === user?.id;
					const senderName = isSenderMe ? "You" : (activeChat?.name || "Partner");
					const preciseTime = inspectedMessage.timestamp
						? new Date(inspectedMessage.timestamp).toLocaleString(undefined, {
							dateStyle: "full",
							timeStyle: "medium"
						})
						: "";

					return (
						<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
							{/* Top Drag Handle Pill */}
							<Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 0.5 }} />

							{/* Sheet Header */}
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
									sx={{ color: "text.secondary" }}
								>
									<CloseIcon fontSize="small" />
								</IconButton>
							</Box>

							{/* Content Preview */}
							<Paper
								variant="outlined"
								sx={{
									p: 1.5,
									bgcolor: "background.default",
									maxHeight: 180,
									overflowY: "auto",
									wordBreak: "break-word"
								}}
							>
								{isImageUrl(inspectedMessage.content) ? (
									<Box
										component="img"
										src={inspectedMessage.content}
										alt="Shared attachment"
										sx={{ maxWidth: "100%", maxHeight: 150, borderRadius: 1, display: "block", mx: "auto" }}
									/>
								) : (
									<Typography variant="body2" sx={{ whiteSpace: "pre-wrap", color: "text.primary" }}>
										{inspectedMessage.content}
									</Typography>
								)}
							</Paper>

							{/* Action Buttons */}
							<Box sx={{ display: "flex", gap: 1, mt: 0.5 }}>
								<Button
									variant="outlined"
									fullWidth
									color={copyStatus === "copied" ? "success" : "inherit"}
									onClick={() => handleCopyMessageText(inspectedMessage.content)}
								>
									{copyStatus === "copied" ? "✓ Copied to clipboard" : "Copy Text"}
								</Button>

								{!isSenderMe && !inspectedMessage.isDeletedByAdmin && (
									<Button
										variant="outlined"
										color="error"
										fullWidth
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
						}
					}
				}}
			>
				<DialogContent sx={{ p: 0, position: "relative", overflowY: "auto" }}>
					{/* Cover Header */}
					<Box sx={{
						height: 112,
						bgcolor: "primary.main",
						backgroundImage: profileData?.coverPic ? `url(${profileData.coverPic})` : "none",
						backgroundSize: "cover",
						backgroundPosition: "center",
						position: "relative"
					}}>
						<IconButton
							onClick={() => setProfileDialogOpen(false)}
							aria-label="Close profile dialog"
							sx={{
								position: "absolute",
								top: 8,
								right: 8,
								color: "text.primary",
								bgcolor: "background.paper",
								boxShadow: 2,
								"&:hover": { bgcolor: "action.hover" },
								zIndex: 10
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
									bgcolor: "background.default"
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

							{/* Details */}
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
							onClick={() => setProfileDialogOpen(false)}
						>
							View Full Profile
						</Button>
						{user && user.id !== profileData._id && (
							<Button
								variant="outlined"
								fullWidth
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
		</Box>
	);
};

export default Messages;
