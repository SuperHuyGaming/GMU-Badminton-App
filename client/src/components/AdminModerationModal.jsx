import { useState, useEffect } from "react";
import {
	Dialog,
	DialogTitle,
	DialogContent,
	Typography,
	IconButton,
	Box,
	Paper,
	Chip,
	Button,
	CircularProgress,
	Avatar,
} from "@mui/material";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import BlockOutlinedIcon from "@mui/icons-material/BlockOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import EmptyState from "./EmptyState";
import apiFetch from "../utils/api";
import { toast } from "react-hot-toast";

export default function AdminModerationModal({ open, onClose, onPostResolved }) {
	const [reports, setReports] = useState([]);
	const [loading, setLoading] = useState(false);
	const [resolvingId, setResolvingId] = useState(null);

	const fetchReports = async () => {
		setLoading(true);
		try {
			const res = await apiFetch("/api/forum/reports");
			if (res && res.ok) {
				const data = await res.json();
				setReports(Array.isArray(data) ? data : []);
			}
		} catch (err) {
			console.error("Failed to load moderation reports:", err);
			toast.error("Failed to load moderation reports");
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		if (open) {
			// eslint-disable-next-line react-hooks/set-state-in-effect
			fetchReports();
		}
	}, [open]);

	const handleResolve = async (postId, action) => {
		setResolvingId(postId);
		try {
			const res = await apiFetch(`/api/forum/reports/${postId}/resolve`, {
				method: "PUT",
				body: JSON.stringify({ action }),
			});
			const data = await res.json();
			if (res && res.ok) {
				toast.success(data.message || `Post resolved (${action})`);
				setReports((prev) => prev.filter((p) => String(p._id) !== String(postId)));
				if (onPostResolved) onPostResolved(postId, action);
			} else {
				toast.error(data.message || "Failed to resolve post");
			}
		} catch (err) {
			console.error("Resolution error:", err);
			toast.error("Network error resolving post");
		} finally {
			setResolvingId(null);
		}
	};

	return (
		<Dialog
			open={open}
			onClose={onClose}
			maxWidth="md"
			fullWidth
			aria-labelledby="moderation-queue-dialog-title"
		>
			<DialogTitle
				id="moderation-queue-dialog-title"
				sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}
			>
				<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
					<ShieldOutlinedIcon color="error" />
					<Box sx={{ minWidth: 0 }}>
						<Typography variant="h6">Community Moderation Queue</Typography>
						<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
							Review flagged content and community violation reports
						</Typography>
					</Box>
				</Box>
				<IconButton onClick={onClose} aria-label="Close moderation modal">
					<CloseOutlinedIcon fontSize="small" />
				</IconButton>
			</DialogTitle>

			<DialogContent dividers sx={{ minHeight: 280 }}>
				{loading ? (
					<Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: 240 }}>
						<CircularProgress color="primary" />
					</Box>
				) : reports.length === 0 ? (
					<EmptyState
						compact
						bordered={false}
						icon={<ShieldOutlinedIcon fontSize="small" />}
						title="No flagged posts"
						description="There are currently no flagged posts or community violation reports requiring review."
					/>
				) : (
					<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
						{reports.map((post) => (
							<Paper
								key={post._id}
								variant="outlined"
								sx={{
									p: 2,
									borderColor: post.status === "quarantined" ? "error.main" : "divider",
									borderLeftWidth: post.status === "quarantined" ? 3 : 1,
									bgcolor: "background.paper",
								}}
							>
								{/* Card Header: Author info & status chip */}
								<Box
									sx={{
										display: "flex",
										justifyContent: "space-between",
										alignItems: "flex-start",
										flexWrap: "wrap",
										gap: 1.5,
										mb: 1.5,
									}}
								>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
										<Avatar
											src={post.authorPic || ""}
											alt={post.authorName || "Author"}
											sx={{ width: 32, height: 32, fontSize: "0.875rem" }}
										>
											{(post.authorName || "U")[0]}
										</Avatar>
										<Box sx={{ minWidth: 0 }}>
											<Typography variant="subtitle2" noWrap>
												{post.authorName || "Unknown Author"}
											</Typography>
											<Typography variant="caption" color="text.secondary">
												Category: {post.category || "General"}
											</Typography>
										</Box>
									</Box>
									<Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
										{post.reports?.length > 0 && (
											<Chip
												label={`${post.reports.length} report${post.reports.length > 1 ? "s" : ""}`}
												color="error"
												size="small"
											/>
										)}
										<Chip
											label={
												post.status === "quarantined"
													? "Quarantined"
													: post.isFlagged
														? "Flagged"
														: "Active"
											}
											color={post.status === "quarantined" ? "error" : "warning"}
											variant="outlined"
											size="small"
										/>
									</Box>
								</Box>

								{/* Post Content preview */}
								<Typography variant="subtitle1" sx={{ mb: 0.5 }}>
									{post.title}
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ mb: 2, whiteSpace: "pre-line" }}>
									{post.content?.length > 250 ? `${post.content.slice(0, 250)}...` : post.content}
								</Typography>

								{/* Reports summary */}
								{post.reports?.length > 0 && (
									<Box sx={{ mb: 2, p: 1.5, borderRadius: 1, bgcolor: "action.hover" }}>
										<Typography
											variant="caption"
											fontWeight={600}
											color="text.primary"
											sx={{ display: "block", mb: 0.5 }}
										>
											Report Reasons:
										</Typography>
										<Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
											{post.reports.map((r, idx) => (
												<Chip
													key={idx}
													label={`${r.reportedBy?.name || "Player"}: "${r.reason || "Spam/Inappropriate"}"`}
													size="small"
													variant="outlined"
												/>
											))}
										</Box>
									</Box>
								)}

								{/* Action buttons */}
								<Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", flexWrap: "wrap" }}>
									<Button
										size="small"
										variant="contained"
										color="primary"
										startIcon={<CheckCircleOutlinedIcon />}
										disabled={resolvingId === post._id}
										onClick={() => handleResolve(post._id, "approve")}
										sx={{ minHeight: 40 }}
									>
										Approve & Clear
									</Button>
									{post.status !== "quarantined" && (
										<Button
											size="small"
											variant="outlined"
											color="warning"
											startIcon={<BlockOutlinedIcon />}
											disabled={resolvingId === post._id}
											onClick={() => handleResolve(post._id, "quarantine")}
											sx={{ minHeight: 40 }}
										>
											Quarantine
										</Button>
									)}
									<Button
										size="small"
										variant="outlined"
										color="error"
										startIcon={<DeleteOutlineOutlinedIcon />}
										disabled={resolvingId === post._id}
										onClick={() => handleResolve(post._id, "delete")}
										sx={{ minHeight: 40 }}
									>
										Delete
									</Button>
								</Box>
							</Paper>
						))}
					</Box>
				)}
			</DialogContent>
		</Dialog>
	);
}
