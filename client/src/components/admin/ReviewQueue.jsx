import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Alert, Box, Button, ButtonBase, Dialog, IconButton, Paper, Skeleton, Typography, useMediaQuery, useTheme } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import EmptyState from "../EmptyState";
import ChatViewer from "./ChatViewer";
import GroupChatViewer from "./GroupChatViewer";
import ConfirmDialog from "./ConfirmDialog";
import apiFetch from "../../utils/api";
import { approvePost, censorGroupMessageRequest, censorMessageRequest, dismissGroupMessage, dismissGroupReports, dismissMessage, hidePostRequest } from "./adminActions";
import { dateAndTime, people } from "./adminFormat";
import BackToClose from "../BackToClose";
import { chatText } from "../messages/messageUtils";
import { useFocusAfterRemoval } from "../../utils/focusMain";

const STEP = 25;
const MOST = 100;

// Things waiting for a decision: the list, and the open one's details beside it (full screen on a
// phone). An item leaves only once the server confirms it, and
// "all clear" shows only after the server has answered.
function ReviewQueue({ endpoint, emptyTitle, emptyType, label, renderRow, renderItem, approve, approveLabel, approvedText, askRemove, removeLabel }) {
	const phone = useMediaQuery(useTheme().breakpoints.down("lg"));
	const [items, setItems] = useState(null);
	const [total, setTotal] = useState(0);
	const [limit, setLimit] = useState(STEP);
	const [openId, setOpenId] = useState("");
	const closeOpen = () => setOpenId("");
	const [error, setError] = useState("");
	const [busyId, setBusyId] = useState("");
	const [request, setRequest] = useState(null);
	useFocusAfterRemoval(items?.length ?? 0);

	const load = useCallback(async () => {
		setError("");
		try {
			const res = await apiFetch(`${endpoint}?limit=${limit}`);
			const data = res.ok ? await res.json() : null;
			if (!Array.isArray(data?.items)) throw new Error("load failed");
			setItems(data.items);
			setTotal(data.total);
		} catch {
			setError("Could not load this queue.");
		}
	}, [endpoint, limit]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		load();
	}, [load]);

	// Everything loaded is done but more are waiting.
	const ranOut = items?.length === 0 && total > 0;
	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		if (ranOut) load();
	}, [ranOut, load]);

	// After a decision, a computer moves on to the next one and a phone goes back to the list.
	const remove = (...ids) => {
		const left = items.filter((item) => !ids.includes(item._id));
		const at = items.findIndex((item) => ids.includes(item._id));
		const next = left[at] || left[at - 1];
		setOpenId((current) => (current && !ids.includes(current) ? current : phone ? "" : next?._id || ""));
		setItems((prev) => prev.filter((item) => !ids.includes(item._id)));
		setTotal((n) => n - (items.length - left.length));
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
	if (!items || ranOut) {
		return (
			<Box role="status" aria-label="Loading">
				{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={140} sx={{ mb: 2 }} />)}
			</Box>
		);
	}
	if (items.length === 0 && total <= 0) {
		return <EmptyState compact type={emptyType} title={emptyTitle} description="Nothing is waiting for review." />;
	}

	// A computer always has one open; a phone shows the list until one is tapped.
	const open = items.find((item) => item._id === openId) || (phone ? null : items[0]);
	const busy = Boolean(open) && busyId === open._id;
	const details = open && (
		<>
			{renderItem(open, remove)}
			<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 2 }}>
				<Button variant="contained" disabled={busy} onClick={() => onApprove(open)} sx={{ minHeight: { xs: 44, md: 40 } }}>
					{approveLabel}
				</Button>
				{askRemove && (
					<Button
						variant="outlined"
						color="error"
						disabled={busy}
						onClick={() => setRequest(askRemove(open, () => remove(open._id)))}
						sx={{ minHeight: { xs: 44, md: 40 } }}
					>
						{removeLabel}
					</Button>
				)}
			</Box>
		</>
	);

	return (
		<>
			<Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 2fr) minmax(0, 3fr)" }, gap: 2, alignItems: "start" }}>
				<Paper variant="outlined" component="ul" aria-label={label} sx={{ listStyle: "none", m: 0, p: 0, overflow: "hidden" }}>
					{items.map((item) => {
						const row = renderRow(item);
						return (
							<Box component="li" key={item._id} sx={{ borderBottom: 1, borderColor: "divider", "&:last-child": { borderBottom: 0 } }}>
								<ButtonBase
									onClick={() => setOpenId(item._id)}
									aria-current={item._id === open?._id ? "true" : undefined}
									sx={{
										display: "block",
										width: "100%",
										textAlign: "left",
										px: 2,
										py: 1.5,
										minHeight: 64,
										bgcolor: item._id === open?._id ? "action.selected" : undefined,
										"&:hover": { bgcolor: "action.hover" },
										"&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
									}}
								>
									<Typography variant="subtitle2" component="span" noWrap sx={{ display: "block" }}>{row.title}</Typography>
									<Typography variant="body2" component="span" noWrap sx={{ display: "block", color: "error.main" }}>{row.reason}</Typography>
									<Typography variant="caption" component="span" sx={{ display: "block", color: "text.secondary" }}>{dateAndTime(item.timestamp || item.lastReportAt)}</Typography>
								</ButtonBase>
							</Box>
						);
					})}
					{total > items.length && (
						<Box component="li" sx={{ p: 2 }}>
							<Typography variant="body2" color="text.secondary">Showing {items.length} of {total}.</Typography>
							{limit < MOST && (
								<Button fullWidth onClick={() => setLimit(limit + STEP)} sx={{ mt: 1, minHeight: 44 }}>Show more</Button>
							)}
						</Box>
					)}
				</Paper>
				{!phone && (
					<Paper key={open._id} variant="outlined" component="section" aria-label="Details" sx={{ p: 2, position: "sticky", top: 80, maxHeight: "calc(100vh - 96px)", overflowY: "auto" }}>
						{details}
					</Paper>
				)}
			</Box>
			<BackToClose active={phone && Boolean(open)} onClose={closeOpen} name="review" />
			{phone && open && (
				<Dialog fullScreen open onClose={() => setOpenId("")} aria-labelledby="review-details-title" slotProps={{ paper: { sx: { borderRadius: 0 } } }}>
					<Box sx={{ display: "flex", alignItems: "center", gap: 1, p: 1, pt: "calc(8px + env(safe-area-inset-top))", borderBottom: 1, borderColor: "divider" }}>
						<IconButton aria-label="Back to the list" onClick={() => setOpenId("")} sx={{ width: 44, height: 44 }}>
							<ArrowBackIcon />
						</IconButton>
						<Typography id="review-details-title" variant="h6" component="h2">Details</Typography>
					</Box>
					<Box sx={{ p: 2, pb: "calc(16px + env(safe-area-inset-bottom))", overflowY: "auto", overscrollBehavior: "contain" }}>{details}</Box>
				</Dialog>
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

const flaggedComments = (post) => (post.comments || []).flatMap((c) => [c, ...(c.replies || [])]).filter((c) => c.isFlagged);

const postRow = (post) => {
	const comments = flaggedComments(post).length;
	const flagged = post.isFlagged || post.status === "quarantined";
	return {
		title: post.title || "Untitled",
		reason: flagged ? reasonsOf(post) || "Flagged post" : `${comments} flagged ${comments === 1 ? "comment" : "comments"}`,
	};
};

// What each member who reported it wrote.
const Reports = ({ reports = [] }) =>
	reports.map((r) => (
		<Typography key={r._id} variant="body2" color="text.secondary" sx={{ mt: 1, overflowWrap: "anywhere" }}>
			Reported by {r.reportedBy?.name || "a member"}: {r.reason}{r.details ? `. ${r.details}` : ""}
		</Typography>
	));

function FlaggedPost({ post }) {
	const comments = flaggedComments(post);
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
			<Reports reports={post.reports} />
			{!postFlagged && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>The post itself is fine; a comment on it was flagged. Hide post removes the whole post.</Typography>}
			{comments.map((c) => (
				<Box key={c._id} sx={{ mt: 1.5 }}>
					<Typography variant="body2" sx={{ color: "error.main" }}>
						Flagged comment by {c.authorName || "Deleted user"}{reasonsOf(c) ? `: ${reasonsOf(c)}` : ""}
					</Typography>
					<Quote>{c.content}</Quote>
					<Reports reports={c.reports} />
				</Box>
			))}
		</>
	);
}

export const ModerationQueue = () => (
	<ReviewQueue
		endpoint="/api/admin/flagged"
		emptyTitle="No spam detected"
		emptyType="no-posts"
		label="Flagged posts"
		renderRow={postRow}
		renderItem={(post) => <FlaggedPost post={post} />}
		approve={approvePost}
		approveLabel="Approve (not spam)"
		approvedText="Approved. It's visible on the site again."
		askRemove={hidePostRequest}
		removeLabel="Hide post"
	/>
);

// The message itself is in a private chat, which opens only with a reason.
function ReadChat({ message, onCensored }) {
	const [open, setOpen] = useState(false);
	// They leave the queue once the chat is closed: removing the open one sooner would close it.
	const censored = useRef([]);
	const close = () => {
		setOpen(false);
		if (censored.current.length > 0) onCensored(...censored.current);
		censored.current = [];
	};
	return (
		<>
			<Button variant="outlined" onClick={() => setOpen(true)} sx={{ mt: 2, minHeight: { xs: 44, md: 40 } }}>Read the chat</Button>
			{open && <ChatViewer people={[message.receiver, message.sender]} markedId={message._id} onClose={close} onChanged={(id) => censored.current.push(id)} />}
		</>
	);
}

export const ReportedMessages = () => (
	<ReviewQueue
		endpoint="/api/admin/flagged-messages"
		emptyTitle="No reported messages"
		emptyType="no-messages"
		label="Reported messages"
		renderRow={(msg) => ({ title: people(msg), reason: msg.flagReason || "Reported" })}
		renderItem={(msg, remove) => (
			<>
				<Heading who={people(msg)} when={msg.timestamp} />
				{msg.flagReason && <Typography variant="body2" sx={{ color: "error.main" }}>{msg.flagReason}</Typography>}
				<ReadChat key={msg._id} message={msg} onCensored={remove} />
			</>
		)}
		approve={dismissMessage}
		approveLabel="Dismiss report"
		approvedText="Report dismissed."
		askRemove={censorMessageRequest}
		removeLabel="Censor message"
	/>
);

// Group chats (routes/adminGroups.js): reading a group asks why first, like one-to-one chats.
function ReadGroup({ group, markedId = "", onCensored, label = "Read the group" }) {
	const [open, setOpen] = useState(false);
	const censored = useRef([]);
	const close = () => {
		setOpen(false);
		if (censored.current.length > 0) onCensored?.(...censored.current);
		censored.current = [];
	};
	return (
		<>
			<Button variant="outlined" onClick={() => setOpen(true)} sx={{ mt: 2, minHeight: { xs: 44, md: 40 } }}>{label}</Button>
			{open && <GroupChatViewer group={group} markedId={markedId} onClose={close} onChanged={(id) => censored.current.push(id)} />}
		</>
	);
}

// Who reported, in their own words (never the chat text).
const ReportList = ({ reports = [] }) =>
	reports.length > 0 && (
		<Box component="ul" sx={{ pl: 2.5, my: 1 }}>
			{reports.map((r, i) => (
				<Typography component="li" variant="body2" key={i}>
					{`${r.by?.name || "Deleted user"}: ${chatText(r.reason) || "No reason given"} (${dateAndTime(r.at)})`}
				</Typography>
			))}
		</Box>
	);

const groupLine = (msg) => `${msg.sender?.name ?? "Deleted user"} in ${msg.group?.name || "a group"}`;

export const FlaggedGroupMessages = () => (
	<ReviewQueue
		endpoint="/api/admin/groups/flagged"
		emptyTitle="No reported group messages"
		emptyType="no-messages"
		label="Reported group messages"
		renderRow={(msg) => ({ title: groupLine(msg), reason: msg.flagReason || "Reported" })}
		renderItem={(msg, remove) => (
			<>
				<Heading who={groupLine(msg)} when={msg.timestamp} />
				{msg.flagReason && <Typography variant="body2" sx={{ color: "error.main" }}>{msg.flagReason}</Typography>}
				<ReportList reports={msg.reports} />
				<ReadGroup key={msg._id} group={msg.group} markedId={msg._id} onCensored={remove} />
			</>
		)}
		approve={dismissGroupMessage}
		approveLabel="Dismiss report"
		approvedText="Report dismissed."
		askRemove={censorGroupMessageRequest}
		removeLabel="Censor message"
	/>
);

export const ReportedGroups = () => (
	<ReviewQueue
		endpoint="/api/admin/groups/reported"
		emptyTitle="No reported groups"
		emptyType="no-messages"
		label="Reported groups"
		renderRow={(g) => ({ title: g.name, reason: `${g.reportCount} ${g.reportCount === 1 ? "report" : "reports"}, ${g.memberCount} ${g.memberCount === 1 ? "member" : "members"}` })}
		renderItem={(g) => (
			<>
				<Heading who={g.name} when={g.lastReportAt} />
				<ReportList reports={g.reports} />
				<ReadGroup key={g._id} group={g} />
			</>
		)}
		approve={dismissGroupReports}
		approveLabel="Dismiss reports"
		approvedText="Reports dismissed."
	/>
);
