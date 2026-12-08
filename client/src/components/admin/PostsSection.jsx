import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import toast from "react-hot-toast";
import { Button, Chip, Link, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ConfirmDialog from "./ConfirmDialog";
import useAdminList from "./useAdminList";
import { hidePostRequest, restorePost } from "./adminActions";
import { shortDate } from "./adminFormat";

const columns = [
	{
		key: "title",
		label: "Post",
		primary: true,
		render: (p) => (
			<>
				{p.status === "deleted" ? (
					p.title || "Untitled"
				) : (
					<Link component={RouterLink} to={`/post/${p._id}`} color="inherit">{p.title || "Untitled"}</Link>
				)}
				{p.excerpt && p.excerpt !== p.title && <Typography variant="body2" color="text.secondary">{p.excerpt}</Typography>}
			</>
		),
	},
	{ key: "author", label: "Author", width: 160, render: (p) => p.authorName || "Deleted user" },
	{ key: "date", label: "Posted", width: 130, render: (p) => shortDate(p.timestamp) },
];

export default function PostsSection() {
	const [q, setQ] = useState("");
	const [status, setStatus] = useState("");
	const [request, setRequest] = useState(null);
	const [restoring, setRestoring] = useState("");
	const list = useAdminList("/api/admin/posts", { q, status });
	const hidden = status === "hidden";

	const restore = async (post) => {
		setRestoring(post._id);
		try {
			await restorePost(post._id);
			toast.success("Post restored.");
			await list.reload();
		} catch (err) {
			toast.error(err.message);
		} finally {
			setRestoring("");
		}
	};

	const statusChip = (label, value) => (
		<Chip
			label={label}
			clickable
			aria-pressed={status === value}
			color={status === value ? "primary" : "default"}
			variant={status === value ? "filled" : "outlined"}
			onClick={() => setStatus(value)}
		/>
	);

	return (
		<>
			<AdminList
				list={list}
				label="Posts"
				columns={columns}
				emptyTitle={hidden ? "No hidden posts" : "No posts"}
				filtered={Boolean(q)}
				filters={
					<>
						<SearchBox label="Search posts or authors" onSearch={setQ} />
						{statusChip("On the site", "")}
						{statusChip("Hidden", "hidden")}
					</>
				}
				renderActions={(p) =>
					p.status === "deleted" ? (
						<Button size="small" variant="outlined" disabled={restoring === p._id} onClick={() => restore(p)} sx={{ minHeight: { xs: 44, md: 32 } }}>
							Restore
						</Button>
					) : (
						<Button size="small" variant="outlined" color="error" onClick={() => setRequest(hidePostRequest(p, list.reload))} sx={{ minHeight: { xs: 44, md: 32 } }}>
							Hide
						</Button>
					)
				}
			/>
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
