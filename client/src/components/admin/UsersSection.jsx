import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, Chip } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ConfirmDialog from "./ConfirmDialog";
import DateField from "./DateField";
import useNewTab from "./useNewTab";
import useAdminList from "./useAdminList";
import { deleteUser } from "./adminActions";
import { adminPath } from "./adminSections";
import { dayStart, shortDate } from "./adminFormat";

const columns = [
	{ key: "name", label: "Name", primary: true, render: (u) => u.name },
	{ key: "email", label: "Email", render: (u) => u.email },
	{ key: "role", label: "Role", width: 100, render: (u) => (u.role === "admin" ? "Admin" : "Member") },
	{ key: "joined", label: "Joined", width: 150, render: (u) => `Joined ${shortDate(u.createdAt)}` },
	{ key: "active", label: "Last active", width: 150, render: (u) => (u.lastActive ? `Active ${shortDate(u.lastActive)}` : "") },
];

export default function UsersSection() {
	const newTab = useNewTab();
	const [q, setQ] = useState("");
	const [role, setRole] = useState("");
	const [unconfirmed, setUnconfirmed] = useState("");
	const [sort, setSort] = useState("");
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [request, setRequest] = useState(null);
	const list = useAdminList("/api/admin/users", { q, role, unconfirmed, sort, from: dayStart(from), to: dayStart(to, 1) });

	const askDelete = (user) =>
		setRequest({
			title: `Delete ${user.name}?`,
			body: "Their account, posts, comments, listings and friend connections are permanently deleted. Private messages stay with the other person. This can't be undone.",
			confirmLabel: "Delete",
			busyLabel: "Deleting…",
			run: async () => {
				await deleteUser(user._id);
				list.reload();
			},
		});

	const toggle = (label, value, set, on) => (
		<Chip label={label} clickable aria-pressed={Boolean(value)} color={value ? "primary" : "default"} variant={value ? "filled" : "outlined"} onClick={() => set(value ? "" : on)} />
	);

	return (
		<>
			<AdminList
				list={list}
				label="Users"
				columns={columns}
				emptyTitle="No users"
				filtered={Boolean(q || role || unconfirmed || from || to)}
				filters={
					<>
						<SearchBox label="Search name or email" onSearch={setQ} />
						<DateField label="Joined from" value={from} onChange={setFrom} />
						<DateField label="Joined to" value={to} onChange={setTo} />
						{toggle("Admins only", role, setRole, "admin")}
						{toggle("Email not confirmed", unconfirmed, setUnconfirmed, "1")}
						{toggle("Recently active first", sort, setSort, "active")}
					</>
				}
				renderActions={(u) => (
					<>
						<Button size="small" variant="outlined" component={RouterLink} to={`${adminPath("users")}/${u._id}`} {...newTab} aria-label={`View ${u.name}${newTab.target ? " (new tab)" : ""}`} sx={{ minHeight: { xs: 44, md: 32 }, mr: { lg: 1 } }}>
							View
						</Button>
						<Button
							size="small"
							color="error"
							variant="outlined"
							disabled={u.role === "admin"}
							onClick={() => askDelete(u)}
							sx={{ minHeight: { xs: 44, md: 32 } }}
						>
							Delete
						</Button>
					</>
				)}
			/>
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
