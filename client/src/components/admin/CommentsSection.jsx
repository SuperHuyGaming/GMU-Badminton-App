import { useState } from "react";
import toast from "react-hot-toast";
import { Link as RouterLink } from "react-router-dom";
import { Button, Chip, Link, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import { notSpam } from "./adminActions";
import useAdminList from "./useAdminList";
import { adminPath } from "./adminSections";
import { dateAndTime } from "./adminFormat";

const did = { post: "Posted", comment: "Commented", reply: "Replied", reaction: "Reacted" };

const text = {
	key: "text",
	label: "What they wrote",
	primary: true,
	render: (e) => (
		<>
			{e.kind === "reaction" ? `Reacted ${e.text}` : e.text || "(no text)"}
			{e.flagged && <Typography variant="caption" component="span" sx={{ display: "block", color: "error.main" }}>Reported</Typography>}
			{e.spam?.length > 0 && <Typography variant="caption" component="span" color="text.secondary" sx={{ display: "block" }}>Possible spam: {e.spam.join(", ")}</Typography>}
		</>
	),
};
const post = {
	key: "post",
	label: "Post",
	width: 240,
	render: (e) =>
		e.postHidden ? `${e.postTitle || "Untitled"} (hidden)` : <Link component={RouterLink} to={`/post/${e.postId}`} color="inherit">{e.postTitle || "Untitled"}</Link>,
};
const when = { key: "when", label: "Date", width: 200, render: (e) => dateAndTime(e.at) };

const commentColumns = [
	text,
	{
		key: "author",
		label: "By",
		width: 160,
		render: (e) => (e.authorId ? <Link component={RouterLink} to={`${adminPath("users")}/${e.authorId}`} color="inherit">{e.authorName || "Deleted user"}</Link> : e.authorName || "Deleted user"),
	},
	post,
	when,
];
const activityColumns = [text, { key: "kind", label: "What", width: 110, render: (e) => did[e.kind] }, post, when];

// One member's posts, comments, replies and reactions.
export function MemberActivity({ memberId }) {
	const [q, setQ] = useState("");
	const list = useAdminList(`/api/admin/members/${memberId}/activity`, { q });
	return <AdminList list={list} label="Activity" columns={activityColumns} emptyTitle="No activity" filtered={Boolean(q)} filters={<SearchBox label="Search their activity" onSearch={setQ} />} />;
}

export default function CommentsSection() {
	const [q, setQ] = useState("");
	const [show, setShow] = useState("");
	const list = useAdminList("/api/admin/comments", { q, show });
	const clear = async (entry) => {
		try {
			// A row's id is "comment-<id>" or "reply-<id>".
			await notSpam(entry._id.split("-")[1]);
			list.reload();
		} catch (err) {
			toast.error(err.message);
		}
	};
	const chip = (label, value) => (
		<Chip
			label={label}
			clickable
			aria-pressed={show === value}
			color={show === value ? "primary" : "default"}
			variant={show === value ? "filled" : "outlined"}
			onClick={() => setShow(show === value ? "" : value)}
		/>
	);
	return (
		<AdminList
			list={list}
			label="Comments"
			columns={commentColumns}
			emptyTitle="No comments"
			filtered={Boolean(q || show)}
			renderActions={
				show === "spam"
					? (e) => (
						<Button size="small" variant="outlined" aria-label={`Not spam: ${e.text}`} onClick={() => clear(e)} sx={{ minHeight: { xs: 44, md: 32 } }}>
							Not spam
						</Button>
					)
					: undefined
			}
			filters={
				<>
					<SearchBox label="Search comments or authors" onSearch={setQ} />
					{chip("Reported", "reported")}
					{chip("Possible spam", "spam")}
				</>
			}
		/>
	);
}
