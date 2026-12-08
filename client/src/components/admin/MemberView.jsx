import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { Alert, Avatar, Box, Button, Card, CardContent, Skeleton, Tab, Tabs, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import EmptyState from "../EmptyState";
import { ChatList } from "./ChatLogsSection";
import { MemberActivity } from "./CommentsSection";
import usePageTitle from "./usePageTitle";
import { adminPath } from "./adminSections";
import { dateAndTime, nameOf, shortDate } from "./adminFormat";
import apiFetch from "../../utils/api";
import Dashboard from "../../pages/Dashboard";

const TABS = [
	["home", "Home"],
	["activity", "Activity"],
	["chats", "Chats"],
];

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;
const edgeToEdge = { mx: { xs: -2, sm: -3, md: 0 }, borderRadius: { xs: 0, md: 1 } };

const LoadError = ({ children, onRetry }) => (
	<Alert severity="error" action={onRetry && <Button color="inherit" size="small" onClick={onRetry}>Try again</Button>}>
		{children}
	</Alert>
);

// The community feed as this member gets it, without buttons.
function MemberFeed({ memberId }) {
	const [items, setItems] = useState(null);
	const [next, setNext] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);

	const load = useCallback(
		async (cursor) => {
			setBusy(true);
			setError(false);
			try {
				const res = await apiFetch(`/api/admin/members/${memberId}/feed?tab=latest&limit=10${cursor ? `&cursor=${cursor}` : ""}`);
				if (!res.ok) throw new Error("load failed");
				const body = await res.json();
				setItems((prev) => (cursor ? [...prev, ...body.feed] : body.feed));
				setNext(body.hasMore ? body.nextCursor : null);
			} catch {
				setError(true);
			} finally {
				setBusy(false);
			}
		},
		[memberId]
	);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		load();
	}, [load]);

	return (
		<Box component="section" aria-labelledby="member-feed" sx={{ mt: 3 }}>
			<Typography id="member-feed" variant="h6" component="h2" sx={{ mb: 1.5 }}>Their community feed</Typography>
			{!items && !error && <Skeleton variant="rounded" height={160} />}
			{items?.length === 0 && <EmptyState compact type="no-posts" title="Nothing in their feed" description="No posts this member can see." />}
			{items?.map((p) => (
				<Card key={p._id} sx={{ ...edgeToEdge, mb: 1.5 }}>
					<CardContent>
						<Typography variant="subtitle2">
							{p.authorName || "Deleted user"}
							<Typography variant="caption" color="text.secondary" component="span"> · {dateAndTime(p.createdAt)}{p.visibility === "FRIENDS_ONLY" ? " · Friends only" : p.visibility === "ONLY_ME" ? " · Only them" : ""}{p.pendingReview ? " · Waiting for review" : ""}</Typography>
						</Typography>
						{p.title && <Typography variant="subtitle1" sx={{ overflowWrap: "anywhere" }}>{p.title}</Typography>}
						{p.content && p.content !== p.title && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{p.content}</Typography>}
						{(p.images?.[0] || p.image) && <Box component="img" src={p.images?.[0] || p.image} alt="" loading="lazy" sx={{ display: "block", mt: 1, maxWidth: "100%", maxHeight: 320, borderRadius: 1 }} />}
						<Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
							{plural(p.reactions?.length || p.likes || 0, "reaction")}, {plural(p.comments || 0, "comment")}
						</Typography>
					</CardContent>
				</Card>
			))}
			{error && <LoadError onRetry={() => load(next)}>Could not load their feed.</LoadError>}
			{next && !error && (
				<Button fullWidth variant="outlined" disabled={busy} onClick={() => load(next)} sx={{ minHeight: 44 }}>
					{busy ? "Loading…" : "Show more"}
				</Button>
			)}
		</Box>
	);
}

// One member, seen from the side: their Home, what they did, and their chats. View-only.
export default function MemberView({ memberId }) {
	const [member, setMember] = useState(null);
	const [error, setError] = useState("");
	const [attempt, setAttempt] = useState(0);
	const [params, setParams] = useSearchParams();
	const tab = TABS.some(([id]) => id === params.get("tab")) ? params.get("tab") : "home";

	usePageTitle(member ? `${member.name} | Admin` : "Member | Admin");

	useEffect(() => {
		let current = true;
		const load = async () => {
			setError("");
			try {
				const res = await apiFetch(`/api/admin/members/${memberId}`);
				if (!res.ok) throw new Error("load failed");
				const body = await res.json();
				if (current) setMember({ ...body, name: nameOf(body) });
			} catch (err) {
				if (current) setError([400, 404].includes(err?.status) ? "This account no longer exists." : "Could not load this member.");
			}
		};
		load();
		return () => {
			current = false;
		};
	}, [memberId, attempt]);

	return (
		<>
			<Button component={RouterLink} to={adminPath("users")} startIcon={<ArrowBackIcon />} color="inherit" sx={{ minHeight: 44, ml: -1, mb: 0.5 }}>
				Users
			</Button>
			{error && <LoadError onRetry={error.startsWith("Could") ? () => setAttempt((n) => n + 1) : undefined}>{error}</LoadError>}
			{!member && !error && <Skeleton variant="rounded" height={96} />}
			{member && (
				<>
					<Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
						<Avatar src={member.profilePic || undefined} alt="" sx={{ width: 56, height: 56 }}>{member.name?.charAt(0)}</Avatar>
						<Box sx={{ minWidth: 0 }}>
							<Typography variant="h4" component="h1" sx={{ overflowWrap: "anywhere" }}>{member.name}</Typography>
							<Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{member.email}</Typography>
							<Typography variant="body2" color="text.secondary">
								{member.role === "admin" ? "Admin" : "Member"} since {shortDate(member.createdAt)}. Last active {dateAndTime(member.lastActive) || "unknown"}. {plural(member.postCount, "post")}, {plural(member.friendCount, "friend")}, {plural(member.tournamentCount || 0, "tournament")}. Email {member.emailVerified ? "confirmed" : "not confirmed"}.
							</Typography>
						</Box>
					</Box>
					<Tabs value={tab} onChange={(_, id) => setParams({ tab: id }, { replace: true })} variant="fullWidth" aria-label={`Looking at ${member.name}`} sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
						{TABS.map(([id, label]) => <Tab key={id} value={id} label={label} id={`member-tab-${id}`} aria-controls="member-panel" sx={{ minHeight: 48 }} />)}
					</Tabs>
					<Box role="tabpanel" id="member-panel" aria-labelledby={`member-tab-${tab}`}>
						{tab === "home" && (
							<>
								<Alert severity="info" sx={{ mb: 2 }}>This is what {member.name} sees. You can look, but not press anything, and they can&apos;t tell.</Alert>
								<Box inert>
									<Dashboard viewAs={member} />
								</Box>
								<MemberFeed memberId={memberId} />
							</>
						)}
						{tab === "activity" && <MemberActivity memberId={memberId} />}
						{tab === "chats" && <ChatList member={member} />}
					</Box>
				</>
			)}
		</>
	);
}
