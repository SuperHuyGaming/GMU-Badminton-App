import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Chip, Link, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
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
	const [flagged, setFlagged] = useState("");
	const list = useAdminList("/api/admin/comments", { q, flagged });
	return (
		<AdminList
			list={list}
			label="Comments"
			columns={commentColumns}
			emptyTitle="No comments"
			filtered={Boolean(q || flagged)}
			filters={
				<>
					<SearchBox label="Search comments or authors" onSearch={setQ} />
					<Chip
						label="Reported only"
						clickable
						aria-pressed={Boolean(flagged)}
						color={flagged ? "primary" : "default"}
						variant={flagged ? "filled" : "outlined"}
						onClick={() => setFlagged(flagged ? "" : "1")}
					/>
				</>
			}
		/>
	);
}
