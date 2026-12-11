// client/src/components/messages/GroupReportDialog.jsx
// Report a group message, or a whole group, to the admins, with an optional reason.
import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, TextField } from "@mui/material";
import BackToClose from "../BackToClose";
import apiFetch from "../../utils/api";

/** `target` is { kind: "message", groupId, messageId } or { kind: "group", groupId }, or null when closed. */
export default function GroupReportDialog({ target, onClose, onDone }) {
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const open = Boolean(target);
	const isGroup = target?.kind === "group";

	const close = () => {
		if (busy) return;
		setReason("");
		setError("");
		onClose();
	};

	const submit = async () => {
		setBusy(true);
		setError("");
		try {
			const url = isGroup ? `/api/groups/${target.groupId}/report` : `/api/groups/${target.groupId}/messages/${target.messageId}/report`;
			const res = await apiFetch(url, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) });
			const body = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(body?.message || "That report didn't go through. Please try again.");
			setReason("");
			onDone(body?.message || "Thanks. An admin will look at it.");
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<BackToClose active={open} onClose={close} name="report" />
			<Dialog open={open} onClose={close} fullWidth maxWidth="xs" aria-labelledby="group-report-title">
				<DialogTitle id="group-report-title">{isGroup ? "Report this group?" : "Report this message?"}</DialogTitle>
				<DialogContent>
					<DialogContentText sx={{ mb: 2 }}>
						{isGroup
							? "An admin will be able to read this group's messages to check it. The members won't know who reported it."
							: "An admin will look at this message. The sender won't know who reported it."}
					</DialogContentText>
					<TextField
						label="What's wrong? (optional)"
						value={reason}
						onChange={(e) => setReason(e.target.value.slice(0, 300))}
						fullWidth
						multiline
						minRows={2}
						slotProps={{ htmlInput: { maxLength: 300, style: { fontSize: 16 } } }}
					/>
					{error && (
						<Alert severity="error" sx={{ mt: 2 }}>
							{error}
						</Alert>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={close} disabled={busy} sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button onClick={submit} disabled={busy} color="error" variant="contained" sx={{ minHeight: 44 }}>
						{busy ? "Sending…" : "Report"}
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
}
