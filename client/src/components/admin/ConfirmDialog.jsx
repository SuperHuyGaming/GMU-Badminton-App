import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";

// Asks before an action, and stays open with the reason when the action fails.
// `request` is { title, body, confirmLabel, busyLabel, run, reasonLabel? } or null; `run` throws on
// failure. With a `reasonLabel` there is a text box, and `run` gets what was typed.
export default function ConfirmDialog({ request, onClose }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [reason, setReason] = useState("");

	const close = () => {
		if (busy) return;
		setError("");
		setReason("");
		onClose();
	};

	const confirm = async () => {
		setBusy(true);
		setError("");
		try {
			await request.run(reason.trim());
			setReason("");
			onClose();
		} catch (err) {
			setError(err.message || "Something went wrong. Please try again.");
		} finally {
			setBusy(false);
		}
	};

	if (!request) return null;
	return (
		<Dialog open onClose={close} aria-labelledby="admin-confirm-title" aria-describedby="admin-confirm-body">
			<DialogTitle id="admin-confirm-title">{request.title}</DialogTitle>
			<DialogContent>
				<Typography id="admin-confirm-body" variant="body2" color="text.secondary">{request.body}</Typography>
				{request.reasonLabel && (
					<TextField
						fullWidth
						size="small"
						label={request.reasonLabel}
						value={reason}
						onChange={(e) => setReason(e.target.value)}
						slotProps={{ htmlInput: { maxLength: 200 } }}
						sx={{ mt: 2, "& input": { fontSize: { xs: 16, md: 14 } } }}
					/>
				)}
				{error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
			</DialogContent>
			<DialogActions>
				<Button onClick={close} color="inherit" disabled={busy} sx={{ minHeight: { xs: 44, md: 40 } }}>Cancel</Button>
				<Button onClick={confirm} variant="contained" color={request.confirmColor || "error"} disabled={busy} sx={{ minHeight: { xs: 44, md: 40 } }}>
					{busy ? request.busyLabel : request.confirmLabel}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
