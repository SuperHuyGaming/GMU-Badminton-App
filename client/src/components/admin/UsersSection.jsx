import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, Chip, Link } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ConfirmDialog from "./ConfirmDialog";
import useAdminList from "./useAdminList";
import { deleteUser } from "./adminActions";
import { adminPath } from "./adminSections";
import { shortDate } from "./adminFormat";

const columns = [
	{ key: "name", label: "Name", primary: true, render: (u) => <Link component={RouterLink} to={`${adminPath("users")}/${u._id}`} color="inherit">{u.name}</Link> },
	{ key: "email", label: "Email", render: (u) => u.email },
	{ key: "role", label: "Role", width: 100, render: (u) => (u.role === "admin" ? "Admin" : "Member") },
	{ key: "joined", label: "Joined", width: 130, render: (u) => shortDate(u.createdAt) },
];

export default function UsersSection() {
	const [q, setQ] = useState("");
	const [role, setRole] = useState("");
	const [request, setRequest] = useState(null);
	const list = useAdminList("/api/admin/users", { q, role });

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

	return (
		<>
			<AdminList
				list={list}
				label="Users"
				columns={columns}
				emptyTitle="No users"
				filtered={Boolean(q || role)}
				filters={
					<>
						<SearchBox label="Search name or email" onSearch={setQ} />
						<Chip
							label="Admins only"
							clickable
							aria-pressed={role === "admin"}
							color={role ? "primary" : "default"}
							variant={role ? "filled" : "outlined"}
							onClick={() => setRole(role ? "" : "admin")}
						/>
					</>
				}
				renderActions={(u) => (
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
				)}
			/>
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
