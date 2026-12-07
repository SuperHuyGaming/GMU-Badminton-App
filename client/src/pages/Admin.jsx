// client/src/pages/Admin.jsx
import { useState, useEffect } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	Typography,
	Box,
	Card,
	Paper,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Button,
	Chip,
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions as MuiDialogActions,
	Tabs,
	Tab,
	Alert,
} from "@mui/material";
import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import ReportOutlinedIcon from "@mui/icons-material/ReportOutlined";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import ArticleOutlinedIcon from "@mui/icons-material/ArticleOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";

import PageHeader from "../components/layout/PageHeader";
import EmptyState from "../components/EmptyState";
import apiFetch from "../utils/api";
import FeedbackManager from "../components/admin/FeedbackManager";
import SpamCheckPanel from "../components/admin/SpamCheckPanel";
import VisitorStats from "../components/admin/VisitorStats";

const TAB_SX = {
	minHeight: { xs: 48, md: 44 },
	"&:focus-visible": {
		outline: "2px solid",
		outlineColor: "primary.main",
		outlineOffset: -2,
	},
};

function SectionCard({ icon, title, description, action, children, flush = false }) {
	return (
		<Card sx={{ overflow: "hidden" }}>
			<Box
				sx={{
					p: 2,
					borderBottom: children ? 1 : 0,
					borderColor: "divider",
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 1.5,
				}}
			>
				<Box sx={{ minWidth: 0, flex: "1 1 240px" }}>
					<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
						{icon}
						<Typography variant="h6" color="text.primary">
							{title}
						</Typography>
					</Box>
					{description && (
						<Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
							{description}
						</Typography>
					)}
				</Box>
				{action && (
					<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
						{action}
					</Box>
				)}
			</Box>
			{children && <Box sx={flush ? undefined : { p: 2 }}>{children}</Box>}
		</Card>
	);
}

export default function Admin() {
	const [activeTab, setActiveTab] = useState(0);
	const [users, setUsers] = useState([]);
	const [posts, setPosts] = useState([]);
	const [flaggedPosts, setFlaggedPosts] = useState([]);
	const [flaggedMessages, setFlaggedMessages] = useState([]);
	const [allMessages, setAllMessages] = useState([]);

	const [deleteConfirm, setDeleteConfirm] = useState({
		open: false,
		type: "",
		id: null,
	});
	const [deleteError, setDeleteError] = useState("");
	const [deleting, setDeleting] = useState(false);
	const closeDelete = () => {
		if (deleting) return;
		setDeleteConfirm({ open: false, type: "", id: null });
		setDeleteError("");
	};

	const fetchAdminData = async () => {
		try {
			const [userRes, postRes, flaggedRes, flaggedMsgsRes, allMsgsRes] = await Promise.all([
				apiFetch(`/api/admin/users`),
				apiFetch(`/api/admin/posts`),
				apiFetch(`/api/admin/flagged`),
				apiFetch(`/api/admin/flagged-messages`),
				apiFetch(`/api/admin/all-messages`),
			]);
			setUsers(await userRes.json());
			setPosts(await postRes.json());
			setFlaggedPosts(await flaggedRes.json());
			setFlaggedMessages(await flaggedMsgsRes.json());
			setAllMessages(await allMsgsRes.json());
		} catch (err) {
			console.error("Failed to fetch admin data", err);
		}
	};

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		fetchAdminData();
	}, []);

	const handleApprovePost = async (id) => {
		try {
			const res = await apiFetch(`/api/admin/flagged/${id}/approve`, { method: "PUT" });
			const { post } = await res.json();
			setFlaggedPosts((prev) => prev.filter((p) => p._id !== id));
			setPosts((prev) => [post, ...prev]);
		} catch (err) {
			console.error(err);
		}
	};

	const handleApproveMessage = async (id) => {
		try {
			await apiFetch(`/api/admin/messages/${id}/dismiss`, { method: "PUT" });
			setFlaggedMessages((prev) => prev.filter((m) => m._id !== id));
		} catch (err) {
			console.error(err);
		}
	};

	const executeDelete = async () => {
		const { type, id } = deleteConfirm;
		if (!id || deleting) return;

		if (type === "user") {
			// A user delete removes their posts and messages too, so it reports failures in the
			// dialog and reloads every list afterwards.
			setDeleting(true);
			setDeleteError("");
			try {
				const res = await apiFetch(`/api/admin/users/${id}`, { method: "DELETE" });
				if (!res.ok) {
					const data = await res.json().catch(() => ({}));
					setDeleteError(data.message || "Could not delete this user.");
					return;
				}
			} catch (err) {
				console.error(err);
				setDeleteError("Could not reach the server. Please try again.");
				return;
			} finally {
				setDeleting(false);
			}
			setDeleteConfirm({ open: false, type: "", id: null });
			fetchAdminData();
			return;
		}

		try {
			if (type === "post") {
				await apiFetch(`/api/admin/posts/${id}`, { method: "DELETE" });
				setPosts((prev) => prev.filter((p) => p._id !== id));
			} else if (type === "spam") {
				await apiFetch(`/api/admin/posts/${id}`, { method: "DELETE" });
				setFlaggedPosts((prev) => prev.filter((p) => p._id !== id));
			} else if (type === "message") {
				await apiFetch(`/api/admin/messages/${id}`, { method: "DELETE" });
				setFlaggedMessages((prev) => prev.filter((m) => m._id !== id));
				setAllMessages((prev) => prev.filter((m) => m._id !== id));
			} else if (type === "feedback") {
				await apiFetch(`/api/feedback/admin/${id}`, { method: "DELETE" });
			}
		} catch (err) {
			console.error(err);
		}

		closeDelete();
	};

	const promptDelete = (type, id) => {
		setDeleteError("");
		setDeleteConfirm({ open: true, type, id });
	};

	return (
		<Box>
			<PageHeader
				title="Admin"
				subtitle="Moderation, feedback and tournament review."
			/>

			<Tabs
				value={activeTab}
				onChange={(_, val) => setActiveTab(val)}
				aria-label="Admin sections"
				variant="scrollable"
				scrollButtons="auto"
				sx={{ mb: 3, mx: { xs: -2, sm: 0 }, px: { xs: 2, sm: 0 }, borderBottom: 1, borderColor: "divider" }}
			>
				<Tab label="Overview" id="admin-tab-0" aria-controls="admin-tabpanel-0" sx={TAB_SX} />
				<Tab label="Spam check" id="admin-tab-1" aria-controls="admin-tabpanel-1" sx={TAB_SX} />
			</Tabs>

			{activeTab === 1 && (
				<Box role="tabpanel" id="admin-tabpanel-1" aria-labelledby="admin-tab-1">
					<SpamCheckPanel />
				</Box>
			)}

			{activeTab === 0 && (
				<Box role="tabpanel" id="admin-tabpanel-0" aria-labelledby="admin-tab-0">
					<Stack spacing={3}>
				{/* Visitor Stats */}
				<VisitorStats />

				{/* Tournament Approvals */}
				<SectionCard
					icon={<EmojiEventsOutlinedIcon fontSize="small" color="action" />}
					title="Tournament Approvals"
					description="Review, verify, and approve scraped tournament proposals before publishing."
					action={
						<Button
							variant="outlined"
							component={RouterLink}
							to="/admin/tournaments"
							sx={{ minHeight: { xs: 44, md: 40 }, width: { xs: "100%", sm: "auto" } }}
						>
							Open Tournament Approvals
						</Button>
					}
				/>

				{/* User Feedback & Error Reports */}
				<FeedbackManager promptDelete={promptDelete} />

				{/* Moderation Queue (Spam) */}
				<SectionCard
					icon={<ReportOutlinedIcon fontSize="small" color={flaggedPosts.length > 0 ? "error" : "action"} />}
					title="Moderation Queue (Spam)"
					description="Community posts automatically flagged for review."
					action={
						<Chip
							size="small"
							label={`${flaggedPosts.length} flagged`}
							color={flaggedPosts.length > 0 ? "error" : "default"}
							variant="outlined"
						/>
					}
				>
					{flaggedPosts.length === 0 ? (
						<EmptyState
							compact
							bordered={false}
							type="no-posts"
							title="No spam detected"
							description="The forum moderation queue is clear."
						/>
					) : (
						<Stack spacing={2}>
							{flaggedPosts.map((post) => (
								<Paper
									key={post._id}
									variant="outlined"
									sx={{
										p: 2,
										borderLeftWidth: 3,
										borderLeftColor: "error.main",
									}}
								>
									<Box
										sx={{
											display: "flex",
											justifyContent: "space-between",
											alignItems: "center",
											flexWrap: "wrap",
											gap: 1,
											mb: 1,
										}}
									>
										<Typography variant="subtitle2" color="text.primary">
											{post.authorName}
										</Typography>
										<Typography variant="caption" color="text.secondary">
											Flagged on {new Date(post.timestamp).toLocaleString()}
										</Typography>
									</Box>
									<Box sx={{ mb: 1.5 }}>
										<Chip
											label={`Toxicity Score: ${post.toxicityScore || 0}`}
											color={post.toxicityScore < -4 ? "error" : "warning"}
											size="small"
											variant="outlined"
										/>
									</Box>
									<Typography variant="subtitle1" sx={{ mb: 1 }}>
										{post.title}
									</Typography>
									<Typography
										variant="body2"
										sx={{
											mb: 2,
											whiteSpace: "pre-wrap",
											p: 1.5,
											bgcolor: "background.default",
											borderRadius: 1,
											border: 1,
											borderColor: "divider",
										}}
									>
										{post.content}
									</Typography>
									<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
										<Button
											variant="contained"
											color="primary"
											onClick={() => handleApprovePost(post._id)}
											sx={{ minHeight: { xs: 44, md: 40 } }}
										>
											Approve (Not Spam)
										</Button>
										<Button
											variant="outlined"
											color="error"
											onClick={() => promptDelete("spam", post._id)}
											sx={{ minHeight: { xs: 44, md: 40 } }}
										>
											Delete Spam
										</Button>
									</Box>
								</Paper>
							))}
						</Stack>
					)}
				</SectionCard>

				{/* Reported Private Messages */}
				<SectionCard
					icon={<FlagOutlinedIcon fontSize="small" color={flaggedMessages.length > 0 ? "error" : "action"} />}
					title="Reported Private Messages"
					description="Private messages flagged for policy review."
					action={
						<Chip
							size="small"
							label={`${flaggedMessages.length} reported`}
							color={flaggedMessages.length > 0 ? "error" : "default"}
							variant="outlined"
						/>
					}
				>
					{flaggedMessages.length === 0 ? (
						<EmptyState
							compact
							bordered={false}
							type="no-messages"
							title="No reported messages"
							description="All private chats are clear."
						/>
					) : (
						<Stack spacing={2}>
							{flaggedMessages.map((msg) => (
								<Paper
									key={msg._id}
									variant="outlined"
									sx={{
										p: 2,
										borderLeftWidth: 3,
										borderLeftColor: "error.main",
									}}
								>
									<Box
										sx={{
											display: "flex",
											justifyContent: "space-between",
											alignItems: "center",
											flexWrap: "wrap",
											gap: 1,
											mb: 1,
										}}
									>
										<Typography variant="subtitle2" color="text.primary">
											{msg.sender?.name ?? "Deleted user"} → {msg.receiver?.name ?? "Deleted user"}
										</Typography>
										<Typography variant="caption" color="error.main" sx={{ fontWeight: 600 }}>
											{msg.flagReason}
										</Typography>
									</Box>
									<Box sx={{ mb: 1.5 }}>
										<Chip
											label={`Toxicity Score: ${msg.toxicityScore || 0}`}
											color={msg.toxicityScore < -4 ? "error" : "warning"}
											size="small"
											variant="outlined"
										/>
									</Box>
									<Typography
										variant="body2"
										sx={{
											mb: 2,
											whiteSpace: "pre-wrap",
											p: 1.5,
											bgcolor: "background.default",
											borderRadius: 1,
											border: 1,
											borderColor: "divider",
										}}
									>
										{msg.content}
									</Typography>
									<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
										<Button
											variant="contained"
											color="primary"
											onClick={() => handleApproveMessage(msg._id)}
											sx={{ minHeight: { xs: 44, md: 40 } }}
										>
											Dismiss Flag
										</Button>
										<Button
											variant="outlined"
											color="error"
											onClick={() => promptDelete("message", msg._id)}
											sx={{ minHeight: { xs: 44, md: 40 } }}
										>
											Censor Message
										</Button>
									</Box>
								</Paper>
							))}
						</Stack>
					)}
				</SectionCard>

				{/* Global Chat Logs */}
				<SectionCard
					icon={<ForumOutlinedIcon fontSize="small" color="action" />}
					title="Global Chat Logs"
					description="Recent private messages across the platform."
					action={<Chip size="small" label={allMessages.length} variant="outlined" />}
					flush
				>
					{allMessages.length === 0 ? (
						<EmptyState
							compact
							bordered={false}
							type="no-messages"
							title="No chat logs"
							description="Direct message logs will appear here."
						/>
					) : (
						<TableContainer sx={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch", maxHeight: { xs: "none", md: 400 } }}>
							<Table size="small" stickyHeader sx={{ minWidth: 600 }}>
								<TableHead>
									<TableRow>
										<TableCell>Date</TableCell>
										<TableCell>Sender</TableCell>
										<TableCell>Receiver</TableCell>
										<TableCell>Message</TableCell>
										<TableCell align="right">Actions</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{allMessages.map((msg) => (
										<TableRow key={msg._id} hover>
											<TableCell sx={{ whiteSpace: "nowrap" }}>
												{new Date(msg.timestamp).toLocaleString([], {
													month: "short",
													day: "numeric",
													hour: "2-digit",
													minute: "2-digit",
												})}
											</TableCell>
											<TableCell sx={{ whiteSpace: "nowrap" }}>
												{msg.sender?.name ?? "Deleted user"}
											</TableCell>
											<TableCell sx={{ whiteSpace: "nowrap" }}>
												{msg.receiver?.name ?? "Deleted user"}
											</TableCell>
											<TableCell
												sx={{
													maxWidth: 260,
													overflow: "hidden",
													textOverflow: "ellipsis",
													whiteSpace: "nowrap",
												}}
											>
												{msg.isDeletedByAdmin ? (
													<Typography
														variant="body2"
														color="error.main"
														sx={{ fontStyle: "italic" }}
													>
														[Censored]
													</Typography>
												) : (
													msg.content
												)}
											</TableCell>
											<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
												<Button
													variant="outlined"
													color="error"
													size="small"
													onClick={() => promptDelete("message", msg._id)}
													disabled={msg.isDeletedByAdmin}
													sx={{ minHeight: { xs: 44, md: 40 } }}
												>
													Censor
												</Button>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</SectionCard>

				{/* Manage Users */}
				<SectionCard
					icon={<GroupOutlinedIcon fontSize="small" color="action" />}
					title="Manage Users"
					description="Registered club members and admin accounts."
					action={<Chip size="small" label={users.length} variant="outlined" />}
					flush
				>
					{users.length === 0 ? (
						<EmptyState
							compact
							bordered={false}
							type="no-players"
							title="No users found"
							description="Registered accounts will appear here."
						/>
					) : (
						<TableContainer sx={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
							<Table size="small" sx={{ minWidth: 520 }}>
								<TableHead>
									<TableRow>
										<TableCell>Name</TableCell>
										<TableCell>Email</TableCell>
										<TableCell>Role</TableCell>
										<TableCell align="right">Actions</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{users.map((u) => (
										<TableRow key={u._id} hover>
											<TableCell sx={{ whiteSpace: "nowrap" }}>{u.name}</TableCell>
											<TableCell sx={{ whiteSpace: "nowrap" }}>{u.email}</TableCell>
											<TableCell sx={{ whiteSpace: "nowrap" }}>
												<Chip
													label={u.role.toUpperCase()}
													color={u.role === "admin" ? "error" : "default"}
													variant="outlined"
													size="small"
												/>
											</TableCell>
											<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
												<Button
													variant="outlined"
													color="error"
													size="small"
													onClick={() => promptDelete("user", u._id)}
													disabled={u.role === "admin"}
													sx={{ minHeight: { xs: 44, md: 40 } }}
												>
													Delete
												</Button>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</SectionCard>

				{/* Manage Posts */}
				<SectionCard
					icon={<ArticleOutlinedIcon fontSize="small" color="action" />}
					title="Manage Posts"
					description="Published community posts across the forum."
					action={<Chip size="small" label={posts.length} variant="outlined" />}
					flush
				>
					{posts.length === 0 ? (
						<EmptyState
							compact
							bordered={false}
							type="no-posts"
							title="No posts found"
							description="Published posts will appear here."
						/>
					) : (
						<TableContainer sx={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
							<Table size="small" sx={{ minWidth: 560 }}>
								<TableHead>
									<TableRow>
										<TableCell>Title</TableCell>
										<TableCell>Author</TableCell>
										<TableCell>Date Target</TableCell>
										<TableCell align="right">Actions</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{posts.map((p) => (
										<TableRow key={p._id} hover>
											<TableCell
												sx={{
													maxWidth: { xs: 160, sm: 260 },
													whiteSpace: "nowrap",
													overflow: "hidden",
													textOverflow: "ellipsis",
												}}
											>
												{p.title}
											</TableCell>
											<TableCell sx={{ whiteSpace: "nowrap" }}>
												{p.authorName}
											</TableCell>
											<TableCell sx={{ whiteSpace: "nowrap" }}>
												{p.targetDate}
											</TableCell>
											<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
												<Button
													variant="outlined"
													color="error"
													size="small"
													onClick={() => promptDelete("post", p._id)}
													sx={{ minHeight: { xs: 44, md: 40 } }}
												>
													Delete
												</Button>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</SectionCard>
			</Stack>
				</Box>
			)}

			{/* Delete Confirmation Dialog */}
			<Dialog
				open={deleteConfirm.open}
				onClose={closeDelete}
				disableRestoreFocus
				aria-labelledby="admin-delete-title"
				aria-describedby="admin-delete-desc"
			>
				<DialogTitle
					id="admin-delete-title"
					sx={{
						display: "flex",
						alignItems: "center",
						gap: 1,
						color: "error.main",
					}}
				>
					<DeleteOutlineOutlinedIcon fontSize="small" />
					Confirm Deletion
				</DialogTitle>
				<DialogContent>
					<Typography id="admin-delete-desc" variant="body2" color="text.secondary">
						Are you sure you want to permanently delete this{" "}
						{deleteConfirm.type === "user"
							? "user"
							: deleteConfirm.type === "spam"
								? "spam post"
								: deleteConfirm.type === "feedback"
									? "feedback report"
									: deleteConfirm.type === "message"
										? "private message"
										: "post"}
						? This action cannot be undone.
						{deleteConfirm.type === "user" &&
							" Their posts, comments, messages, listings and friend connections are deleted too."}
					</Typography>
					{deleteError && (
						<Alert severity="error" role="alert" sx={{ mt: 2 }}>
							{deleteError}
						</Alert>
					)}
				</DialogContent>
				<MuiDialogActions>
					<Button
						onClick={closeDelete}
						color="inherit"
						disabled={deleting}
						sx={{ minHeight: { xs: 44, md: 40 } }}
					>
						Cancel
					</Button>
					<Button
						onClick={executeDelete}
						variant="contained"
						color="error"
						disabled={deleting}
						sx={{ minHeight: { xs: 44, md: 40 } }}
					>
						{deleting ? "Deleting…" : "Delete"}
					</Button>
				</MuiDialogActions>
			</Dialog>
		</Box>
	);
}
