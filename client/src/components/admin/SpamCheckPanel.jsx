// client/src/components/admin/SpamCheckPanel.jsx
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	Alert,
	Box,
	Button,
	Card,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Paper,
	Stack,
	Typography,
} from "@mui/material";
import PolicyOutlinedIcon from "@mui/icons-material/PolicyOutlined";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import apiFetch from "../../utils/api";

const ACTION_BTN_SX = {
	minHeight: 44,
	minWidth: 44,
	"&:focus-visible": {
		outline: "2px solid",
		outlineColor: "primary.main",
		outlineOffset: 2,
	},
};

function formatDate(value) {
	if (!value) return "";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleDateString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

async function fetchHiddenPostsData() {
	const res = await apiFetch("/api/admin/hidden-posts");
	if (!res.ok) {
		const errBody = await res.json().catch(() => ({}));
		throw new Error(errBody.message || "Failed to load hidden posts.");
	}
	const data = await res.json();
	const items = Array.isArray(data?.items) ? data.items : [];
	const total = typeof data?.total === "number" ? data.total : items.length;
	return { items, total };
}

export default function SpamCheckPanel() {
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [report, setReport] = useState(null);
	const [hiddenPostIds, setHiddenPostIds] = useState(() => new Set());
	const [confirmPost, setConfirmPost] = useState(null);
	const [busyPostId, setBusyPostId] = useState(null);
	const [busyAccountId, setBusyAccountId] = useState(null);

	const [hiddenPosts, setHiddenPosts] = useState([]);
	const [hiddenTotal, setHiddenTotal] = useState(0);
	const [hiddenLoading, setHiddenLoading] = useState(true);
	const [hiddenError, setHiddenError] = useState("");
	const [hiddenNotice, setHiddenNotice] = useState("");

	useEffect(() => {
		let cancelled = false;
		fetchHiddenPostsData()
			.then(({ items, total }) => {
				if (cancelled) return;
				setHiddenPosts(items);
				setHiddenTotal(total);
				setHiddenError("");
			})
			.catch((err) => {
				if (cancelled) return;
				setHiddenError(err?.message || "Failed to load hidden posts.");
			})
			.finally(() => {
				if (!cancelled) setHiddenLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const refreshHiddenPosts = async () => {
		setHiddenLoading(true);
		setHiddenError("");
		try {
			const { items, total } = await fetchHiddenPostsData();
			setHiddenPosts(items);
			setHiddenTotal(total);
		} catch (err) {
			setHiddenError(err?.message || "Failed to load hidden posts.");
		} finally {
			setHiddenLoading(false);
		}
	};

	const handleRunCheck = async () => {
		setLoading(true);
		setError("");
		try {
			const res = await apiFetch("/api/admin/spam-report");
			if (!res.ok) {
				const errBody = await res.json().catch(() => ({}));
				throw new Error(errBody.message || "Failed to run spam check.");
			}
			const data = await res.json();
			setReport({
				items: Array.isArray(data.items) ? data.items : [],
				accounts: Array.isArray(data.accounts) ? data.accounts : [],
				skippedDeleted: Number(data.skippedDeleted) || 0,
				scannedAt: data.scannedAt || "",
			});
			setHiddenPostIds(new Set());
		} catch (err) {
			setError(err?.message || "Failed to run spam check.");
		} finally {
			setLoading(false);
		}
	};

	const handleConfirmHidePost = async () => {
		if (!confirmPost) return;
		const postId = confirmPost.id;
		setConfirmPost(null);
		setBusyPostId(postId);
		setError("");
		try {
			const res = await apiFetch(`/api/admin/posts/${postId}`, { method: "DELETE" });
			if (!res.ok) {
				const errBody = await res.json().catch(() => ({}));
				throw new Error(errBody.message || "Failed to hide post.");
			}
			setHiddenPostIds((prev) => {
				const next = new Set(prev);
				next.add(postId);
				return next;
			});
			await refreshHiddenPosts();
		} catch (err) {
			setError(err?.message || "Failed to hide post.");
		} finally {
			setBusyPostId(null);
		}
	};

	const handleRestorePost = async (postId, { fromHiddenList = false } = {}) => {
		setBusyPostId(postId);
		if (fromHiddenList) {
			setHiddenError("");
			setHiddenNotice("");
		} else {
			setError("");
		}
		try {
			const res = await apiFetch(`/api/admin/posts/${postId}/restore`, { method: "PUT" });
			if (!res.ok) {
				const errBody = await res.json().catch(() => ({}));
				throw new Error(errBody.message || "Failed to restore post.");
			}
			const data = await res.json().catch(() => ({}));
			setHiddenPostIds((prev) => {
				const next = new Set(prev);
				next.delete(postId);
				return next;
			});
			const wasInHiddenList = hiddenPosts.some((p) => p.id === postId);
			setHiddenPosts((prev) => prev.filter((p) => p.id !== postId));
			if (wasInHiddenList) {
				setHiddenTotal((prev) => Math.max(0, prev - 1));
			}
			setHiddenNotice(data?.message || "Post restored.");
		} catch (err) {
			const msg = err?.message || "Failed to restore post.";
			if (fromHiddenList) {
				setHiddenError(msg);
			} else {
				setError(msg);
			}
		} finally {
			setBusyPostId(null);
		}
	};

	const handleToggleAccount = async (account, nextHidden) => {
		setBusyAccountId(account.id);
		setError("");
		try {
			const res = await apiFetch(`/api/admin/users/${account.id}/hide`, {
				method: "PUT",
				body: JSON.stringify({ hidden: nextHidden }),
			});
			if (!res.ok) {
				const errBody = await res.json().catch(() => ({}));
				throw new Error(errBody.message || "Failed to update account visibility.");
			}
			const data = await res.json();
			const updatedHidden = typeof data.hidden === "boolean" ? data.hidden : nextHidden;
			setReport((prev) =>
				prev
					? {
							...prev,
							accounts: prev.accounts.map((a) =>
								a.id === account.id ? { ...a, hidden: updatedHidden } : a
							),
						}
					: prev
			);
		} catch (err) {
			setError(err?.message || "Failed to update account visibility.");
		} finally {
			setBusyAccountId(null);
		}
	};

	const summaryText = report
		? `${report.items.length} flagged items, ${report.accounts.length} accounts, ${report.skippedDeleted} already hidden posts skipped`
		: "";

	const isEmpty = report && report.items.length === 0 && report.accounts.length === 0;

	return (
		<Stack spacing={3}>
			<Card sx={{ overflow: "hidden" }}>
				<Box
					sx={{
						p: 2,
						borderBottom: report || error ? 1 : 0,
						borderColor: "divider",
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 2,
					}}
				>
					<Box sx={{ minWidth: 0, flex: "1 1 240px" }}>
						<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
							<PolicyOutlinedIcon fontSize="small" color="action" />
							<Typography variant="h6" color="text.primary">
								Spam check
							</Typography>
						</Box>
						<Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
							Scan posts, comments, replies, and suspicious accounts. Nothing changes until you hide an item.
						</Typography>
					</Box>

					<Button
						variant="contained"
						color="primary"
						onClick={handleRunCheck}
						disabled={loading}
						startIcon={loading ? <CircularProgress size={18} color="inherit" /> : null}
						sx={ACTION_BTN_SX}
					>
						Run spam check
					</Button>
				</Box>

				{(error || report) && (
					<Box sx={{ p: 2 }}>
						<Stack spacing={2}>
							{error && (
								<Alert severity="error" role="alert">
									{error}
								</Alert>
							)}

							{report && (
								<Typography variant="body2" color="text.secondary">
									{summaryText}
								</Typography>
							)}

							{isEmpty && (
								<Paper variant="outlined" sx={{ p: 3, textAlign: "center" }}>
									<Typography variant="body1" color="text.primary">
										No spam found.
									</Typography>
								</Paper>
							)}
						</Stack>
					</Box>
				)}
			</Card>

			{report && report.items.length > 0 && (
				<Card sx={{ overflow: "hidden" }}>
					<Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
						<Typography variant="h6" color="text.primary">
							Flagged items
						</Typography>
					</Box>
					<Box sx={{ p: 2 }}>
						<Stack spacing={1.5}>
							{report.items.map((item) => {
								const isHidden = hiddenPostIds.has(item.id);
								const formattedDate = formatDate(item.createdAt);
								return (
									<Paper
										key={`${item.kind}-${item.id}`}
										variant="outlined"
										sx={{
											p: 2,
											display: "flex",
											flexWrap: "wrap",
											alignItems: "flex-start",
											justifyContent: "space-between",
											gap: 2,
										}}
									>
										<Box sx={{ minWidth: 0, flex: "1 1 280px" }}>
											<Box
												sx={{
													display: "flex",
													flexWrap: "wrap",
													alignItems: "center",
													gap: 1,
													mb: 0.75,
												}}
											>
												<Typography variant="subtitle2" color="text.primary">
													{item.authorName || "Unknown"}
												</Typography>
												<Chip label={item.kind} size="small" variant="outlined" />
												{formattedDate && (
													<Typography variant="caption" color="text.secondary">
														{formattedDate}
													</Typography>
												)}
											</Box>

											<Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mb: 1 }}>
												{(item.reasons || []).map((reason) => (
													<Chip
														key={reason}
														label={reason}
														size="small"
														variant="outlined"
													/>
												))}
											</Box>

											<Typography variant="body2" color="text.secondary" sx={{ wordBreak: "break-word" }}>
												{item.excerpt}
											</Typography>
										</Box>

										<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
											{item.kind === "post" ? (
												isHidden ? (
													<Button
														variant="contained"
														color="primary"
														disabled={busyPostId === item.id}
														onClick={() => handleRestorePost(item.id)}
														sx={ACTION_BTN_SX}
													>
														Restore
													</Button>
												) : (
													<Button
														variant="outlined"
														color="primary"
														disabled={busyPostId === item.id}
														onClick={() => setConfirmPost(item)}
														sx={ACTION_BTN_SX}
													>
														Hide post
													</Button>
												)
											) : (
												<Button
													component={RouterLink}
													to={`/post/${item.postId}`}
													variant="outlined"
													color="primary"
													sx={ACTION_BTN_SX}
												>
													View post
												</Button>
											)}
										</Box>
									</Paper>
								);
							})}
						</Stack>
					</Box>
				</Card>
			)}

			{report && report.accounts.length > 0 && (
				<Card sx={{ overflow: "hidden" }}>
					<Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
						<Typography variant="h6" color="text.primary">
							Candidate accounts
						</Typography>
					</Box>
					<Box sx={{ p: 2 }}>
						<Stack spacing={1.5}>
							{report.accounts.map((account) => {
								const formattedDate = formatDate(account.createdAt);
								return (
									<Paper
										key={account.id}
										variant="outlined"
										sx={{
											p: 2,
											display: "flex",
											flexWrap: "wrap",
											alignItems: "center",
											justifyContent: "space-between",
											gap: 2,
										}}
									>
										<Box sx={{ minWidth: 0, flex: "1 1 240px" }}>
											<Box
												sx={{
													display: "flex",
													flexWrap: "wrap",
													alignItems: "center",
													gap: 1,
													mb: 0.75,
												}}
											>
												<Typography variant="subtitle2" color="text.primary">
													{account.name || "Unknown"}
												</Typography>
												{formattedDate && (
													<Typography variant="caption" color="text.secondary">
														{formattedDate}
													</Typography>
												)}
											</Box>
											<Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
												{(account.reasons || []).map((reason) => (
													<Chip
														key={reason}
														label={reason}
														size="small"
														variant="outlined"
													/>
												))}
											</Box>
										</Box>

										<Box sx={{ flexShrink: 0 }}>
											{account.hidden ? (
												<Button
													variant="contained"
													color="primary"
													disabled={busyAccountId === account.id}
													onClick={() => handleToggleAccount(account, false)}
													sx={ACTION_BTN_SX}
												>
													Show again
												</Button>
											) : (
												<Button
													variant="outlined"
													color="primary"
													disabled={busyAccountId === account.id}
													onClick={() => handleToggleAccount(account, true)}
													sx={ACTION_BTN_SX}
												>
													Hide from Players
												</Button>
											)}
										</Box>
									</Paper>
								);
							})}
						</Stack>
					</Box>
				</Card>
			)}

			<Card component="section" aria-labelledby="hidden-posts-heading" sx={{ overflow: "hidden" }}>
				<Box
					sx={{
						p: 2,
						borderBottom: 1,
						borderColor: "divider",
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 1,
					}}
				>
					<Box sx={{ minWidth: 0, flex: "1 1 200px" }}>
						<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
							<VisibilityOffOutlinedIcon fontSize="small" color="action" />
							<Typography id="hidden-posts-heading" variant="h6" color="text.primary">
								Hidden posts
							</Typography>
						</Box>
						<Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
							Soft-deleted posts that can be restored to the community feed.
							{hiddenTotal > 0 ? ` (${hiddenTotal} hidden)` : ""}
						</Typography>
					</Box>
				</Box>

				<Box sx={{ p: 2 }}>
					<Stack spacing={1.5}>
						{hiddenError && (
							<Alert severity="error" role="alert">
								{hiddenError}
							</Alert>
						)}

						{hiddenNotice && (
							<Alert severity="success" role="status" onClose={() => setHiddenNotice("")}>
								{hiddenNotice}
							</Alert>
						)}

						{hiddenLoading && hiddenPosts.length === 0 ? (
							<Box
								aria-busy="true"
								sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 2, justifyContent: "center" }}
							>
								<CircularProgress size={20} />
								<Typography variant="body2" color="text.secondary">
									Loading hidden posts...
								</Typography>
							</Box>
						) : hiddenPosts.length === 0 && !hiddenError ? (
							<Paper variant="outlined" sx={{ p: 3, textAlign: "center" }}>
								<Typography variant="body1" color="text.primary">
									No hidden posts.
								</Typography>
							</Paper>
						) : (
							<Stack spacing={1}>
								{hiddenPosts.map((post) => {
									const formattedDate = formatDate(post.createdAt);
									const primaryText = post.title?.trim() || post.excerpt?.trim() || "(Untitled post)";
									const secondaryExcerpt =
										post.title?.trim() && post.excerpt?.trim() && post.excerpt.trim() !== post.title.trim()
											? post.excerpt.trim()
											: "";
									return (
										<Paper
											key={post.id}
											variant="outlined"
											sx={{
												p: 1.5,
												display: "flex",
												flexWrap: "wrap",
												alignItems: "center",
												justifyContent: "space-between",
												gap: 1.5,
												minWidth: 0,
											}}
										>
											<Box sx={{ minWidth: 0, flex: "1 1 200px", maxWidth: "100%" }}>
												<Typography
													variant="subtitle2"
													color="text.primary"
													sx={{ overflowWrap: "anywhere", wordBreak: "break-word" }}
												>
													{primaryText}
												</Typography>
												{secondaryExcerpt && (
													<Typography
														variant="body2"
														color="text.secondary"
														sx={{
															mt: 0.25,
															overflowWrap: "anywhere",
															wordBreak: "break-word",
															display: "-webkit-box",
															WebkitLineClamp: 2,
															WebkitBoxOrient: "vertical",
															overflow: "hidden",
														}}
													>
														{secondaryExcerpt}
													</Typography>
												)}
												<Box
													sx={{
														display: "flex",
														flexWrap: "wrap",
														alignItems: "center",
														gap: 1,
														mt: 0.5,
													}}
												>
													<Typography
														variant="caption"
														color="text.secondary"
														sx={{ overflowWrap: "anywhere", wordBreak: "break-word" }}
													>
														{post.authorName || "Unknown"}
													</Typography>
													{formattedDate && (
														<Typography variant="caption" color="text.secondary">
															{formattedDate}
														</Typography>
													)}
												</Box>
											</Box>

											<Box sx={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
												<Button
													variant="outlined"
													color="primary"
													disabled={busyPostId === post.id}
													onClick={() => handleRestorePost(post.id, { fromHiddenList: true })}
													sx={ACTION_BTN_SX}
												>
													Restore
												</Button>
											</Box>
										</Paper>
									);
								})}
							</Stack>
						)}
					</Stack>
				</Box>
			</Card>

			<Dialog
				open={Boolean(confirmPost)}
				onClose={() => setConfirmPost(null)}
				disableRestoreFocus
				aria-labelledby="spam-hide-post-title"
				aria-describedby="spam-hide-post-desc"
			>
				<DialogTitle id="spam-hide-post-title">Hide post</DialogTitle>
				<DialogContent>
					<Typography id="spam-hide-post-desc" variant="body2" color="text.secondary">
						Hide this post? You can restore it later.
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirmPost(null)} color="inherit" sx={ACTION_BTN_SX}>
						Cancel
					</Button>
					<Button
						onClick={handleConfirmHidePost}
						variant="contained"
						color="primary"
						sx={ACTION_BTN_SX}
					>
						Hide post
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
