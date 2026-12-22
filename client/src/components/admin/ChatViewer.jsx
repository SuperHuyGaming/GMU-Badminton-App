import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Link, Skeleton, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ConfirmDialog from "./ConfirmDialog";
import apiFetch from "../../utils/api";
import { chatText } from "../messages/messageUtils";
import { censorMessageRequest } from "./adminActions";
import { dateAndTime } from "./adminFormat";

const REASON_MIN = 5;
const button = { minHeight: { xs: 44, md: 40 } };

// The server's own words when it refused, or `fallback` when it couldn't be reached.
const why = (err, fallback) => (err?.status && err.data?.message) || fallback;

function Bubble({ message, mine, sender, marked, start, onCensor }) {
	const { isDeletedByAdmin } = message;
	const content = chatText(message.content);
	const isLink = /^https?:\/\/[^\s<>]+$/i.test(content);
	return (
		<Box component="li" data-marked={start || undefined} sx={{ display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start", mb: 1.5 }}>
			<Typography variant="caption" color="text.secondary">
				{sender}, {dateAndTime(message.timestamp)}
			</Typography>
			<Typography
				variant="body2"
				sx={{
					maxWidth: "85%",
					px: 1.5,
					py: 1,
					borderRadius: 2,
					fontSize: { xs: 16, md: 14 },
					whiteSpace: "pre-wrap",
					overflowWrap: "anywhere",
					bgcolor: mine ? "action.selected" : "background.default",
					border: 1,
					borderColor: marked ? "error.main" : "divider",
					fontStyle: isDeletedByAdmin ? "italic" : undefined,
				}}
			>
				{isLink ? <Link href={content} target="_blank" rel="noopener noreferrer">{content}</Link> : content}
			</Typography>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				{message.isFlagged && <Typography variant="caption" sx={{ color: "error.main" }}>{message.flagReason || "Reported"}</Typography>}
				{!isDeletedByAdmin && (
					<Button size="small" color="inherit" aria-label={`Censor message from ${sender}, ${dateAndTime(message.timestamp)}`} onClick={onCensor} sx={{ color: "text.secondary", minHeight: { xs: 44, md: 24 } }}>
						Censor
					</Button>
				)}
			</Box>
		</Box>
	);
}

// A private chat between two people. It asks why first; the reason is saved in the access log.
// `people` is [{ _id, name }, { _id, name }]; the second one's messages are on the right.
export default function ChatViewer({ people, markedId = "", onClose, onChanged }) {
	const phone = useMediaQuery(useTheme().breakpoints.down("md"));
	const [reason, setReason] = useState("");
	const [pass, setPass] = useState("");
	const [messages, setMessages] = useState(null);
	const [hasMore, setHasMore] = useState(false);
	const [hasNewer, setHasNewer] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [request, setRequest] = useState(null);
	const scroller = useRef(null);
	const place = useRef("end");
	const lastCursor = useRef({});
	const title = `${people[0].name} and ${people[1].name}`;
	const names = Object.fromEntries(people.map((p) => [p._id, p.name]));

	// Open at the reported message, or else the newest; loading more keeps your place.
	useEffect(() => {
		const box = scroller.current;
		if (!box || !messages) return;
		const at = place.current;
		const marked = at === "marked" && box.querySelector("[data-marked]");
		if (marked) marked.scrollIntoView?.({ block: "center" });
		else if (at.fromEnd) box.scrollTop = box.scrollHeight - at.fromEnd;
		else if (at !== "stay") box.scrollTop = box.scrollHeight;
	}, [messages]);

	// `cursor` is {} for the newest messages, or { around }, { before } or { after } a message's id.
	const load = async (id, cursor = {}) => {
		setBusy(true);
		setError("");
		lastCursor.current = cursor;
		try {
			const { before, after, around } = cursor;
			const query = new URLSearchParams(cursor).toString();
			const res = await apiFetch(`/api/admin/chats/open/${id}${query ? `?${query}` : ""}`);
			if (!res.ok) throw new Error("load failed");
			const body = await res.json();
			const box = scroller.current;
			if (before && box) place.current = { fromEnd: box.scrollHeight - box.scrollTop };
			else if (after) place.current = "stay";
			else place.current = around ? "marked" : "end";
			setMessages((prev) => (before ? [...body.messages, ...prev] : after ? [...prev, ...body.messages] : body.messages));
			if (!after) setHasMore(body.hasMore);
			if (!before) setHasNewer(Boolean(body.hasNewer));
		} catch (err) {
			// The reported message is gone: show the newest instead.
			if (cursor.around && err?.status === 400) {
				await load(id);
				return;
			}
			// The time to read ran out: ask for the reason again.
			if (err?.status === 403) {
				setPass("");
				setMessages(null);
			}
			setError(why(err, "Could not load this chat. Please try again."));
		} finally {
			setBusy(false);
		}
	};

	const open = async (event) => {
		event.preventDefault();
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch("/api/admin/chats/open", { method: "POST", body: JSON.stringify({ people: people.map((p) => p._id), reason: reason.trim() }) });
			if (!res.ok) throw new Error("open failed");
			const { id } = await res.json();
			setPass(id);
			await load(id, markedId ? { around: markedId } : {});
		} catch (err) {
			setError(why(err, "Could not open this chat. Please try again."));
		} finally {
			setBusy(false);
		}
	};

	const censor = (message) =>
		setRequest(
			censorMessageRequest(message, () => {
				place.current = "stay";
				setMessages((prev) => prev.map((m) => (m._id === message._id ? { ...m, content: "Censored", isDeletedByAdmin: true, isFlagged: false } : m)));
				onChanged?.(message._id);
			})
		);

	const alert = error && (
		<Alert severity="error" sx={{ mb: 2 }} action={pass ? <Button color="inherit" size="small" onClick={() => load(pass, lastCursor.current)}>Try again</Button> : undefined}>
			{error}
		</Alert>
	);

	if (!pass) {
		return (
			<Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="chat-reason-title">
				<form onSubmit={open}>
					<DialogTitle id="chat-reason-title" sx={{ overflowWrap: "anywhere" }}>Read the chat between {title}?</DialogTitle>
					<DialogContent>
						{people.some((p) => p.email) && (
							<Typography variant="body2" sx={{ mb: 1, overflowWrap: "anywhere" }}>{people.map((p) => p.email || "no account").join(", ")}</Typography>
						)}
						<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
							This is a private chat. Your name, the time and your reason are saved in the access log. The members can&apos;t tell that you looked.
						</Typography>
						{alert}
						<TextField
							fullWidth
							multiline
							minRows={2}
							label="Why do you need to read it?"
							value={reason}
							onChange={(e) => setReason(e.target.value)}
							slotProps={{ htmlInput: { maxLength: 300, name: "chat-reason" } }}
							sx={{ "& textarea": { fontSize: { xs: 16, md: 14 } } }}
						/>
					</DialogContent>
					<DialogActions>
						<Button color="inherit" onClick={onClose} disabled={busy} sx={button}>Cancel</Button>
						<Button type="submit" variant="contained" disabled={busy || reason.trim().length < REASON_MIN} sx={button}>
							{busy ? "Opening…" : "Open chat"}
						</Button>
					</DialogActions>
				</form>
			</Dialog>
		);
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={phone} aria-labelledby="chat-viewer-title" slotProps={phone ? { paper: { sx: { borderRadius: 0 } } } : undefined}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 2, pr: 1, py: 1, pt: phone ? "calc(8px + env(safe-area-inset-top))" : 1, borderBottom: 1, borderColor: "divider" }}>
				<Box sx={{ flex: 1, minWidth: 0 }}>
					<Typography id="chat-viewer-title" variant="h6" component="h2" noWrap>{title}</Typography>
					<Typography variant="caption" color="text.secondary">View only. Nothing is marked as read.</Typography>
				</Box>
				<IconButton aria-label="Close chat" onClick={onClose} sx={{ width: 44, height: 44 }}>
					<CloseIcon />
				</IconButton>
			</Box>
			<Box ref={scroller} sx={{ flex: 1, minHeight: 240, overflowY: "auto", overscrollBehavior: "contain", p: 2, pb: "calc(16px + env(safe-area-inset-bottom))" }}>
				{alert}
				{!messages && !error && (
					<Box role="status" aria-label="Loading">
						{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={52} width="60%" sx={{ ml: i % 2 ? "auto" : 0 }} />)}
					</Box>
				)}
				{hasMore && (
					<Button fullWidth disabled={busy} onClick={() => load(pass, { before: messages[0]._id })} sx={{ ...button, mb: 2 }}>
						{busy ? "Loading…" : "Show older messages"}
					</Button>
				)}
				<Box component="ol" aria-label="Messages" sx={{ listStyle: "none", m: 0, p: 0 }}>
					{messages?.map((m) => (
						<Bubble
							key={m._id}
							message={m}
							mine={m.sender === people[1]._id}
							sender={names[m.sender] || "Deleted user"}
							marked={m._id === markedId || m.isFlagged}
							start={m._id === markedId}
							onCensor={() => censor(m)}
						/>
					))}
				</Box>
				{hasNewer && (
					<Button fullWidth disabled={busy} onClick={() => load(pass, { after: messages.at(-1)._id })} sx={button}>
						{busy ? "Loading…" : "Show newer messages"}
					</Button>
				)}
			</Box>
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</Dialog>
	);
}
