// client/src/pages/Admin.jsx
// The admin area: /admin is the overview, /admin/<section> is one section and /admin/users/<id> is one
// member. Only the open section
// loads its data.
import { useState } from "react";
import { Link as RouterLink, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Box, Button, Card, CardActionArea, Skeleton, Tab, Tabs, Typography } from "@mui/material";
import PageHeader from "../components/layout/PageHeader";
import { AdminMenu } from "../components/admin/AdminShell";
import { adminPath, adminSections } from "../components/admin/adminSections";
import usePageTitle from "../components/admin/usePageTitle";
import useAdminSummary from "../components/admin/useAdminSummary";
import CrashReportsSection from "../components/admin/CrashReportsSection";
import ChatLogsSection from "../components/admin/ChatLogsSection";
import CommentsSection from "../components/admin/CommentsSection";
import ConfirmDialog from "../components/admin/ConfirmDialog";
import FeedbackManager from "../components/admin/FeedbackManager";
import MemberView from "../components/admin/MemberView";
import PostsSection from "../components/admin/PostsSection";
import { FlaggedGroupMessages, ModerationQueue, ReportedGroups, ReportedMessages } from "../components/admin/ReviewQueue";
import SpamCheckPanel from "../components/admin/SpamCheckPanel";
import UsersSection from "../components/admin/UsersSection";
import VisitorStats from "../components/admin/VisitorStats";
import { deleteFeedback } from "../components/admin/adminActions";
import NotFound from "./NotFound";
import TournamentApprovals from "./admin/TournamentApprovals";

// Counts that link to each queue. Phones show the same numbers in the section list instead.
function NeedsReview({ summary, failed }) {
	if (!summary && failed) return null;
	return (
		<Box component="section" aria-labelledby="needs-review" sx={{ mt: 3, display: { xs: "none", md: "block" } }}>
			<Typography id="needs-review" variant="h6" component="h2" sx={{ mb: 1.5 }}>Needs review</Typography>
			<Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 2 }}>
				{adminSections.filter((s) => s.countKey).map((section) => {
					const count = summary?.[section.countKey];
					return (
						<Card key={section.id}>
							<CardActionArea component={RouterLink} to={adminPath(section.id)} sx={{ p: 2, height: "100%" }}>
								<Typography variant="h4" component="p" sx={{ color: count > 0 ? "error.main" : "text.primary" }}>
									{summary ? count : <Skeleton width={32} />}
								</Typography>
								<Typography variant="body2" color="text.secondary">{section.label}</Typography>
							</CardActionArea>
						</Card>
					);
				})}
			</Box>
		</Box>
	);
}

function FeedbackSection({ kind, onChanged }) {
	const [request, setRequest] = useState(null);
	const [version, setVersion] = useState(0);
	const askDelete = (_type, id) =>
		setRequest({
			title: "Delete this report?",
			body: "The report is permanently deleted. This can't be undone.",
			confirmLabel: "Delete",
			busyLabel: "Deleting…",
			run: async () => {
				await deleteFeedback(id);
				setVersion((v) => v + 1);
			},
		});
	return (
		<>
			<FeedbackManager reloadKey={version} kind={kind} promptDelete={askDelete} onChanged={onChanged} />
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}

// What members reported, and the crashes the site noticed by itself.
function ProblemsSection({ onChanged }) {
	const [params, setParams] = useSearchParams();
	const view = params.get("view") === "automatic" ? "automatic" : "members";
	return (
		<>
			<Tabs value={view} onChange={(_, id) => setParams({ view: id }, { replace: true })} aria-label="Kind of problem" sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
				<Tab value="members" label="Reported by members" id="problems-tab-members" aria-controls="problems-panel" sx={{ minHeight: 48 }} />
				<Tab value="automatic" label="Automatic" id="problems-tab-automatic" aria-controls="problems-panel" sx={{ minHeight: 48 }} />
			</Tabs>
			<Box role="tabpanel" id="problems-panel" aria-labelledby={`problems-tab-${view}`}>
				{view === "members" ? (
					<FeedbackSection kind="errors" onChanged={onChanged} />
				) : (
					<>
						<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Saved when the site breaks in someone&apos;s browser. No names are kept.</Typography>
						<CrashReportsSection />
					</>
				)}
			</Box>
		</>
	);
}

// Old addresses of what is now one page.
// Two queues: single messages, and whole groups members reported.
function GroupChatsSection() {
	const [params, setParams] = useSearchParams();
	const view = params.get("view") === "groups" ? "groups" : "messages";
	return (
		<>
			<Tabs value={view} onChange={(_, v) => setParams(v === "groups" ? { view: "groups" } : {}, { replace: true })} sx={{ mb: 2 }} aria-label="Group chat reports">
				<Tab value="messages" label="Messages" sx={{ minHeight: 44 }} />
				<Tab value="groups" label="Groups" sx={{ minHeight: 44 }} />
			</Tabs>
			{view === "groups" ? <ReportedGroups /> : <FlaggedGroupMessages />}
		</>
	);
}

const MOVED = { errors: "/admin/problems", crashes: "/admin/problems?view=automatic" };

const sectionBody = (id, refresh) => {
	switch (id) {
		case "moderation": return <ModerationQueue />;
		case "reported-messages": return <ReportedMessages />;
		case "group-chats": return <GroupChatsSection />;
		case "spam-check": return <SpamCheckPanel />;
		case "feedback": return <FeedbackSection key="feedback" kind="feedback" onChanged={refresh} />;
		case "problems": return <ProblemsSection onChanged={refresh} />;
		case "chat-logs": return <ChatLogsSection />;
		case "users": return <UsersSection />;
		case "posts": return <PostsSection />;
		case "comments": return <CommentsSection />;
		default: return null;
	}
};

export default function Admin() {
	const { section: id = "", recordId = "" } = useParams();
	const { summary, failed, refresh } = useAdminSummary();
	const section = adminSections.find((s) => s.id === id);
	// A member's own page sets its title to their name.
	usePageTitle(recordId ? "" : section ? `${section.label} | Admin` : "Admin");

	if (MOVED[id] && !recordId) return <Navigate to={MOVED[id]} replace />;
	if (!id) {
		return (
			<>
				<PageHeader title="Admin" />
				<VisitorStats />
				{failed && (
					<Alert severity="error" sx={{ mt: 3 }} action={<Button color="inherit" size="small" onClick={refresh}>Try again</Button>}>
						Could not load what needs review.
					</Alert>
				)}
				<NeedsReview summary={summary} failed={failed} />
				<Box sx={{ display: { xs: "block", md: "none" }, mx: { xs: -2, sm: -3 }, mt: 1 }}>
					<AdminMenu phone summary={summary} />
				</Box>
			</>
		);
	}

	if (!section || (recordId && id !== "users")) return <NotFound />;
	if (recordId) {
		return (
			<>
				<MemberView key={recordId} memberId={recordId} />
			</>
		);
	}
	return (
		<>
			{id === "tournaments" ? (
				<TournamentApprovals />
			) : (
				<>
					<PageHeader title={section.label} subtitle={section.subtitle} />
					{sectionBody(id, refresh)}
				</>
			)}
		</>
	);
}
