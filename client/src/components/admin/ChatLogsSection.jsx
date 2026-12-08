import { useState } from "react";
import { Button, Chip, TextField } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ChatViewer from "./ChatViewer";
import useAdminList from "./useAdminList";
import { dateAndTime, dayStart } from "./adminFormat";

const pair = (row) => row.people.map((p) => p.name).join(" and ");

const chatColumns = [
	{ key: "people", label: "Between", primary: true, render: pair },
	{ key: "count", label: "Messages", width: 180, render: (c) => `${c.count} ${c.count === 1 ? "message" : "messages"}${c.reported ? `, ${c.reported} reported` : ""}` },
	{ key: "last", label: "Last message", width: 220, render: (c) => dateAndTime(c.lastAt) },
];

const logColumns = [
	{ key: "admin", label: "Who looked", primary: true, width: 180, render: (e) => e.adminName },
	{ key: "people", label: "Chat between", render: pair },
	{ key: "reason", label: "Reason", render: (e) => e.reason },
	{ key: "when", label: "When", width: 200, render: (e) => dateAndTime(e.openedAt) },
];

// Whole conversations, without their text; opening one asks for a reason. `member` is { _id, name }
// to show one person's chats only.
export function ChatList({ member, extraFilters }) {
	const [q, setQ] = useState("");
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [opened, setOpened] = useState(null);
	const list = useAdminList("/api/admin/chats", { user: member?._id, q, from: dayStart(from), to: dayStart(to, 1) });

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
	// The member being looked at goes last, so their messages are on the right, as in their own app.
	const open = (row) => setOpened(member ? [...row.people].sort((a, b) => (a._id === member._id) - (b._id === member._id)) : row.people);

	return (
		<>
			<AdminList
				list={list}
				label="Chats"
				columns={chatColumns}
				emptyTitle="No chats"
				filtered={Boolean(q || from || to)}
				filters={
					<>
						<SearchBox label="Search by person" onSearch={setQ} />
						{dateField("From date", from, setFrom)}
						{dateField("To date", to, setTo)}
						{extraFilters}
					</>
				}
				renderActions={(row) => (
					<Button size="small" variant="outlined" aria-label={`Open chat: ${pair(row)}`} onClick={() => open(row)} sx={{ minHeight: { xs: 44, md: 32 } }}>
						Open
					</Button>
				)}
			/>
			{opened && <ChatViewer people={opened} onClose={() => setOpened(null)} onChanged={list.reload} />}
		</>
	);
}

function AccessLog({ extraFilters }) {
	const list = useAdminList("/api/admin/chats/access-log");
	return <AdminList list={list} label="Access log" columns={logColumns} emptyTitle="No admin has opened a chat" filters={extraFilters} />;
}

export default function ChatLogsSection() {
	const [view, setView] = useState("chats");
	const chip = (id, label) => (
		<Chip
			label={label}
			clickable
			aria-pressed={view === id}
			color={view === id ? "primary" : "default"}
			variant={view === id ? "filled" : "outlined"}
			onClick={() => setView(id)}
		/>
	);
	const views = (
		<>
			{chip("chats", "Chats")}
			{chip("log", "Who looked")}
		</>
	);
	return view === "chats" ? <ChatList extraFilters={views} /> : <AccessLog extraFilters={views} />;
}
