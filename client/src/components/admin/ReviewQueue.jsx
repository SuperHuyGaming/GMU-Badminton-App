import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Alert, Box, Button, Paper, Skeleton, Stack, Typography } from "@mui/material";
import EmptyState from "../EmptyState";
import ConfirmDialog from "./ConfirmDialog";
import apiFetch from "../../utils/api";
import { approvePost, censorMessageRequest, dismissMessage, hidePostRequest } from "./adminActions";
import { dateAndTime } from "./adminFormat";

// A list of things waiting for a decision. An item leaves only once the server confirms it, and
// "all clear" shows only after the server has answered.
function ReviewQueue({ endpoint, emptyTitle, emptyType, onChanged, renderItem, approve, approveLabel, approvedText, askRemove, removeLabel }) {
	const [items, setItems] = useState(null);
	const [error, setError] = useState("");
	const [busyId, setBusyId] = useState("");
	const [request, setRequest] = useState(null);

	const load = useCallback(async () => {
		setError("");
		try {
			const res = await apiFetch(endpoint);
			const data = res.ok ? await res.json() : null;
			if (!Array.isArray(data)) throw new Error("load failed");
			setItems(data);
		} catch {
			setError("Could not load this queue.");
		}
	}, [endpoint]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		load();
	}, [load]);

	const remove = (id) => {
		setItems((prev) => prev.filter((item) => item._id !== id));
		onChanged?.();
	};

	const onApprove = async (item) => {
		setBusyId(item._id);
		try {
			await approve(item._id);
			toast.success(approvedText);
			remove(item._id);
		} catch (err) {
			toast.error(err.message);
		} finally {
			setBusyId("");
		}
	};

	if (error) {
		return (
			<Alert severity="error" action={<Button color="inherit" size="small" onClick={load}>Try again</Button>}>
				{error}
			</Alert>
		);
	}
	if (!items) {
		return (
			<Box role="status" aria-label="Loading">
				{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={140} sx={{ mb: 2 }} />)}
			</Box>
		);
	}
	return (
		<>
			{items.length === 0 ? (
				<EmptyState compact type={emptyType} title={emptyTitle} description="Nothing is waiting for review." />
			) : (
				<Stack spacing={2}>
					{items.map((item) => (
						<Paper key={item._id} variant="outlined" sx={{ p: 2 }}>
							{renderItem(item)}
							<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 2 }}>
								<Button variant="contained" disabled={busyId === item._id} onClick={() => onApprove(item)} sx={{ minHeight: { xs: 44, md: 40 } }}>
									{approveLabel}
								</Button>
								<Button
									variant="outlined"
									color="error"
									disabled={busyId === item._id}
									onClick={() => setRequest(askRemove(item, () => remove(item._id)))}
									sx={{ minHeight: { xs: 44, md: 40 } }}
								>
									{removeLabel}
								</Button>
							</Box>
						</Paper>
					))}
				</Stack>
			)}
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}

const Quote = ({ children }) => (
	<Typography
		variant="body2"
		sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", p: 1.5, mt: 1, bgcolor: "background.default", border: 1, borderColor: "divider", borderRadius: 1 }}
	>
		{children}
	</Typography>
);

const Heading = ({ who, when }) => (
	<Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 1 }}>
		<Typography variant="subtitle2">{who}</Typography>
		<Typography variant="caption" color="text.secondary">{dateAndTime(when)}</Typography>
	</Box>
);

const reasonsOf = (entry) =>
	[...new Set([...(entry.spamReasons || []), ...(entry.reports || []).map((r) => r.reason)].filter(Boolean))].join(", ");

function FlaggedPost({ post }) {
	const comments = (post.comments || []).flatMap((c) => [c, ...(c.replies || [])]).filter((c) => c.isFlagged);
	const postFlagged = post.isFlagged || post.status === "quarantined";
	const reasons = reasonsOf(post);
	return (
		<>
			<Heading who={post.authorName || "Deleted user"} when={post.timestamp} />
			<Typography variant="subtitle1" sx={{ mt: 0.5 }}>{post.title}</Typography>
			{postFlagged && (
				<Typography variant="body2" sx={{ color: "error.main" }}>{reasons ? `Flagged: ${reasons}` : "This post was flagged"}</Typography>
			)}
			{post.content && <Quote>{post.content}</Quote>}
			{comments.map((c) => (
				<Box key={c._id} sx={{ mt: 1.5 }}>
					<Typography variant="body2" sx={{ color: "error.main" }}>
						Flagged comment by {c.authorName || "Deleted user"}{reasonsOf(c) ? `: ${reasonsOf(c)}` : ""}
					</Typography>
					<Quote>{c.content}</Quote>
				</Box>
			))}
		</>
	);
}

export const ModerationQueue = ({ onChanged }) => (
	<ReviewQueue
		endpoint="/api/admin/flagged"
		emptyTitle="No spam detected"
		emptyType="no-posts"
		onChanged={onChanged}
		renderItem={(post) => <FlaggedPost post={post} />}
		approve={approvePost}
		approveLabel="Approve (not spam)"
		approvedText="Approved. It's visible on the site again."
		askRemove={hidePostRequest}
		removeLabel="Hide post"
	/>
);

export const ReportedMessages = ({ onChanged }) => (
	<ReviewQueue
		endpoint="/api/admin/flagged-messages"
		emptyTitle="No reported messages"
		emptyType="no-messages"
		onChanged={onChanged}
		renderItem={(msg) => (
			<>
				<Heading who={`${msg.sender?.name ?? "Deleted user"} → ${msg.receiver?.name ?? "Deleted user"}`} when={msg.timestamp} />
				{msg.flagReason && <Typography variant="body2" sx={{ color: "error.main" }}>{msg.flagReason}</Typography>}
				<Quote>{msg.content}</Quote>
			</>
		)}
		approve={dismissMessage}
		approveLabel="Dismiss report"
		approvedText="Report dismissed."
		askRemove={censorMessageRequest}
		removeLabel="Censor message"
	/>
);
