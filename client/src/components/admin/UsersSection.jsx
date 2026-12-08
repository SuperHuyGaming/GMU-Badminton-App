import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, Chip, IconButton, Menu, MenuItem } from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import AdminList, { SearchBox } from "./AdminList";
import ConfirmDialog from "./ConfirmDialog";
import DateField from "./DateField";
import useNewTab from "./useNewTab";
import useAdminList from "./useAdminList";
import { deleteUser } from "./adminActions";
import { adminPath } from "./adminSections";
import { dayStart, nameOf, shortDate } from "./adminFormat";

const columns = [
	{ key: "name", label: "Name", primary: true, render: nameOf },
	{ key: "email", label: "Email", render: (u) => u.email },
	{ key: "role", label: "Role", width: 100, render: (u) => (u.role === "admin" ? "Admin" : "Member") },
	{ key: "joined", label: "Joined", width: 150, render: (u) => shortDate(u.createdAt), renderRow: (u) => `Joined ${shortDate(u.createdAt)}` },
	{ key: "active", label: "Last active", width: 150, render: (u) => shortDate(u.lastActive), renderRow: (u) => (u.lastActive ? `Active ${shortDate(u.lastActive)}` : "") },
];

// Deleting an account is rare and final, so it is kept away from View.
function RowMenu({ user, onDelete }) {
	const [anchor, setAnchor] = useState(null);
	const admin = user.role === "admin";
	return (
		<>
			<IconButton aria-label={`More for ${nameOf(user)}`} aria-haspopup="menu" aria-expanded={Boolean(anchor)} onClick={(e) => setAnchor(e.currentTarget)} sx={{ width: { xs: 44, md: 32 }, height: { xs: 44, md: 32 } }}>
				<MoreVertIcon fontSize="small" />
			</IconButton>
			<Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
				<MenuItem
					disabled={admin}
					onClick={() => {
						setAnchor(null);
						onDelete(user);
					}}
					sx={{ color: "error.main", minHeight: 44 }}
				>
					{admin ? "Admins can't be deleted" : "Delete account"}
				</MenuItem>
			</Menu>
		</>
	);
}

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
			title: `Delete ${nameOf(user)}${user.name?.trim() ? "" : ` (${user.email})`}?`,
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
				search={<SearchBox label="Search name or email" onSearch={setQ} />}
				filtersOn={[from, to, role, unconfirmed, sort].filter(Boolean).length}
				filters={
					<>
						<DateField label="Joined from" value={from} onChange={setFrom} />
						<DateField label="Joined to" value={to} onChange={setTo} />
						{toggle("Admins only", role, setRole, "admin")}
						{toggle("Email not confirmed", unconfirmed, setUnconfirmed, "1")}
						{toggle("Recently active first", sort, setSort, "active")}
					</>
				}
				renderActions={(u) => (
					<>
						<Button size="small" variant="outlined" component={RouterLink} to={`${adminPath("users")}/${u._id}`} {...newTab} aria-label={`View ${nameOf(u)}${newTab.target ? " (new tab)" : ""}`} sx={{ minHeight: { xs: 44, md: 32 }, mr: { lg: 1 } }}>
							View
						</Button>
						<RowMenu user={u} onDelete={askDelete} />
					</>
				)}
			/>
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
