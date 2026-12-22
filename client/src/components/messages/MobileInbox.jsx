// client/src/components/messages/MobileInbox.jsx
import { memo, useLayoutEffect, useRef, useState } from "react";
import {
	Avatar,
	Badge,
	Box,
	Button,
	ButtonBase,
	Chip,
	IconButton,
	InputBase,
	Skeleton,
	Typography,
	useTheme,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import GroupAddOutlinedIcon from "@mui/icons-material/GroupAddOutlined";
import GroupRow from "./GroupRow";
import { getOptimizedAvatar } from "../../utils/image";
import { idOf } from "../../utils/chatState";
import { layout } from "../../theme";
import { formatInboxPreview, formatRelativeTime } from "./messageUtils";

const MobileInboxRow = memo(function MobileInboxRow({
	chat,
	selfId,
	isOnline,
	isTyping,
	onSelect,
}) {
	const friend = chat.friend || {};
	const name = friend.name || "Badminton Player";
	const unreadCount = Number(chat.unreadCount) || 0;
	const hasUnread = unreadCount > 0;
	const lastTimestamp = chat.lastMessage?.timestamp || chat.lastMessage?.createdAt;

	return (
		<Box role="listitem" sx={{ width: "100%" }}>
			<ButtonBase
				onClick={() => onSelect(friend)}
				aria-label={`Conversation with ${name}`}
				sx={{
					width: "100%",
					minHeight: 72,
					px: 2,
					py: 1,
					display: "flex",
					alignItems: "center",
					justifyContent: "flex-start",
					gap: 1.5,
					textAlign: "left",
					boxSizing: "border-box",
					transition: "background-color 120ms ease",
					"&:active": { bgcolor: "action.hover" },
					"@media (hover: hover)": {
						"&:hover": { bgcolor: "action.hover" },
					},
					"&.Mui-focusVisible": {
						outline: "2px solid",
						outlineColor: "primary.main",
						outlineOffset: -2,
					},
				}}
			>
				<Badge
					color="success"
					variant="dot"
					invisible={!isOnline}
					overlap="circular"
					anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
					slotProps={{
						badge: {
							"aria-label": isOnline ? "Online" : undefined,
							role: isOnline ? "img" : undefined,
						},
					}}
					sx={{
						flexShrink: 0,
						"& .MuiBadge-dot": {
							width: 14,
							height: 14,
							borderRadius: "50%",
							border: "2.5px solid",
							borderColor: "background.paper",
						},
					}}
				>
					<Avatar
						src={getOptimizedAvatar(friend.profilePic || "", 72)}
						alt=""
						sx={{
							width: 56,
							height: 56,
							bgcolor: "primary.main",
							color: "primary.contrastText",
							fontWeight: 700,
							fontSize: "1.125rem",
						}}
					>
						{name.charAt(0).toUpperCase()}
					</Avatar>
				</Badge>

				<Box sx={{ flex: 1, minWidth: 0 }}>
					<Typography
						noWrap
						sx={{
							fontSize: "1rem",
							lineHeight: 1.35,
							fontWeight: hasUnread ? 700 : 600,
							color: "text.primary",
						}}
					>
						{name}
					</Typography>
					{isTyping ? (
						<Typography
							noWrap
							sx={{
								fontSize: "0.875rem",
								lineHeight: 1.4,
								color: "primary.main",
								fontWeight: 600,
							}}
						>
							typing...
						</Typography>
					) : (
						<Typography
							noWrap
							sx={{
								fontSize: "0.875rem",
								lineHeight: 1.4,
								color: hasUnread ? "text.primary" : "text.secondary",
								fontWeight: hasUnread ? 600 : 400,
							}}
						>
							{formatInboxPreview(chat, selfId)}
						</Typography>
					)}
				</Box>

				<Box
					sx={{
						display: "flex",
						flexDirection: "column",
						alignItems: "flex-end",
						justifyContent: "center",
						gap: 0.75,
						flexShrink: 0,
						ml: 0.5,
					}}
				>
					{lastTimestamp ? (
						<Typography
							variant="caption"
							sx={{
								color: hasUnread ? "primary.main" : "text.secondary",
								fontWeight: hasUnread ? 600 : 400,
								whiteSpace: "nowrap",
							}}
						>
							{formatRelativeTime(lastTimestamp)}
						</Typography>
					) : null}
					{hasUnread ? (
						<Box
							role="img"
							aria-label={unreadCount === 1 ? "1 unread message" : `${unreadCount} unread messages`}
							sx={{
								width: 10,
								height: 10,
								borderRadius: "50%",
								bgcolor: "primary.main",
							}}
						/>
					) : null}
				</Box>
			</ButtonBase>
		</Box>
	);
});

const MobileFriendRow = memo(function MobileFriendRow({
	person,
	subtitle,
	isOnline = false,
	onSelect,
}) {
	const name = person?.name || "Badminton Player";
	return (
		<Box role="listitem" sx={{ width: "100%" }}>
			<ButtonBase
				onClick={() => onSelect(person)}
				aria-label={`Conversation with ${name}`}
				sx={{
					width: "100%",
					minHeight: 64,
					px: 2,
					py: 1,
					display: "flex",
					alignItems: "center",
					justifyContent: "flex-start",
					gap: 1.5,
					textAlign: "left",
					boxSizing: "border-box",
					transition: "background-color 120ms ease",
					"&:active": { bgcolor: "action.hover" },
					"@media (hover: hover)": {
						"&:hover": { bgcolor: "action.hover" },
					},
					"&.Mui-focusVisible": {
						outline: "2px solid",
						outlineColor: "primary.main",
						outlineOffset: -2,
					},
				}}
			>
				<Badge
					color="success"
					variant="dot"
					invisible={!isOnline}
					overlap="circular"
					anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
					slotProps={{
						badge: {
							"aria-label": isOnline ? "Online" : undefined,
							role: isOnline ? "img" : undefined,
						},
					}}
					sx={{
						flexShrink: 0,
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
						src={getOptimizedAvatar(person?.profilePic || "", 60)}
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
						noWrap
						sx={{
							fontSize: "1rem",
							lineHeight: 1.35,
							fontWeight: 600,
							color: "text.primary",
						}}
					>
						{name}
					</Typography>
					{subtitle ? (
						<Typography
							noWrap
							sx={{
								fontSize: "0.875rem",
								lineHeight: 1.4,
								color: "text.secondary",
							}}
						>
							{subtitle}
						</Typography>
					) : null}
				</Box>
			</ButtonBase>
		</Box>
	);
});

function InboxSkeletonRows() {
	return (
		<Box aria-label="Loading conversations" aria-busy="true" sx={{ width: "100%" }}>
			{[0, 1, 2, 3, 4, 5].map((i) => (
				<Box
					key={i}
					sx={{
						minHeight: 72,
						px: 2,
						py: 1,
						display: "flex",
						alignItems: "center",
						gap: 1.5,
					}}
				>
					<Skeleton variant="circular" width={56} height={56} sx={{ flexShrink: 0 }} />
					<Box sx={{ flex: 1, minWidth: 0 }}>
						<Skeleton variant="text" width={i % 2 === 0 ? "48%" : "60%"} height={22} />
						<Skeleton variant="text" width={i % 2 === 0 ? "78%" : "64%"} height={18} />
					</Box>
					<Skeleton variant="text" width={28} height={16} sx={{ flexShrink: 0 }} />
				</Box>
			))}
		</Box>
	);
}

export default function MobileInbox({
	selfId,
	recentChats,
	displayedRecentChats,
	friendsWithoutChat,
	onlineFriends,
	onlineUserSet,
	typingUserIds,
	inboxFilter,
	onFilterChange,
	unreadChatsCount,
	searchQuery,
	onSearchChange,
	onClearSearch,
	extraSearchResults,
	isSearching,
	hasInboxCache,
	inboxLoaded,
	isLoadingInbox,
	inboxError,
	onRetryInbox,
	friendsLoaded,
	onSelectConversation,
	savedScrollTopRef,
	inboxItems = null,
	hasGroups = false,
	onOpenGroup,
	onNewGroup,
}) {
	// Without inboxItems (older callers and tests) the list is just the one-to-one chats.
	const items = inboxItems || displayedRecentChats.map((chat) => ({ kind: "direct", key: `direct:${idOf(chat.friend)}`, source: chat }));
	const groupItems = items.filter((i) => i.kind === "group");
	const theme = useTheme();
	const scrollRef = useRef(null);
	const searchInputRef = useRef(null);
	const [isScrolled, setIsScrolled] = useState(false);

	// Restore previous inbox scroll position before first paint when returning from a chat.
	useLayoutEffect(() => {
		const el = scrollRef.current;
		const saved = savedScrollTopRef?.current || 0;
		if (el && saved > 0) {
			el.scrollTop = saved;
		}
	}, [savedScrollTopRef]);

	const handleScroll = (e) => {
		const top = e.currentTarget.scrollTop;
		if (savedScrollTopRef) {
			savedScrollTopRef.current = top;
		}
		const nextScrolled = top > 44;
		setIsScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));
	};

	const handleNewMessage = () => {
		if (scrollRef.current) {
			scrollRef.current.scrollTop = 0;
			if (savedScrollTopRef) savedScrollTopRef.current = 0;
		}
		searchInputRef.current?.focus();
	};

	const trimmedSearch = searchQuery.trim();
	const pillBg = theme.palette.mode === "dark" ? theme.palette.grey[800] : theme.palette.grey[100];
	const showSkeleton = !hasInboxCache && isLoadingInbox && !inboxLoaded;
	const showFatalError = !hasInboxCache && Boolean(inboxError) && !isLoadingInbox;
	const showEmptyInbox = inboxLoaded && recentChats.length === 0 && !hasGroups && !trimmedSearch;
	const showUnreadEmpty =
		inboxLoaded &&
		!trimmedSearch &&
		(recentChats.length > 0 || hasGroups) &&
		inboxFilter === "unread" &&
		items.length === 0;

	return (
		<Box
			data-testid="mobile-inbox"
			sx={{
				height: `calc(100dvh - ${layout.bottomNavHeight}px - env(safe-area-inset-bottom, 0px))`,
				"@supports not (height: 100dvh)": {
					height: `calc(100vh - ${layout.bottomNavHeight}px - env(safe-area-inset-bottom, 0px))`,
				},
				width: "100%",
				display: "flex",
				flexDirection: "column",
				bgcolor: "background.paper",
				overflow: "hidden",
				position: "relative",
			}}
		>
			{/* Compact title bar that fades in once the large title scrolls out of view */}
			<Box
				aria-hidden={!isScrolled}
				sx={{
					position: "absolute",
					top: 0,
					left: 0,
					right: 0,
					zIndex: 2,
					pt: "env(safe-area-inset-top, 0px)",
					bgcolor: "background.paper",
					borderBottom: "1px solid",
					borderColor: "divider",
					opacity: isScrolled ? 1 : 0,
					pointerEvents: isScrolled ? "auto" : "none",
					transition: "opacity 150ms ease",
				}}
			>
				<Box
					sx={{
						height: 48,
						px: 2,
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
					}}
				>
					{/* Scrolled: New group on the left keeps the title centred; otherwise an empty slot. */}
					{onNewGroup ? (
						<IconButton
							tabIndex={isScrolled ? 0 : -1}
							aria-label="New group"
							onClick={onNewGroup}
							sx={{ width: 44, height: 44, color: "text.primary", "&:active": { bgcolor: "action.hover" } }}
						>
							<GroupAddOutlinedIcon fontSize="small" />
						</IconButton>
					) : (
						<Box sx={{ width: 44 }} aria-hidden="true" />
					)}
					<Typography
						component="span"
						sx={{
							fontSize: "1.0625rem",
							fontWeight: 700,
							color: "text.primary",
						}}
					>
						Chats
					</Typography>
					<IconButton
						tabIndex={isScrolled ? 0 : -1}
						aria-label="New message"
						onClick={handleNewMessage}
						sx={{
							width: 44,
							height: 44,
							color: "text.primary",
							"&:active": { bgcolor: "action.hover" },
						}}
					>
						<EditOutlinedIcon fontSize="small" />
					</IconButton>
				</Box>
			</Box>

			{/* Single scroll container for the entire inbox */}
			<Box
				ref={scrollRef}
				data-testid="mobile-inbox-scroller"
				onScroll={handleScroll}
				sx={{
					flex: 1,
					minHeight: 0,
					overflowY: "auto",
					WebkitOverflowScrolling: "touch",
					overscrollBehaviorY: "contain",
					pt: "env(safe-area-inset-top, 0px)",
					pb: 2,
				}}
			>
				{/* Large title + New message button */}
				<Box
					sx={{
						px: 2,
						pt: 1.5,
						pb: 1.25,
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 1,
					}}
				>
					<Typography
						component="h1"
						sx={{
							// Takes the free space, so the buttons sit together on the right.
							flex: 1,
							fontSize: "1.75rem",
							fontWeight: 700,
							lineHeight: 1.2,
							letterSpacing: "-0.02em",
							color: "text.primary",
						}}
					>
						Chats
					</Typography>
					<IconButton
						aria-label="New message"
						onClick={handleNewMessage}
						sx={{
							width: 44,
							height: 44,
							minWidth: 44,
							minHeight: 44,
							bgcolor: pillBg,
							color: "text.primary",
							flexShrink: 0,
							"&:active": { bgcolor: "action.selected" },
							"@media (hover: hover)": {
								"&:hover": { bgcolor: "action.hover" },
							},
						}}
					>
						<EditOutlinedIcon fontSize="small" />
					</IconButton>
					{onNewGroup ? (
						<IconButton
							aria-label="New group"
							onClick={onNewGroup}
							sx={{ width: 44, height: 44, minWidth: 44, minHeight: 44, bgcolor: pillBg, color: "text.primary", flexShrink: 0 }}
						>
							<GroupAddOutlinedIcon fontSize="small" />
						</IconButton>
					) : null}
				</Box>

				{/* Search pill */}
				<Box sx={{ px: 2, pb: 1.5 }}>
					<Box
						sx={{
							display: "flex",
							alignItems: "center",
							bgcolor: pillBg,
							borderRadius: "9999px",
							px: 1.5,
							minHeight: 44,
							gap: 1,
							"&:focus-within": {
								boxShadow: `inset 0 0 0 1.5px ${theme.palette.primary.main}`,
							},
						}}
					>
						<SearchIcon fontSize="small" sx={{ color: "text.secondary", flexShrink: 0 }} aria-hidden="true" />
						<InputBase
							inputRef={searchInputRef}
							fullWidth
							placeholder="Search"
							value={searchQuery}
							onChange={onSearchChange}
							inputProps={{
								"aria-label": "Search users",
								type: "search",
							}}
							sx={{
								fontSize: "1rem",
								color: "text.primary",
								"& .MuiInputBase-input": {
									fontSize: "1rem",
									py: 1,
								},
							}}
						/>
						{searchQuery ? (
							<IconButton
								size="small"
								aria-label="Clear search"
								onClick={() => {
									onClearSearch?.();
									searchInputRef.current?.focus();
								}}
								sx={{
									width: 44,
									height: 44,
									mr: -1,
									color: "text.secondary",
								}}
							>
								<CloseIcon fontSize="small" />
							</IconButton>
						) : null}
					</Box>
				</Box>

				{/* All / Unread filter chips */}
				{!trimmedSearch ? (
					<Box sx={{ display: "flex", gap: 1, px: 2, pb: 1.5 }}>
						<Chip
							label="All"
							clickable
							aria-label="Show all messages"
							aria-pressed={inboxFilter === "all"}
							onClick={() => onFilterChange("all")}
							color={inboxFilter === "all" ? "primary" : "default"}
							variant={inboxFilter === "all" ? "filled" : "outlined"}
							sx={{
								minHeight: 44,
								borderRadius: "9999px",
								px: 0.75,
								fontSize: "0.875rem",
								fontWeight: 600,
							}}
						/>
						<Chip
							label={unreadChatsCount > 0 ? `Unread (${unreadChatsCount})` : "Unread"}
							clickable
							aria-label={`Show unread messages${unreadChatsCount > 0 ? ` (${unreadChatsCount})` : ""}`}
							aria-pressed={inboxFilter === "unread"}
							onClick={() => onFilterChange("unread")}
							color={inboxFilter === "unread" ? "primary" : "default"}
							variant={inboxFilter === "unread" ? "filled" : "outlined"}
							sx={{
								minHeight: 44,
								borderRadius: "9999px",
								px: 0.75,
								fontSize: "0.875rem",
								fontWeight: 600,
							}}
						/>
					</Box>
				) : null}

				{/* Optional online friends strip */}
				{!trimmedSearch && onlineFriends.length > 0 ? (
					<Box
						aria-label="Active now"
						sx={{
							display: "flex",
							gap: 1.5,
							overflowX: "auto",
							px: 2,
							pb: 1.5,
							scrollbarWidth: "none",
							"&::-webkit-scrollbar": { display: "none" },
						}}
					>
						{onlineFriends.map((friend) => {
							const fid = idOf(friend);
							const fullName = friend.name || "Player";
							const firstName = fullName.split(" ")[0];
							return (
								<ButtonBase
									key={fid}
									onClick={() => onSelectConversation(friend)}
									aria-label={`Chat with ${fullName}`}
									sx={{
										display: "flex",
										flexDirection: "column",
										alignItems: "center",
										flexShrink: 0,
										width: 64,
										minHeight: 44,
										py: 0.5,
										borderRadius: 2,
										"&:active": { bgcolor: "action.hover" },
									}}
								>
									<Badge
										color="success"
										variant="dot"
										overlap="circular"
										anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
										sx={{
											"& .MuiBadge-dot": {
												width: 14,
												height: 14,
												borderRadius: "50%",
												border: "2.5px solid",
												borderColor: "background.paper",
											},
										}}
									>
										<Avatar
											src={getOptimizedAvatar(friend.profilePic || "", 64)}
											alt=""
											sx={{
												width: 52,
												height: 52,
												bgcolor: "primary.main",
												color: "primary.contrastText",
												fontWeight: 700,
											}}
										>
											{fullName.charAt(0).toUpperCase()}
										</Avatar>
									</Badge>
									<Typography
										variant="caption"
										noWrap
										sx={{
											maxWidth: 64,
											mt: 0.5,
											color: "text.primary",
											fontWeight: 500,
											textAlign: "center",
										}}
									>
										{firstName}
									</Typography>
								</ButtonBase>
							);
						})}
					</Box>
				) : null}

				{/* Search results mode */}
				{trimmedSearch ? (
					<Box sx={{ width: "100%" }}>
						{groupItems.length > 0 ? (
							<Box role="list" aria-label="Matching groups">
								{groupItems.map((item) => (
									<GroupRow key={item.key} item={item} onSelect={onOpenGroup} />
								))}
							</Box>
						) : null}
						{displayedRecentChats.length > 0 ? (
							<Box role="list" aria-label="Matching conversations">
								{displayedRecentChats.map((chat) => {
									const partnerId = idOf(chat.friend);
									return (
										<MobileInboxRow
											key={partnerId}
											chat={chat}
											selfId={selfId}
											isOnline={onlineUserSet.has(String(partnerId))}
											isTyping={typingUserIds.has(partnerId)}
											onSelect={onSelectConversation}
										/>
									);
								})}
							</Box>
						) : null}

						<Typography
							variant="overline"
							color="text.secondary"
							sx={{ display: "block", px: 2, pt: 1.5, pb: 0.5 }}
						>
							People
						</Typography>

						{displayedRecentChats.length === 0 && extraSearchResults.length === 0 && !isSearching ? (
							<Box sx={{ px: 2, py: 4, textAlign: "center" }}>
								<Typography variant="body1" fontWeight={600} color="text.primary">
									No players found
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
									Try a different name.
								</Typography>
							</Box>
						) : (
							<Box role="list" aria-label="Search results">
								{extraSearchResults.map((person) => (
									<MobileFriendRow
										key={idOf(person)}
										person={person}
										subtitle={person.skillLevel}
										isOnline={onlineUserSet.has(String(idOf(person)))}
										onSelect={onSelectConversation}
									/>
								))}
							</Box>
						)}
					</Box>
				) : (
					<>
						{/* Conversations */}
						{showSkeleton ? (
							<InboxSkeletonRows />
						) : showFatalError ? (
							<Box sx={{ px: 2, py: 5, textAlign: "center" }}>
								<Typography variant="body1" fontWeight={600} color="text.primary">
									Could not load chats
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
									Check your connection and try again.
								</Typography>
								<Button
									variant="outlined"
									onClick={onRetryInbox}
									sx={{ minHeight: 44, px: 3 }}
								>
									Retry
								</Button>
							</Box>
						) : showEmptyInbox ? (
							<Box sx={{ px: 2, py: 5, textAlign: "center" }}>
								<Typography variant="body1" fontWeight={600} color="text.primary">
									No chats yet
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
									Search for a player or tap a friend below to start chatting.
								</Typography>
							</Box>
						) : showUnreadEmpty ? (
							<Box sx={{ px: 2, py: 5, textAlign: "center" }}>
								<Typography variant="body1" fontWeight={600} color="text.primary">
									No unread messages.
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
									You are all caught up.
								</Typography>
							</Box>
						) : items.length > 0 ? (
							<Box role="list" aria-label="Conversations">
								{items.map((item) => {
									if (item.kind === "group") return <GroupRow key={item.key} item={item} onSelect={onOpenGroup} />;
									const chat = item.source;
									const partnerId = idOf(chat.friend);
									return (
										<MobileInboxRow
											key={partnerId}
											chat={chat}
											selfId={selfId}
											isOnline={onlineUserSet.has(String(partnerId))}
											isTyping={typingUserIds.has(partnerId)}
											onSelect={onSelectConversation}
										/>
									);
								})}
							</Box>
						) : null}

						{/* Friends without a chat (loaded separately; never blocks chats) */}
						{inboxFilter === "all" && friendsLoaded && friendsWithoutChat.length > 0 ? (
							<Box sx={{ mt: 2 }}>
								<Typography
									variant="overline"
									color="text.secondary"
									sx={{ display: "block", px: 2, pb: 0.5 }}
								>
									Friends
								</Typography>
								<Box role="list" aria-label="Friends without a chat">
									{friendsWithoutChat.map((friend) => {
										const fid = idOf(friend);
										return (
											<MobileFriendRow
												key={fid}
												person={friend}
												isOnline={onlineUserSet.has(String(fid))}
												onSelect={onSelectConversation}
											/>
										);
									})}
								</Box>
							</Box>
						) : null}
					</>
				)}
			</Box>
		</Box>
	);
}
