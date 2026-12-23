// client/src/components/admin/GroupChatViewer.jsx
// An admin reading a group chat. Like ChatViewer for one-to-one chats: it asks why first, the
// reason goes in the access log, and the pass lasts 30 minutes. Photos show, so a reported photo
// can be judged. Looking changes nothing for the members.
import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Skeleton, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ConfirmDialog from "./ConfirmDialog";
import useBackToClose from "../../hooks/useBackToClose";
import apiFetch from "../../utils/api";
import { chatText } from "../messages/messageUtils";
import { censorGroupMessageRequest } from "./adminActions";
import { dateAndTime } from "./adminFormat";

const REASON_MIN = 5;
const button = { minHeight: { xs: 44, md: 40 } };
const why = (err, fallback) => (err?.status && err.data?.message) || fallback;

// apiFetch hands back refusals as responses; keep the status and the server's words.
async function refused(res) {
	const err = new Error("refused");
	err.status = res.status;
	err.data = await res.json().catch(() => ({}));
	return err;
}

function Line({ message, marked, start, onCensor }) {
	const sender = message.sender?.name || "Deleted user";
	if (message.kind === "system") {
		return (
			<Box component="li" data-marked={start || undefined} sx={{ textAlign: "center", mb: 1.5 }}>
				<Typography variant="caption" color="text.secondary">
					{message.content}, {dateAndTime(message.timestamp)}
				</Typography>
			</Box>
		);
	}
	const removed = message.isDeletedByAdmin;
	return (
		<Box component="li" data-marked={start || undefined} sx={{ mb: 1.5 }}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
				<Typography variant="caption" color="text.secondary">
					{sender}, {dateAndTime(message.timestamp)}
				</Typography>
				{marked && <Chip label="Reported" size="small" color="error" variant="outlined" sx={{ height: 20 }} />}
			</Box>
			<Box sx={{ maxWidth: "85%", px: 1.5, py: 1, borderRadius: 2, bgcolor: "background.default", border: 1, borderColor: marked ? "error.main" : "divider" }}>
				{message.kind === "photo" && !removed ? (
					<Box component="img" src={message.photoUrl} alt={`Photo from ${sender}`} sx={{ display: "block", maxWidth: "100%", maxHeight: 320, borderRadius: 1 }} />
				) : (
					<Typography variant="body2" sx={{ fontSize: { xs: 16, md: 14 }, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontStyle: removed ? "italic" : undefined }}>
						{chatText(message.content)}
					</Typography>
				)}
			</Box>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				{message.isFlagged && message.flagReason && <Typography variant="caption" sx={{ color: "error.main" }}>{message.flagReason}</Typography>}
				{!removed && (
					<Button size="small" color="inherit" aria-label={`Censor message from ${sender}, ${dateAndTime(message.timestamp)}`} onClick={onCensor} sx={{ color: "text.secondary", minHeight: { xs: 44, md: 24 } }}>
						Censor
					</Button>
				)}
			</Box>
		</Box>
	);
}

// `group` is { _id, name }. `markedId` is a reported message to highlight.
export default function GroupChatViewer({ group, markedId = "", onClose, onChanged }) {
	// One history entry for both steps (reason, then messages); closing goes back, so no stale entry is left.
	const close = useBackToClose(true, onClose, "group-viewer");
	const phone = useMediaQuery(useTheme().breakpoints.down("md"));
	const [reason, setReason] = useState("");
	const [pass, setPass] = useState("");
	const [messages, setMessages] = useState(null);
	const [hasMore, setHasMore] = useState(false);
	const [hasNewer, setHasNewer] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const lastCursor = useRef({}); // the page to try again after an error
	const [request, setRequest] = useState(null);
	const scroller = useRef(null);
	const place = useRef("end");
	const reasonBox = useRef(null);

	useEffect(() => {
		const box = scroller.current;
		if (!box || !messages) return;
		const at = place.current;
		const marked = at === "marked" && box.querySelector("[data-marked]");
		if (marked) marked.scrollIntoView?.({ block: "center" });
		else if (typeof at === "object" && at !== null) box.scrollTop = box.scrollHeight - at.fromEnd;
		else if (at !== "stay") box.scrollTop = box.scrollHeight;
		place.current = "stay";
	}, [messages]);

	// `cursor` is {} for the newest messages, or { around }, { before } or { after } a message's id.
	const load = async (id, cursor = {}) => {
		const { before, after, around } = cursor;
		lastCursor.current = cursor;
		const query = before ? `?before=${before}` : after ? `?after=${after}` : around ? `?around=${around}` : "";
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/admin/groups/open/${id}${query}`);
			if (!res.ok) throw await refused(res);
			const body = await res.json();
			const box = scroller.current;
			if (before && box) place.current = { fromEnd: box.scrollHeight - box.scrollTop };
			else if (after) place.current = "stay";
			else place.current = around ? "marked" : "end";
			setMessages((prev) => (before ? [...body.messages, ...prev] : after ? [...prev, ...body.messages] : body.messages));
			if (!after) setHasMore(Boolean(body.hasMore));
			if (!before) setHasNewer(Boolean(body.hasNewer));
		} catch (err) {
			// The reported message is gone: show the newest instead.
			if (around && err?.status === 400) {
				await load(id);
				return;
			}
			if (err?.status === 403) {
				setPass("");
				setMessages(null);
			}
			setError(why(err, "Could not load this group. Please try again."));
		} finally {
			setBusy(false);
		}
	};

	const open = async (event) => {
		event.preventDefault();
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch("/api/admin/groups/open", { method: "POST", body: JSON.stringify({ groupId: group._id, reason: reason.trim() }) });
			if (!res.ok) throw await refused(res);
			const { id } = await res.json();
			setPass(id);
			// Open at the reported message, however many messages came after it.
			await load(id, markedId ? { around: markedId } : {});
		} catch (err) {
			setError(why(err, "Could not open this group. Please try again."));
		} finally {
			setBusy(false);
		}
	};

	const censor = (message) =>
		setRequest(
			censorGroupMessageRequest(message, () => {
				place.current = "stay";
				setMessages((prev) => prev.map((m) => (m._id === message._id ? { ...m, content: "Censored", photoUrl: "", isDeletedByAdmin: true, isFlagged: false } : m)));
				onChanged?.(message._id);
			}),
		);

	const alert = error && (
		<Alert severity="error" sx={{ mb: 2 }} action={pass ? <Button color="inherit" size="small" onClick={() => load(pass, lastCursor.current)}>Try again</Button> : undefined}>
			{error}
		</Alert>
	);
	const name = group.name || "this group";

	if (!pass) {
		return (
			<>
				<Dialog
					open
					onClose={busy ? undefined : close}
					fullWidth
					maxWidth="xs"
					aria-labelledby="group-reason-title"
					// Ready to type the reason once the dialog has opened.
					slotProps={{ transition: { onEntered: () => reasonBox.current?.focus() } }}
				>
					<form onSubmit={open}>
						<DialogTitle id="group-reason-title" sx={{ overflowWrap: "anywhere" }}>Read {name}?</DialogTitle>
						<DialogContent>
							<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
								This is a private group chat. Your name, the time and your reason are saved in the access log. The members can&apos;t tell that you looked.
							</Typography>
							{alert}
							<TextField
								fullWidth
								multiline
								minRows={2}
								inputRef={reasonBox}
								label="Why do you need to read it?"
								value={reason}
								onChange={(e) => setReason(e.target.value)}
								slotProps={{ htmlInput: { maxLength: 300, name: "group-reason" } }}
								sx={{ "& textarea": { fontSize: { xs: 16, md: 14 } } }}
							/>
						</DialogContent>
						<DialogActions>
							<Button color="inherit" onClick={close} disabled={busy} sx={button}>Cancel</Button>
							<Button type="submit" variant="contained" disabled={busy || reason.trim().length < REASON_MIN} sx={button}>
								{busy ? "Opening…" : "Open group"}
							</Button>
						</DialogActions>
					</form>
				</Dialog>
			</>
		);
	}

	return (
		<>
			<Dialog open onClose={close} fullWidth maxWidth="sm" fullScreen={phone} aria-labelledby="group-viewer-title" slotProps={phone ? { paper: { sx: { borderRadius: 0 } } } : undefined}>
				<Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 2, pr: 1, py: 1, pt: phone ? "calc(8px + env(safe-area-inset-top))" : 1, borderBottom: 1, borderColor: "divider" }}>
					<Box sx={{ flex: 1, minWidth: 0 }}>
						<Typography id="group-viewer-title" variant="h6" component="h2" noWrap>{group.name || "Unnamed group"}</Typography>
						<Typography variant="caption" color="text.secondary">View only. Nothing is marked as read.</Typography>
					</Box>
					<IconButton aria-label="Close group" onClick={close} sx={{ width: 44, height: 44 }}>
						<CloseIcon />
					</IconButton>
				</Box>
				<Box ref={scroller} sx={{ flex: 1, minHeight: 240, overflowY: "auto", overscrollBehavior: "contain", p: 2, pb: "calc(16px + env(safe-area-inset-bottom))" }}>
					{alert}
					{!messages && !error && (
						<Box role="status" aria-label="Loading">
							{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={52} width="60%" />)}
						</Box>
					)}
					{hasMore && (
						<Button fullWidth disabled={busy} onClick={() => load(pass, { before: messages[0]._id })} sx={{ ...button, mb: 2 }}>
							{busy ? "Loading…" : "Show older messages"}
						</Button>
					)}
					{messages?.length === 0 ? (
						<Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", py: 4 }}>
							No messages in this group yet.
						</Typography>
					) : (
						<Box component="ol" aria-label="Messages" sx={{ listStyle: "none", m: 0, p: 0 }}>
							{messages?.map((m) => <Line key={m._id} message={m} marked={m._id === markedId || m.isFlagged} start={m._id === markedId} onCensor={() => censor(m)} />)}
						</Box>
					)}
					{hasNewer && (
						<Button fullWidth disabled={busy} onClick={() => load(pass, { after: messages.at(-1)._id })} sx={button}>
							{busy ? "Loading…" : "Show newer messages"}
						</Button>
					)}
				</Box>
				<ConfirmDialog request={request} onClose={() => setRequest(null)} />
			</Dialog>
		</>
	);
}
