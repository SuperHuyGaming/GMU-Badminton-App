import { useState } from "react";
import toast from "react-hot-toast";
import { Link as RouterLink } from "react-router-dom";
import { Button, Chip, Link, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import DateField from "./DateField";
import SelectField from "./SelectField";
import { notSpam } from "./adminActions";
import useAdminList from "./useAdminList";
import { adminPath } from "./adminSections";
import { dateAndTime, dayStart } from "./adminFormat";

const did = {
	post: "Posted",
	comment: "Commented",
	reply: "Replied",
	reaction: "Reacted",
	signup: "Joined a game",
	match: "Match",
	listing: "Item for sale",
	feedback: "Sent feedback",
	report: "Reported",
};
const KINDS = [
	["", "Everything"],
	["post", "Posts"],
	["comment", "Comments"],
	["reply", "Replies"],
	["reaction", "Reactions"],
	["signup", "Games joined"],
	["match", "Matches"],
	["listing", "Items for sale"],
	["feedback", "Feedback and problems"],
	["report", "Reports made"],
];

const details = (e) => {
	if (e.kind === "reaction") return `Reacted ${e.text}`;
	if (e.kind === "report") return `Reason: ${e.text || "none given"}`;
	if (e.kind === "signup") return e.text === "waitlist" ? "On the waitlist" : "Has a spot";
	if (e.kind === "match") return e.text.charAt(0).toUpperCase() + e.text.slice(1);
	return e.text || "(no text)";
};

const text = {
	key: "text",
	label: "What they wrote",
	primary: true,
	render: (e) => (
		<>
			{details(e)}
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
		!e.postId ? null : e.postHidden ? `${e.postTitle || "Untitled"} (hidden)` : <Link component={RouterLink} to={`/post/${e.postId}`}>{e.postTitle || "Untitled"}</Link>,
};
const when = { key: "when", label: "Date", width: 200, render: (e) => dateAndTime(e.at) };

const commentColumns = [
	text,
	{
		key: "author",
		label: "By",
		width: 160,
		render: (e) => (e.authorId ? <Link component={RouterLink} to={`${adminPath("users")}/${e.authorId}`}>{e.authorName || "Deleted user"}</Link> : e.authorName || "Deleted user"),
	},
	post,
	when,
];
const activityColumns = [{ ...text, label: "Details" }, { key: "kind", label: "What", width: 130, render: (e) => (e.bug ? "Reported a problem" : did[e.kind]) }, post, when];

// What one member did, from what the site already saves. It doesn't track which pages they look at.
export function MemberActivity({ memberId }) {
	const [q, setQ] = useState("");
	const [kind, setKind] = useState("");
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const list = useAdminList(`/api/admin/members/${memberId}/activity`, { q, kind, from: dayStart(from), to: dayStart(to, 1) });
	return (
		<AdminList
			list={list}
			label="Activity"
			columns={activityColumns}
			emptyTitle="No activity"
			filtered={Boolean(q || kind || from || to)}
			search={<SearchBox label="Search their activity" onSearch={setQ} />}
			filtersOn={[kind, from, to].filter(Boolean).length}
			filters={
				<>
					<SelectField label="Show" value={kind} onChange={setKind} options={KINDS} />
					<DateField label="From date" value={from} onChange={setFrom} />
					<DateField label="To date" value={to} onChange={setTo} />
				</>
			}
		/>
	);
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
			search={
				<>
					<SearchBox label="Search comments or authors" onSearch={setQ} />
					{chip("Reported", "reported")}
					{chip("Possible spam", "spam")}
				</>
			}
		/>
	);
}
