import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ConfirmDialog from "./ConfirmDialog";
import useAdminList from "./useAdminList";
import { censorMessageRequest } from "./adminActions";
import { dateAndTime, dayStart, people } from "./adminFormat";
import apiFetch from "../../utils/api";

const columns = [
	{ key: "people", label: "From → to", primary: true, render: people },
	{ key: "date", label: "Date", width: 220, render: (m) => dateAndTime(m.timestamp) },
	{
		key: "state",
		label: "Status",
		width: 120,
		render: (m) => (m.isDeletedByAdmin ? "Censored" : m.isFlagged ? "Reported" : ""),
	},
];

// One private message. Its text is only fetched when an admin opens it.
function MessageDialog({ message, onClose, onCensor }) {
	const [text, setText] = useState(null);
	const [error, setError] = useState("");
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		let current = true;
		const load = async () => {
			setError("");
			try {
				const res = await apiFetch(`/api/admin/messages/${message._id}`);
				if (!res.ok) throw new Error("load failed");
				const body = await res.json();
				if (current) setText(body.content);
			} catch {
				if (current) setError("Could not load this message.");
			}
		};
		load();
		return () => {
			current = false;
		};
	}, [message._id, attempt]);

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="chat-message-title">
			<DialogTitle id="chat-message-title" sx={{ overflowWrap: "anywhere" }}>{people(message)}</DialogTitle>
			<DialogContent>
				<Typography variant="caption" color="text.secondary">{dateAndTime(message.timestamp)}</Typography>
				{error ? (
					<Alert severity="error" sx={{ mt: 1 }} action={<Button color="inherit" size="small" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
						{error}
					</Alert>
				) : (
					<Typography sx={{ mt: 1, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{text ?? "Loading…"}</Typography>
				)}
			</DialogContent>
			<DialogActions>
				<Button color="inherit" onClick={onClose} sx={{ minHeight: { xs: 44, md: 40 } }}>Close</Button>
				<Button color="error" variant="outlined" disabled={message.isDeletedByAdmin || text === null} onClick={onCensor} sx={{ minHeight: { xs: 44, md: 40 } }}>
					Censor
				</Button>
			</DialogActions>
		</Dialog>
	);
}

export default function ChatLogsSection() {
	const [q, setQ] = useState("");
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [opened, setOpened] = useState(null);
	const [request, setRequest] = useState(null);
	const list = useAdminList("/api/admin/all-messages", { q, from: dayStart(from), to: dayStart(to, 1) });

	const dateField = (label, value, onChange) => (
		<TextField
			type="date"
			size="small"
			label={label}
			value={value}
			onChange={(e) => onChange(e.target.value)}
			slotProps={{ inputLabel: { shrink: true } }}
			sx={{ flex: { xs: "1 1 130px", md: "0 0 160px" }, "& input": { fontSize: { xs: 16, md: 14 } } }}
		/>
	);

	return (
		<>
			<AdminList
				list={list}
				label="Chat logs"
				columns={columns}
				emptyTitle="No messages"
				filtered={Boolean(q || from || to)}
				filters={
					<>
						<SearchBox label="Search by person" onSearch={setQ} />
						{dateField("From date", from, setFrom)}
						{dateField("To date", to, setTo)}
					</>
				}
				renderActions={(m) => (
					<Button
						size="small"
						variant="outlined"
						aria-label={`Open message: ${people(m)}, ${dateAndTime(m.timestamp)}`}
						onClick={() => setOpened(m)}
						sx={{ minHeight: { xs: 44, md: 32 } }}
					>
						Open
					</Button>
				)}
			/>
			{opened && (
				<MessageDialog
					key={opened._id}
					message={opened}
					onClose={() => setOpened(null)}
					onCensor={() => {
						setOpened(null);
						setRequest(censorMessageRequest(opened, list.reload));
					}}
				/>
			)}
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
