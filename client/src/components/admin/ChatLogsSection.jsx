import { useState } from "react";
import { Button, Chip, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ChatViewer from "./ChatViewer";
import DateField from "./DateField";
import PersonPicker from "./PersonPicker";
import useAdminList from "./useAdminList";
import { dateAndTime, dayStart } from "./adminFormat";

const pair = (row) => row.people.map((p) => p.name).join(" and ");

// Names, with emails under them: two members can have almost the same name.
const pairWithEmails = (row) => (
	<>
		{pair(row)}
		<Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{row.people.map((p) => p.email || "no account").join(", ")}</Typography>
	</>
);

const chatColumns = [
	{ key: "people", label: "Between", primary: true, render: pairWithEmails },
	{ key: "count", label: "Messages", width: 180, render: (c) => `${c.count} ${c.count === 1 ? "message" : "messages"}${c.reported ? `, ${c.reported} reported` : ""}` },
	{ key: "last", label: "Last message", width: 220, render: (c) => dateAndTime(c.lastAt) },
];

const chatRead = (row) => {
	if (row.group) return `Group: ${row.group.name || "Unnamed group"}`;
	if (!row.people?.length) return "Unknown chat";
	return pairWithEmails(row);
};

const logColumns = [
	{ key: "admin", label: "Who looked", primary: true, width: 180, render: (e) => e.adminName },
	{ key: "people", label: "Chat", render: chatRead },
	{ key: "reason", label: "Reason", render: (e) => e.reason },
	{ key: "when", label: "When", width: 200, render: (e) => dateAndTime(e.openedAt) },
];

// Whole conversations, without their text; opening one asks for a reason. `member` is { _id, name }
// to show one person's chats only; without it, one or two people can be picked.
export function ChatList({ member, extraFilters }) {
	const [q, setQ] = useState("");
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [opened, setOpened] = useState(null);
	const [first, setFirst] = useState(null);
	const [second, setSecond] = useState(null);
	const [one, other] = [first, second].filter(Boolean);
	const list = useAdminList("/api/admin/chats", { user: (member || one)?._id, with: other?._id, q, from: dayStart(from), to: dayStart(to, 1) });

	// The member being looked at goes last, so their messages are on the right, as in their own app.
	const open = (row) => setOpened(member ? [...row.people].sort((a, b) => (a._id === member._id) - (b._id === member._id)) : row.people);

	return (
		<>
			<AdminList
				list={list}
				label="Chats"
				columns={chatColumns}
				emptyTitle={other ? `${one.name} and ${other.name} have never chatted` : one ? `${one.name} has no chats` : "No chats"}
				filtered={Boolean(q || from || to)}
				search={
					<>
						{extraFilters}
						{member ? (
							<SearchBox label="Search by person" onSearch={setQ} />
						) : (
							<>
								<PersonPicker label="Person 1" value={first} onChange={setFirst} not={second} />
								<PersonPicker label="Person 2" value={second} onChange={setSecond} not={first} />
							</>
						)}
					</>
				}
				filters={
					<>
						<DateField label="From date" value={from} onChange={setFrom} />
						<DateField label="To date" value={to} onChange={setTo} />
					</>
				}
				filtersOn={[from, to].filter(Boolean).length}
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
	return <AdminList list={list} label="Access log" columns={logColumns} emptyTitle="No admin has opened a chat" search={extraFilters} />;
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
