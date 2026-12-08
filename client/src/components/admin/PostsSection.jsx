import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Button, Checkbox, Chip, Link, Typography } from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import ConfirmDialog from "./ConfirmDialog";
import DateField from "./DateField";
import PostDialog from "./PostDialog";
import SelectField from "./SelectField";
import useAdminList from "./useAdminList";
import { hidePostRequest, restorePost, restorePosts } from "./adminActions";
import { dayStart, shortDate } from "./adminFormat";

const postColumns = (open) => [
	{
		key: "title",
		label: "Post",
		primary: true,
		render: (p) => (
			<>
				<Link component="button" type="button" onClick={() => open(p._id)} sx={{ font: "inherit", textAlign: "left", overflowWrap: "anywhere", minHeight: { xs: 44, md: 0 } }}>
					{p.title || "Untitled"}
				</Link>
				{p.excerpt && p.excerpt !== p.title && <Typography variant="body2" color="text.secondary">{p.excerpt}</Typography>}
			</>
		),
	},
	{ key: "author", label: "Author", width: 160, render: (p) => p.authorName || "Deleted user" },
	{ key: "date", label: "Posted", width: 130, render: (p) => shortDate(p.timestamp) },
];

const hiddenColumn = {
	key: "hidden",
	label: "Hidden",
	width: 240,
	render: (p) => `Hidden${p.hiddenBy ? ` by ${p.hiddenBy}` : ""}${p.hiddenAt ? `, ${shortDate(p.hiddenAt)}` : ""}${p.hiddenReason ? `: ${p.hiddenReason}` : ""}`,
};

const CATEGORIES = [
	["", "Any topic"],
	["general", "General"],
	["find_partner", "Find a partner"],
	["meetup_rally", "Meetups"],
	["challenge_match", "Challenges"],
	["match_result", "Match results"],
	["training", "Training"],
	["gear_exchange", "Gear exchange"],
	["gear_review", "Gear reviews"],
	["qa_forum", "Questions"],
];

export default function PostsSection() {
	const [q, setQ] = useState("");
	const [status, setStatus] = useState("");
	const [request, setRequest] = useState(null);
	const [restoring, setRestoring] = useState("");
	const [category, setCategory] = useState("");
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	// The open post is in the address, so the phone's Back button closes it.
	const [params, setParams] = useSearchParams();
	const navigate = useNavigate();
	const { state } = useLocation();
	const opened = params.get("post");
	const openPost = (id) => setParams({ post: id }, { state: { fromList: true } });
	const closePost = () => (state?.fromList ? navigate(-1) : setParams({}, { replace: true }));
	const [picked, setPicked] = useState([]);
	const list = useAdminList("/api/admin/posts", { q, status, category, from: dayStart(from), to: dayStart(to, 1) });
	// Only what is on screen can be restored.
	const chosen = list.items.filter((p) => p.status === "deleted" && picked.includes(p._id)).map((p) => p._id);
	const onPage = list.items.map((p) => p._id);
	const columns = postColumns(openPost);
	const hidden = status === "hidden";

	const restore = async (post) => {
		setRestoring(post._id);
		try {
			await restorePost(post._id);
			toast.success("Post restored.");
			list.reload();
		} catch (err) {
			toast.error(err.message);
		} finally {
			setRestoring("");
		}
	};

	const restoreChosen = () =>
		setRequest({
			title: `Restore ${chosen.length} ${chosen.length === 1 ? "post" : "posts"}?`,
			body: "They will be back on the site for everyone who could see them before.",
			confirmLabel: "Restore",
			busyLabel: "Restoring…",
			confirmColor: "primary",
			run: async () => {
				try {
					await restorePosts(chosen);
					setPicked([]);
				} finally {
					// Some may be back even if it stopped part-way.
					list.reload();
				}
			},
		});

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
				columns={hidden ? [...columns, hiddenColumn] : columns}
				emptyTitle={hidden ? "No hidden posts" : "No posts"}
				filtered={Boolean(q || category || from || to || status === "reported")}
				search={
					<>
						<SearchBox label="Search posts or authors" onSearch={setQ} />
						{statusChip("Visible", "")}
						{statusChip("Reported", "reported")}
						{statusChip("Hidden", "hidden")}
						{hidden && list.items.length > 0 && (
							<>
								<Button onClick={() => setPicked(chosen.length === onPage.length ? [] : onPage)} sx={{ minHeight: { xs: 44, md: 36 } }}>
									{chosen.length === onPage.length ? "Clear selection" : "Select all on this page"}
								</Button>
								<Button variant="contained" disabled={chosen.length === 0} onClick={restoreChosen} sx={{ minHeight: { xs: 44, md: 36 } }}>
									Restore selected ({chosen.length})
								</Button>
							</>
						)}
					</>
				}
				filtersOn={[category, from, to].filter(Boolean).length}
				filters={
					<>
						<SelectField label="Topic" value={category} onChange={setCategory} options={CATEGORIES} />
						<DateField label="From date" value={from} onChange={setFrom} />
						<DateField label="To date" value={to} onChange={setTo} />
					</>
				}
				renderActions={(p) =>
					p.status === "deleted" ? (
						<>
							<Checkbox
								checked={picked.includes(p._id)}
								onChange={(e) => setPicked((ids) => (e.target.checked ? [...ids, p._id] : ids.filter((id) => id !== p._id)))}
								slotProps={{ input: { "aria-label": `Select ${p.title || "Untitled"}` } }}
								sx={{ width: 44, height: 44 }}
							/>
							<Button size="small" variant="outlined" disabled={restoring === p._id} onClick={() => restore(p)} sx={{ minHeight: { xs: 44, md: 32 } }}>
								Restore
							</Button>
						</>
					) : (
						<Button size="small" variant="outlined" color="error" onClick={() => setRequest(hidePostRequest(p, list.reload))} sx={{ minHeight: { xs: 44, md: 32 } }}>
							Hide
						</Button>
					)
				}
			/>
			{opened && <PostDialog key={opened} postId={opened} onClose={closePost} />}
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
