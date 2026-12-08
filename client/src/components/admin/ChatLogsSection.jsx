import { useState } from "react";
import { Button, TextField, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ConfirmDialog from "./ConfirmDialog";
import useAdminList from "./useAdminList";
import { censorMessageRequest } from "./adminActions";
import { dateAndTime, dayStart } from "./adminFormat";

const columns = [
	{
		key: "people",
		label: "From → to",
		width: 220,
		primary: true,
		render: (m) => `${m.sender?.name ?? "Deleted user"} → ${m.receiver?.name ?? "Deleted user"}`,
	},
	{
		key: "text",
		label: "Message",
		render: (m) =>
			m.isDeletedByAdmin ? (
				<Typography variant="body2" sx={{ color: "error.main", fontStyle: "italic" }}>Censored</Typography>
			) : (
				m.content
			),
	},
	{ key: "date", label: "Date", width: 190, render: (m) => dateAndTime(m.timestamp) },
];

export default function ChatLogsSection() {
	const [q, setQ] = useState("");
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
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
						color="error"
						disabled={m.isDeletedByAdmin}
						onClick={() => setRequest(censorMessageRequest(m, list.reload))}
						sx={{ minHeight: { xs: 44, md: 32 } }}
					>
						Censor
					</Button>
				)}
			/>
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
