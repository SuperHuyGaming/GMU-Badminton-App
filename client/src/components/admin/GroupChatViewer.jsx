// client/src/components/admin/GroupChatViewer.jsx
// An admin reading a group chat. Like ChatViewer for one-to-one chats: it asks why first, the
// reason goes in the access log, and the pass lasts 30 minutes. Photos show, so a reported photo
// can be judged. Looking changes nothing for the members.
import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Skeleton, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ConfirmDialog from "./ConfirmDialog";
import BackToClose from "../BackToClose";
import apiFetch from "../../utils/api";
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

function Line({ message, marked, onCensor }) {
	const sender = message.sender?.name || "Deleted user";
	if (message.kind === "system") {
		return (
			<Box component="li" sx={{ textAlign: "center", mb: 1.5 }}>
				<Typography variant="caption" color="text.secondary">
					{message.content}, {dateAndTime(message.timestamp)}
				</Typography>
			</Box>
		);
	}
	const removed = message.isDeletedByAdmin;
	return (
		<Box component="li" sx={{ mb: 1.5 }}>
			<Typography variant="caption" color="text.secondary">
				{sender}, {dateAndTime(message.timestamp)}
			</Typography>
			<Box sx={{ maxWidth: "85%", px: 1.5, py: 1, borderRadius: 2, bgcolor: "background.default", border: 1, borderColor: marked ? "error.main" : "divider" }}>
				{message.kind === "photo" && !removed ? (
					<Box component="img" src={message.photoUrl} alt={`Photo from ${sender}`} sx={{ display: "block", maxWidth: "100%", maxHeight: 320, borderRadius: 1 }} />
				) : (
					<Typography variant="body2" sx={{ fontSize: { xs: 16, md: 14 }, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontStyle: removed ? "italic" : undefined }}>
						{message.content}
					</Typography>
				)}
			</Box>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				{message.isFlagged && <Typography variant="caption" sx={{ color: "error.main" }}>{message.flagReason || "Reported"}</Typography>}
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
	const phone = useMediaQuery(useTheme().breakpoints.down("md"));
	const [reason, setReason] = useState("");
	const [pass, setPass] = useState("");
	const [messages, setMessages] = useState(null);
	const [hasMore, setHasMore] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [request, setRequest] = useState(null);
	const scroller = useRef(null);
	const keepFromEnd = useRef(null);
	const reasonBox = useRef(null);

	useEffect(() => {
		const box = scroller.current;
		if (!box || !messages) return;
		if (keepFromEnd.current !== null) box.scrollTop = box.scrollHeight - keepFromEnd.current;
		else box.scrollTop = box.scrollHeight;
		keepFromEnd.current = null;
	}, [messages]);

	const load = async (id, before = "") => {
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/admin/groups/open/${id}${before ? `?before=${before}` : ""}`);
			if (!res.ok) throw await refused(res);
			const body = await res.json();
			const box = scroller.current;
			if (before && box) keepFromEnd.current = box.scrollHeight - box.scrollTop;
			setMessages((prev) => (before ? [...body.messages, ...prev] : body.messages));
			setHasMore(Boolean(body.hasMore));
		} catch (err) {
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
			await load(id);
		} catch (err) {
			setError(why(err, "Could not open this group. Please try again."));
		} finally {
			setBusy(false);
		}
	};

	const censor = (message) =>
		setRequest(
			censorGroupMessageRequest(message, () => {
				setMessages((prev) => prev.map((m) => (m._id === message._id ? { ...m, content: "Censored", photoUrl: "", isDeletedByAdmin: true, isFlagged: false } : m)));
				onChanged?.(message._id);
			}),
		);

	const alert = error && (
		<Alert severity="error" sx={{ mb: 2 }} action={pass ? <Button color="inherit" size="small" onClick={() => load(pass)}>Try again</Button> : undefined}>
			{error}
		</Alert>
	);
	const name = group.name || "this group";

	// Both steps share one history entry ("group-viewer"): with two names, the step change looked like
	// the admin had pressed Back and closed the group the moment it opened.
	if (!pass) {
		return (
			<>
				<BackToClose active onClose={onClose} name="group-viewer" />
				<Dialog
					open
					onClose={busy ? undefined : onClose}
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
							<Button color="inherit" onClick={onClose} disabled={busy} sx={button}>Cancel</Button>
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
			<BackToClose active onClose={onClose} name="group-viewer" />
			<Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={phone} aria-labelledby="group-viewer-title" slotProps={phone ? { paper: { sx: { borderRadius: 0 } } } : undefined}>
				<Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 2, pr: 1, py: 1, pt: phone ? "calc(8px + env(safe-area-inset-top))" : 1, borderBottom: 1, borderColor: "divider" }}>
					<Box sx={{ flex: 1, minWidth: 0 }}>
						<Typography id="group-viewer-title" variant="h6" component="h2" noWrap>{group.name || "Unnamed group"}</Typography>
						<Typography variant="caption" color="text.secondary">View only. Nothing is marked as read.</Typography>
					</Box>
					<IconButton aria-label="Close group" onClick={onClose} sx={{ width: 44, height: 44 }}>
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
						<Button fullWidth disabled={busy} onClick={() => load(pass, messages[0]._id)} sx={{ ...button, mb: 2 }}>
							{busy ? "Loading…" : "Show older messages"}
						</Button>
					)}
					<Box component="ol" aria-label="Messages" sx={{ listStyle: "none", m: 0, p: 0 }}>
						{messages?.map((m) => <Line key={m._id} message={m} marked={m._id === markedId || m.isFlagged} onCensor={() => censor(m)} />)}
					</Box>
				</Box>
				<ConfirmDialog request={request} onClose={() => setRequest(null)} />
			</Dialog>
		</>
	);
}
