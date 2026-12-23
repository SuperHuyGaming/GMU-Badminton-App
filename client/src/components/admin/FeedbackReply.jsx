import { useState } from "react";
import { Alert, Box, Button, TextField, Typography } from "@mui/material";
import apiFetch from "../../utils/api";
import { dateAndTime } from "./adminFormat";

// Writes back to whoever sent a report. A member gets a notification in the app; a guest who left an
// email address gets an ordinary email.
export default function FeedbackReply({ report }) {
	const [text, setText] = useState("");
	const [mine, setMine] = useState(null);
	const theirs = report.reply ? { reply: report.reply, repliedAt: report.repliedAt } : null;
	// The newest one: another admin can answer while this is open.
	const sent = mine && (!theirs || new Date(mine.repliedAt) >= new Date(theirs.repliedAt)) ? mine : theirs;
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	if (!report.user) {
		return report.userEmail ? (
			<Button href={`mailto:${encodeURIComponent(report.userEmail)}?subject=${encodeURIComponent(`Re: ${report.title}`)}`} variant="outlined" size="small" sx={{ mb: 2.5, minHeight: { xs: 44, md: 36 } }}>
				Reply by email
			</Button>
		) : null;
	}

	const send = async () => {
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/feedback/admin/${report._id}/reply`, { method: "POST", body: JSON.stringify({ reply: text.trim() }) });
			if (!res.ok) throw new Error("send failed");
			setMine(await res.json());
			setText("");
		} catch (err) {
			setError((err?.status && err.data?.message) || "Could not send the reply. Please try again.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<Box sx={{ mb: 2.5 }}>
			{sent && (
				<Typography variant="body2" color="text.secondary" sx={{ mb: 1, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
					Replied {dateAndTime(sent.repliedAt)}: {sent.reply}
				</Typography>
			)}
			{error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
			<TextField
				fullWidth
				multiline
				minRows={2}
				size="small"
				label="Reply to this member"
				value={text}
				onChange={(e) => setText(e.target.value)}
				helperText="They get it as a notification in the app."
				slotProps={{ htmlInput: { maxLength: 500 } }}
				sx={{ "& textarea": { fontSize: { xs: 16, md: 14 } } }}
			/>
			<Button size="small" variant="outlined" disabled={busy || !text.trim()} onClick={send} sx={{ mt: 1, minHeight: { xs: 44, md: 36 } }}>
				{busy ? "Sending…" : sent ? "Send another reply" : "Send reply"}
			</Button>
		</Box>
	);
}
