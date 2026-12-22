// client/src/components/messages/GroupChat.jsx
// An open group chat: header with the group's name, the conversation with each sender's name,
// small notes for group changes, "Seen by" under the latest message, and the composer.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Alert, AvatarGroup, Avatar, Box, Button, ButtonBase, CircularProgress, IconButton, Menu, MenuItem, Snackbar, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import CloseIcon from "@mui/icons-material/Close";
import RemoveIcon from "@mui/icons-material/Remove";
import GroupSettings from "./GroupSettings";
import GroupReportDialog from "./GroupReportDialog";
import useGroupChat from "./useGroupChat";
import MessageBubble from "./MessageBubble";
import Composer from "./Composer";
import MediaLightbox from "../MediaLightbox";
import useVisibleViewport from "../../hooks/useVisibleViewport";
import { formatTime } from "./messageUtils";
import { groupTitle } from "./inbox";
import { formatDividerTime, needsTimeDivider } from "../chat/chatFormat";
import { getOptimizedAvatar } from "../../utils/image";

const idOf = (x) => String(x?._id ?? x ?? "");
const firstName = (person) => (person?.name || "").trim().split(/\s+/)[0] || "Someone";
const listNames = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

const UNAVAILABLE = { name: "Unavailable user" };

/** Everyone but you and the sender who was in the group for the latest message and has read up to it. */
function seenBy(messages, readBy, members, selfId) {
	const latest = messages.findLast((m) => m.kind !== "system" && !m.status);
	if (!latest) return [];
	const at = new Date(latest.timestamp).getTime();
	const senderId = idOf(latest.sender);
	const people = new Map(members.filter((m) => !(new Date(m.joinedAt).getTime() > at)).map((m) => [idOf(m.user), m.user]));
	return readBy
		.filter((r) => r.user !== selfId && r.user !== senderId && new Date(r.lastReadAt).getTime() >= at && people.has(r.user))
		.map((r) => people.get(r.user));
}

// `onMinimize` (the desktop chat dock) shows minimize and close buttons instead of Back.
export default function GroupChat({ groupId, selfId, onBack, onMinimize, fullScreen = false, compact = false }) {
	const chat = useGroupChat(groupId, selfId);
	const [draft, setDraft] = useState("");
	const viewport = useVisibleViewport(fullScreen);
	// One viewer for the whole chat that is always there: it has to see itself closed to remove its history entry.
	const [photo, setPhoto] = useState(null);
	const [photoOpen, setPhotoOpen] = useState(false);
	const openPhoto = useCallback(
		(m) => {
			const isMe = idOf(m.sender) === selfId;
			setPhoto({ url: m.content.trim(), author: isMe ? "You" : m.sender?.name || "Unavailable user", pic: isMe ? "" : m.sender?.profilePic || "", time: formatTime(m.timestamp) });
			setPhotoOpen(true);
		},
		[selfId],
	);
	const [menuAnchor, setMenuAnchor] = useState(null);
	// Pop-ups opened from the ⋮ menu hand focus back to ⋮ when they close (the menu item is gone by then).
	const optionsRef = useRef(null);
	const fromMenu = useRef(false);
	const backToOptions = () => {
		if (!fromMenu.current) return;
		fromMenu.current = false;
		setTimeout(() => optionsRef.current?.focus(), 0);
	};
	const openSettings = () => {
		setSettingsGroup(chat.group);
		setSettingsOpen(true);
	};
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [reportTarget, setReportTarget] = useState(null);
	const [notice, setNotice] = useState("");
	const [leaving, setLeaving] = useState(false);
	// The group as it was when settings opened: leaving (or being removed) clears chat.group before the
	// settings screen has closed, and it must stay on screen until it has removed its history entry.
	const [settingsGroup, setSettingsGroup] = useState(null);
	const location = useLocation();
	// Settings' history entry, on top or under one of its pop-ups (Add people, Leave group...).
	const settingsInHistory = location.state?.backToClose === "group-settings" || (location.state?.backToCloseBelow || []).includes("group-settings");

	// After leaving, go back to the chats only once the settings screen has removed its own history
	// entry (its phone back-swipe step); going sooner would be undone by that step back.
	const wentBack = useRef(false);
	useEffect(() => {
		if (!leaving || settingsOpen || wentBack.current || settingsInHistory) return;
		wentBack.current = true;
		onBack();
	}, [leaving, settingsOpen, settingsInHistory, onBack]);
	const listRef = useRef(null);
	const members = chat.group?.members || [];
	const title = chat.group ? groupTitle(chat.group, selfId) : "Group chat";
	const seen = seenBy(chat.messages, chat.readBy, members, selfId);
	// "Seen by" sits under the last real message, above any later notes (renamed, removed...).
	const lastRealIndex = chat.messages.findLastIndex((m) => m.kind !== "system" && !m.status);

	// Typing redraws this screen on every key, so the bubbles get the same props each time and stay as they are.
	const reportMessage = useCallback((m) => setReportTarget({ kind: "message", groupId, messageId: m._id }), [groupId, setReportTarget]);
	// A photo shows through the same bubble and viewer as in one-to-one chats.
	const bubbles = useMemo(() => chat.messages.map((m) => (m.kind === "photo" ? { ...m, content: m.photoUrl } : m)), [chat.messages]);

	// Follow new messages only while at the bottom (or when I sent it), so reading back isn't yanked down.
	const atBottom = useRef(true);
	const onListScroll = () => {
		const list = listRef.current;
		if (list) atBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
	};
	const newest = chat.messages.at(-1);
	const newestId = newest?._id;
	const newestMine = Boolean(newest) && idOf(newest.sender) === selfId;
	useLayoutEffect(() => {
		const list = listRef.current;
		if (list && (atBottom.current || newestMine)) list.scrollTop = list.scrollHeight;
	}, [newestId, newestMine]);
	// The keyboard takes room from the messages: keep the newest one in view.
	useLayoutEffect(() => {
		const list = listRef.current;
		if (list && atBottom.current) list.scrollTop = list.scrollHeight;
	}, [viewport.height]);

	// Earlier messages added above keep the one being read in place.
	const fromBottom = useRef(null);
	const oldestId = chat.messages[0]?._id;
	useLayoutEffect(() => {
		const list = listRef.current;
		if (list && fromBottom.current !== null) list.scrollTop = list.scrollHeight - fromBottom.current;
		fromBottom.current = null;
	}, [oldestId]);
	const loadOlder = () => {
		const list = listRef.current;
		if (list) fromBottom.current = list.scrollHeight - list.scrollTop;
		chat.loadOlder();
	};

	const send = (text) => {
		setDraft("");
		chat.send(text);
	};

	return (
		<Box
			data-testid="group-chat"
			// A plain style: these change many times while the keyboard slides in.
			style={fullScreen ? { top: viewport.offsetTop, height: viewport.height || "100dvh" } : undefined}
			sx={{
				display: "flex",
				flexDirection: "column",
				height: "100%",
				minHeight: 0,
				bgcolor: "background.paper",
				...(fullScreen && { position: "fixed", left: 0, right: 0, zIndex: (t) => t.zIndex.appBar + 1 }),
			}}
		>
			<Box
				sx={{
					display: "flex",
					alignItems: "center",
					gap: 1,
					px: 1,
					py: 1,
					// Full screen on a phone: clear the status bar / notch.
					...(fullScreen && { pt: "calc(8px + env(safe-area-inset-top, 0px))" }),
					borderBottom: "1px solid",
					borderColor: "divider",
					flexShrink: 0,
				}}
			>
				{!onMinimize && (
					<IconButton aria-label="Back to chats" onClick={onBack} sx={{ width: 44, height: 44 }}>
						<ArrowBackIcon />
					</IconButton>
				)}
				<ButtonBase
					onClick={chat.group ? openSettings : undefined}
					disabled={!chat.group}
					aria-label={chat.group ? `${title}, group settings` : undefined}
					sx={{ display: "flex", alignItems: "center", gap: 1, flex: 1, minWidth: 0, minHeight: 44, justifyContent: "flex-start", textAlign: "left", borderRadius: 2 }}
				>
					<AvatarGroup max={compact ? 2 : 3} sx={{ "& .MuiAvatar-root": { width: 32, height: 32, fontSize: 14 } }}>
						{members
							.filter((m) => idOf(m.user) !== selfId)
							.map((m) => (
								<Avatar key={idOf(m.user)} alt="" src={getOptimizedAvatar(m.user?.profilePic || "", 64) || undefined}>
									{firstName(m.user)[0]}
								</Avatar>
							))}
					</AvatarGroup>
					<Box sx={{ minWidth: 0, flex: 1 }}>
						<Typography component="h2" variant="subtitle1" noWrap sx={{ fontWeight: 700 }}>
							{title}
						</Typography>
						{chat.group && (
							<Typography variant="caption" color="text.secondary">
								{`${members.length} ${members.length === 1 ? "person" : "people"}`}
							</Typography>
						)}
					</Box>
				</ButtonBase>
				{chat.group && (
					<IconButton ref={optionsRef} aria-label="Group options" aria-haspopup="menu" onClick={(e) => setMenuAnchor(e.currentTarget)} sx={{ width: compact ? 36 : 44, height: compact ? 36 : 44 }}>
						<MoreVertIcon />
					</IconButton>
				)}
				{onMinimize && (
					<>
						<IconButton aria-label="Minimize chat" onClick={onMinimize} sx={{ width: 36, height: 36 }}>
							<RemoveIcon fontSize="small" />
						</IconButton>
						<IconButton aria-label="Close chat" onClick={onBack} sx={{ width: 36, height: 36 }}>
							<CloseIcon fontSize="small" />
						</IconButton>
					</>
				)}
				<Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
					<MenuItem
						onClick={() => {
							setMenuAnchor(null);
							fromMenu.current = true;
							openSettings();
						}}
						sx={{ minHeight: 44 }}
					>
						Group settings
					</MenuItem>
					<MenuItem
						onClick={() => {
							setMenuAnchor(null);
							fromMenu.current = true;
							setReportTarget({ kind: "group", groupId });
						}}
						sx={{ minHeight: 44 }}
					>
						Report group
					</MenuItem>
				</Menu>
			</Box>

			<Box ref={listRef} onScroll={onListScroll} role="log" aria-live="polite" aria-label={`Messages in ${title}`} sx={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehaviorY: "contain", px: 1.5, py: 1 }}>
				{chat.loading && (
					<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
						<CircularProgress size={28} aria-label="Loading messages" />
					</Box>
				)}
				{chat.error && !chat.group && (
					<Alert
						severity={chat.gone ? "info" : "warning"}
						action={
							chat.gone ? null : (
								<Button color="inherit" size="small" onClick={chat.retry} sx={{ minHeight: 44 }}>
									Try again
								</Button>
							)
						}
					>
						{chat.error}
					</Alert>
				)}
				{/* The start of the conversation: who's in it, so a new group isn't a blank screen. */}
				{chat.group && !chat.loading && !chat.hasMore && (
					<Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 0.5, pt: compact ? 2 : 4, pb: 2 }}>
						<AvatarGroup max={4} sx={{ "& .MuiAvatar-root": { width: 48, height: 48, fontSize: 20 } }}>
							{members
								.filter((m) => idOf(m.user) !== selfId)
								.map((m) => (
									<Avatar key={idOf(m.user)} alt="" src={getOptimizedAvatar(m.user?.profilePic || "", 96) || undefined}>
										{m.user?.name?.[0]}
									</Avatar>
								))}
						</AvatarGroup>
						<Typography variant="subtitle1" component="p" sx={{ fontWeight: 700, mt: 1 }}>
							{title}
						</Typography>
						<Typography variant="body2" color="text.secondary">
							{`${members.length} ${members.length === 1 ? "person" : "people"} in this group`}
						</Typography>
						{chat.messages.every((m) => m.kind === "system") && (
							<Typography variant="body2" color="text.secondary">
								Say hi to get things going.
							</Typography>
						)}
					</Box>
				)}
				{chat.hasMore && (
					<Box sx={{ display: "flex", justifyContent: "center", py: 1 }}>
						<Button size="small" onClick={loadOlder} disabled={chat.loadingOlder} sx={{ minHeight: 44 }}>
							{chat.loadingOlder ? "Loading…" : "Load earlier messages"}
						</Button>
					</Box>
				)}
				{bubbles.map((m, i) => {
					if (m.kind === "system") {
						return (
							<Typography key={m._id} variant="caption" color="text.secondary" component="p" sx={{ textAlign: "center", my: 1 }}>
								{m.content}
							</Typography>
						);
					}
					const prev = chat.messages[i - 1];
					const next = chat.messages[i + 1];
					const isMe = idOf(m.sender) === selfId;
					const sameAsPrev = prev && prev.kind !== "system" && idOf(prev.sender) === idOf(m.sender);
					const sameAsNext = next && next.kind !== "system" && idOf(next.sender) === idOf(m.sender);
					// A time line before the first message and after a 15-minute pause (as in one-to-one chats).
					const divider = needsTimeDivider(prev, m);
					return (
						// The same bubble from sending to sent.
						<Box key={m.tempId || m._id}>
							{divider && (
								<Typography variant="caption" color="text.secondary" component="p" sx={{ textAlign: "center", my: 1.5, fontWeight: 500 }}>
									{formatDividerTime(m.timestamp || m.createdAt)}
								</Typography>
							)}
							{!isMe && (!sameAsPrev || divider) && (
								<Typography variant="caption" color="text.secondary" component="p" sx={{ ml: 6, mt: 1 }}>
									{m.sender ? firstName(m.sender) : "Unavailable user"}
								</Typography>
							)}
							<MessageBubble
								message={m}
								isMe={isMe}
								isPrevSame={Boolean(sameAsPrev)}
								isNextSame={Boolean(sameAsNext)}
								showDateSeparator={false}
								isLastRead={false}
								showSentLabel={false}
								onOpenPhoto={openPhoto}
								partner={m.sender || UNAVAILABLE}
								// Long-press (or right-click) someone else's message to report it.
								onRetry={chat.retryMessage}
								onInspect={isMe ? undefined : reportMessage}
							/>
							{i === lastRealIndex && seen.length > 0 && (
								<Typography variant="caption" color="text.secondary" component="p" aria-live="off" sx={{ textAlign: "right", mt: 0.5 }}>
									{`Seen by ${listNames(seen.map(firstName))}`}
								</Typography>
							)}
						</Box>
					);
				})}
			</Box>

			{chat.error && chat.group && (
				<Alert severity="warning" sx={{ mx: 1, mb: 1 }}>
					{chat.error}
				</Alert>
			)}
			{!chat.gone && (
				<Composer
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
					onSend={send}
					onQuickLike={() => chat.send("👍")}
					onSelectImage={chat.sendPhoto}
					isUploadingImage={chat.uploadingPhoto}
					isKeyboardOpen={fullScreen && viewport.isKeyboardOpen}
					// Stays usable while a message is on its way, so the phone keyboard stays up.
					disabled={!chat.group}
				/>
			)}

			{(chat.group || settingsOpen || leaving || settingsInHistory) && (
				<GroupSettings
					// Being removed closes it; the chat behind it says why.
					open={settingsOpen && !chat.gone}
					onClose={() => {
						setSettingsOpen(false);
						backToOptions();
					}}
					group={chat.group || settingsGroup}
					selfId={selfId}
					muted={Boolean((chat.group || settingsGroup)?.muted)}
					onChanged={chat.applyGroup}
					onLeft={() => {
						setSettingsOpen(false);
						setLeaving(true);
					}}
				/>
			)}
			<GroupReportDialog
				target={reportTarget}
				onClose={() => {
					setReportTarget(null);
					backToOptions();
				}}
				onDone={(message) => {
					setReportTarget(null);
					backToOptions();
					setNotice(message);
				}}
			/>
			<MediaLightbox
				open={photoOpen}
				onClose={() => setPhotoOpen(false)}
				images={photo ? [photo.url] : []}
				authorName={photo?.author || ""}
				authorPic={photo?.pic || ""}
				title={photo?.time || ""}
			/>
			<Snackbar open={Boolean(notice)} autoHideDuration={4000} onClose={() => setNotice("")} message={notice} />
		</Box>
	);
}
