// client/src/components/admin/FeedbackManager.jsx
import { useState, useEffect, useCallback } from "react";
import {
	Alert,
	Card,
	Paper,
	Typography,
	Box,
	Divider,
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
	DialogActions,
	TextField,
	Select,
	MenuItem,
	FormControl,
	InputLabel,
	Stack,
	IconButton,
	Skeleton,
	Tooltip,
} from "@mui/material";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import toast from "react-hot-toast";
import EmptyState from "../EmptyState";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import MediaLightbox from "../MediaLightbox";

const TYPE_CONFIG = {
	bug: { label: "Bug", color: "error" },
	feature: { label: "Feature", color: "warning" },
	feedback: { label: "Feedback", color: "info" },
};

const SEVERITY_COLORS = {
	low: "success",
	medium: "info",
	high: "warning",
	critical: "error",
};

const STATUS_CONFIG = {
	pending: { label: "Pending", color: "warning", countKey: "pending" },
	in_progress: { label: "In Progress", color: "info", countKey: "inProgress" },
	resolved: { label: "Resolved", color: "success", countKey: "resolved" },
	dismissed: { label: "Dismissed", color: "default", countKey: "dismissed" },
};

// Each admin page shows its own kinds of report.
const KINDS = {
	feedback: ["feature", "feedback"],
	errors: ["bug"],
};

export default function FeedbackManager({ kind = "feedback", reloadKey = 0, promptDelete, onChanged }) {
	const types = KINDS[kind];
	const [loadError, setLoadError] = useState(false);
	const [feedbackList, setFeedbackList] = useState([]);
	const [counts, setCounts] = useState({
		total: 0,
		pending: 0,
		inProgress: 0,
		resolved: 0,
		dismissed: 0,
	});
	const [loading, setLoading] = useState(true);
	const [statusFilter, setStatusFilter] = useState("all");
	const [typeFilter, setTypeFilter] = useState("all");

	// Detail Modal
	const [selectedReport, setSelectedReport] = useState(null);
	const [adminNotes, setAdminNotes] = useState("");
	const [savingNotes, setSavingNotes] = useState(false);

	// Lightbox viewer for attached pictures
	const [lightboxOpen, setLightboxOpen] = useState(false);
	const [lightboxIndex, setLightboxIndex] = useState(0);

	const hasActiveFilters = typeFilter !== "all" || statusFilter !== "all";

	const resetFilters = () => {
		setTypeFilter("all");
		setStatusFilter("all");
	};

	const fetchFeedback = useCallback(async () => {
		setLoading(true);
		try {
			const scope = types.join(",");
			const url = `/api/feedback/admin?status=${statusFilter}&type=${typeFilter === "all" ? scope : typeFilter}&scope=${scope}`;
			const res = await apiFetch(url);
			if (!res.ok) throw new Error(`status ${res.status}`);
			const data = await res.json();
			setFeedbackList(data.feedback || []);
			if (data.counts) {
				setCounts(data.counts);
			}
			setLoadError(false);
		} catch (err) {
			console.error("Failed to load feedback reports", err);
			setLoadError(true);
		} finally {
			setLoading(false);
		}
	}, [statusFilter, typeFilter, types]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		fetchFeedback();
	}, [fetchFeedback, reloadKey]);

	// Real-time socket updates
	useEffect(() => {
		const handleCreated = (item) => {
			if (!types.includes(item.type)) return;
			fetchFeedback();
			onChanged?.();
			toast("New user feedback or bug report submitted.");
		};

		const handleUpdated = (item) => {
			setFeedbackList((prev) => prev.map((f) => (f._id === item._id ? item : f)));
			if (selectedReport && selectedReport._id === item._id) {
				setSelectedReport(item);
			}
		};

		const handleDeleted = (deletedId) => {
			fetchFeedback();
			onChanged?.();
			setFeedbackList((prev) => prev.filter((f) => f._id !== deletedId));
			if (selectedReport && selectedReport._id === deletedId) {
				setSelectedReport(null);
			}
		};

		socket.on("feedbackCreated", handleCreated);
		socket.on("feedbackUpdated", handleUpdated);
		socket.on("feedbackDeleted", handleDeleted);

		return () => {
			socket.off("feedbackCreated", handleCreated);
			socket.off("feedbackUpdated", handleUpdated);
			socket.off("feedbackDeleted", handleDeleted);
		};
	}, [selectedReport, types, fetchFeedback, onChanged]);

	const handleStatusChange = async (id, newStatus) => {
		try {
			const res = await apiFetch(`/api/feedback/admin/${id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: newStatus }),
			});
			if (!res.ok) throw new Error("Failed to update status");

			setFeedbackList((prev) =>
				prev.map((f) => (f._id === id ? { ...f, status: newStatus } : f))
			);
			if (selectedReport && selectedReport._id === id) {
				setSelectedReport({ ...selectedReport, status: newStatus });
			}
			toast.success(`Status updated to ${STATUS_CONFIG[newStatus]?.label || newStatus}`);
			fetchFeedback();
			onChanged?.();
		} catch (err) {
			toast.error(err.message || "Could not update status.");
		}
	};

	const handleSaveNotes = async () => {
		if (!selectedReport) return;
		setSavingNotes(true);
		try {
			const res = await apiFetch(`/api/feedback/admin/${selectedReport._id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ adminNotes }),
			});
			if (!res.ok) throw new Error("Failed to save admin notes");

			const data = await res.json();
			setSelectedReport(data.feedback);
			setFeedbackList((prev) =>
				prev.map((f) => (f._id === selectedReport._id ? data.feedback : f))
			);
			toast.success("Admin notes saved.");
		} catch (err) {
			toast.error(err.message || "Failed to save notes.");
		} finally {
			setSavingNotes(false);
		}
	};

	const openDetails = (report) => {
		setSelectedReport(report);
		setAdminNotes(report.adminNotes || "");
	};

	return (
		<Card sx={{ overflow: "hidden" }}>
			{/* Section Header */}
			<Box
				sx={{
					p: 2,
					borderBottom: 1,
					borderColor: "divider",
					display: "flex",
					flexWrap: "wrap",
					justifyContent: "space-between",
					alignItems: "center",
					gap: 1.5,
				}}
			>
				<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
					<Chip size="small" label={`${counts.total} total`} variant="outlined" />
					<Tooltip title="Refresh submissions">
						<span>
							<IconButton
								onClick={fetchFeedback}
								disabled={loading}
								aria-label="Refresh submissions"
							>
								<RefreshOutlinedIcon fontSize="small" />
							</IconButton>
						</span>
					</Tooltip>
				</Box>
			</Box>

			{/* Filter Chips & Status Counters in One Wrapping Row */}
			<Box
				sx={{
					px: 2,
					py: 1.5,
					borderBottom: 1,
					borderColor: "divider",
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					gap: 1,
				}}
			>
				{types.length > 1 && ["all", ...types].map((t) => (
					<Chip
						key={t}
						label={t === "all" ? "All Types" : TYPE_CONFIG[t]?.label || t}
						size="small"
						clickable
						onClick={() => setTypeFilter(t)}
						color={typeFilter === t ? "primary" : "default"}
						variant={typeFilter === t ? "filled" : "outlined"}
					/>
				))}

				{types.length > 1 && (
					<Divider
						orientation="vertical"
						flexItem
						sx={{ mx: 0.5, display: { xs: "none", sm: "block" } }}
					/>
				)}

				<Chip
					label="All Status"
					size="small"
					clickable
					onClick={() => setStatusFilter("all")}
					color={statusFilter === "all" ? "primary" : "default"}
					variant={statusFilter === "all" ? "filled" : "outlined"}
				/>
				{["pending", "in_progress", "resolved", "dismissed"].map((s) => {
					const cfg = STATUS_CONFIG[s];
					const count = counts[cfg.countKey] ?? 0;
					const isSelected = statusFilter === s;
					return (
						<Chip
							key={s}
							label={`${cfg.label} (${count})`}
							size="small"
							clickable
							onClick={() => setStatusFilter(isSelected ? "all" : s)}
							color={isSelected ? "primary" : count > 0 ? cfg.color : "default"}
							variant={isSelected ? "filled" : "outlined"}
						/>
					);
				})}

				{hasActiveFilters && (
					<Button
						size="small"
						variant="text"
						onClick={resetFilters}
						sx={{ ml: { sm: "auto" }, minHeight: 40, whiteSpace: "nowrap" }}
					>
						Reset Filters
					</Button>
				)}
			</Box>

			{/* Submissions Table */}
			{loading && feedbackList.length === 0 ? (
				<TableContainer sx={{ width: "100%", overflowX: "auto" }}>
					<Table size="small" sx={{ minWidth: 680 }}>
						<TableHead>
							<TableRow>
								<TableCell>Type</TableCell>
								<TableCell>Title</TableCell>
								<TableCell>Reporter</TableCell>
								<TableCell>Page Location</TableCell>
								<TableCell>Status</TableCell>
								<TableCell>Date</TableCell>
								<TableCell align="right">Actions</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{Array.from({ length: 4 }).map((_, idx) => (
								<TableRow key={idx}>
									<TableCell>
										<Skeleton variant="rounded" width={64} height={24} />
									</TableCell>
									<TableCell>
										<Skeleton variant="text" width="70%" />
									</TableCell>
									<TableCell>
										<Skeleton variant="text" width="60%" />
									</TableCell>
									<TableCell>
										<Skeleton variant="text" width={60} />
									</TableCell>
									<TableCell>
										<Skeleton variant="text" width={72} />
									</TableCell>
									<TableCell>
										<Skeleton variant="text" width={64} />
									</TableCell>
									<TableCell align="right">
										<Skeleton variant="rounded" width={64} height={24} sx={{ ml: "auto" }} />
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			) : loadError ? (
				<Alert
					severity="error"
					sx={{ m: 2 }}
					action={<Button color="inherit" size="small" onClick={fetchFeedback}>Try again</Button>}
				>
					Could not load the reports.
				</Alert>
			) : feedbackList.length === 0 ? (
				<EmptyState
					compact
					bordered={false}
					type="no-results"
					title="No feedback reports"
					description="No feedback or bug reports match the selected filters."
					actionLabel={hasActiveFilters ? "Reset Filters" : undefined}
					onAction={hasActiveFilters ? resetFilters : undefined}
				/>
			) : (
				<TableContainer sx={{ width: "100%", overflowX: "auto" }}>
					<Table size="small" sx={{ minWidth: 680 }}>
						<TableHead>
							<TableRow>
								<TableCell>Type</TableCell>
								<TableCell>Title</TableCell>
								<TableCell>Reporter</TableCell>
								<TableCell>Page Location</TableCell>
								<TableCell>Status</TableCell>
								<TableCell>Date</TableCell>
								<TableCell align="right">Actions</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{feedbackList.map((item) => {
								const typeCfg = TYPE_CONFIG[item.type] || TYPE_CONFIG.bug;
								const statusCfg = STATUS_CONFIG[item.status] || STATUS_CONFIG.pending;
								const severityColor = SEVERITY_COLORS[item.severity] || "info";
								const statusTextColor =
									statusCfg.color === "default"
										? "text.secondary"
										: `${statusCfg.color}.main`;

								return (
									<TableRow key={item._id} hover>
										<TableCell sx={{ whiteSpace: "nowrap" }}>
											<Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
												<Chip
													size="small"
													label={typeCfg.label}
													color={typeCfg.color}
													variant="outlined"
												/>
												{item.type === "bug" && item.severity && (
													<Chip
														size="small"
														label={item.severity}
														color={severityColor}
														variant="filled"
													/>
												)}
											</Stack>
										</TableCell>
										<TableCell sx={{ maxWidth: 260 }}>
											<Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
												<Typography variant="body2" fontWeight={600} noWrap color="text.primary">
													{item.title}
												</Typography>
												{item.images && item.images.length > 0 && (
													<Tooltip title={`${item.images.length} picture(s) attached`}>
														<Chip
															size="small"
															icon={<PhotoCameraOutlinedIcon fontSize="small" />}
															label={item.images.length}
															variant="outlined"
															color="primary"
															onClick={() => openDetails(item)}
															sx={{ flexShrink: 0 }}
														/>
													</Tooltip>
												)}
											</Box>
											<Typography
												variant="caption"
												color="text.secondary"
												noWrap
												sx={{ display: "block" }}
											>
												{item.description}
											</Typography>
										</TableCell>
										<TableCell sx={{ whiteSpace: "nowrap" }}>
											<Typography variant="body2" color="text.primary">
												{item.userName || "Anonymous"}
											</Typography>
											{item.userEmail && (
												<Typography variant="caption" color="text.secondary" display="block">
													{item.userEmail}
												</Typography>
											)}
										</TableCell>
										<TableCell sx={{ whiteSpace: "nowrap" }}>
											<Typography
												variant="caption"
												sx={{
													fontFamily: "monospace",
													bgcolor: "action.hover",
													px: 0.75,
													py: 0.25,
													borderRadius: 1,
												}}
											>
												{item.pageUrl || "/"}
											</Typography>
										</TableCell>
										<TableCell sx={{ whiteSpace: "nowrap" }}>
											<FormControl size="small" variant="standard">
												<Select
													value={item.status}
													onChange={(e) => handleStatusChange(item._id, e.target.value)}
													disableUnderline
													sx={{
														fontSize: "0.8125rem",
														fontWeight: 600,
														color: statusTextColor,
													}}
												>
													<MenuItem value="pending">Pending</MenuItem>
													<MenuItem value="in_progress">In Progress</MenuItem>
													<MenuItem value="resolved">Resolved</MenuItem>
													<MenuItem value="dismissed">Dismissed</MenuItem>
												</Select>
											</FormControl>
										</TableCell>
										<TableCell sx={{ whiteSpace: "nowrap" }}>
											<Typography
												variant="caption"
												color="text.secondary"
												sx={{ fontVariantNumeric: "tabular-nums" }}
											>
												{new Date(item.createdAt).toLocaleDateString()}
											</Typography>
										</TableCell>
										<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
											<Stack direction="row" spacing={0.5} sx={{ justifyContent: "flex-end" }}>
												<Tooltip title="View full details & notes">
													<IconButton
														color="primary"
														onClick={() => openDetails(item)}
														aria-label="View report details"
													>
														<VisibilityOutlinedIcon fontSize="small" />
													</IconButton>
												</Tooltip>
												<Tooltip title="Delete report">
													<IconButton
														color="error"
														onClick={() =>
															promptDelete
																? promptDelete("feedback", item._id)
																: handleStatusChange(item._id, "dismissed")
														}
														aria-label="Delete report"
													>
														<DeleteOutlineOutlinedIcon fontSize="small" />
													</IconButton>
												</Tooltip>
											</Stack>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				</TableContainer>
			)}

			{/* Detailed Inspection Dialog */}
			<Dialog
				open={Boolean(selectedReport)}
				onClose={() => setSelectedReport(null)}
				maxWidth="sm"
				fullWidth
			>
				{selectedReport && (
					<>
						<DialogTitle
							sx={{
								display: "flex",
								justifyContent: "space-between",
								alignItems: "flex-start",
								gap: 1,
							}}
						>
							<Box sx={{ minWidth: 0 }}>
								<Stack direction="row" spacing={1} useFlexGap sx={{ mb: 1, alignItems: "center", flexWrap: "wrap" }}>
									<Chip
										size="small"
										label={TYPE_CONFIG[selectedReport.type]?.label || selectedReport.type}
										color={TYPE_CONFIG[selectedReport.type]?.color || "default"}
										variant="outlined"
									/>
									{selectedReport.type === "bug" && selectedReport.severity && (
										<Chip
											size="small"
											label={`Severity: ${selectedReport.severity}`}
											color={SEVERITY_COLORS[selectedReport.severity] || "info"}
										/>
									)}
									<Chip
										size="small"
										label={STATUS_CONFIG[selectedReport.status]?.label || selectedReport.status}
										color={STATUS_CONFIG[selectedReport.status]?.color || "default"}
										variant="outlined"
									/>
								</Stack>
								<Typography variant="h6" color="text.primary">
									{selectedReport.title}
								</Typography>
							</Box>
							<IconButton
								onClick={() => setSelectedReport(null)}
								aria-label="Close details"
							>
								<CloseOutlinedIcon fontSize="small" />
							</IconButton>
						</DialogTitle>

						<DialogContent dividers>
							{/* Description */}
							<Typography
								variant="overline"
								color="text.secondary"
								sx={{ display: "block" }}
							>
								Detailed Report
							</Typography>
							<Paper
								variant="outlined"
								sx={{
									p: 2,
									mt: 0.5,
									mb: 2,
									bgcolor: "background.default",
								}}
							>
								<Typography variant="body2" sx={{ whiteSpace: "pre-wrap", color: "text.primary" }}>
									{selectedReport.description}
								</Typography>
							</Paper>

							{/* Attached Pictures & Screenshots */}
							{selectedReport.images && selectedReport.images.length > 0 && (
								<Box sx={{ my: 2 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 1 }}>
										<PhotoCameraOutlinedIcon fontSize="small" color="action" />
										<Typography variant="overline" color="text.secondary">
											Attached Pictures ({selectedReport.images.length}) — Click to enlarge
										</Typography>
									</Box>
									<Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap" }}>
										{selectedReport.images.map((imgUrl, idx) => (
											<Box
												key={idx}
												component="button"
												type="button"
												onClick={() => {
													setLightboxIndex(idx);
													setLightboxOpen(true);
												}}
												sx={{
													width: 80,
													height: 80,
													p: 0,
													borderRadius: 1.5,
													overflow: "hidden",
													border: 1,
													borderColor: "divider",
													bgcolor: "background.default",
													cursor: "pointer",
													"&:hover": {
														borderColor: "primary.main",
													},
												}}
											>
												<Box
													component="img"
													src={imgUrl}
													alt={`Screenshot ${idx + 1}`}
													sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
												/>
											</Box>
										))}
									</Stack>
								</Box>
							)}

							{/* Metadata */}
							<Stack spacing={1} sx={{ mt: 2, mb: 3 }}>
								<Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
									<Typography variant="body2" color="text.secondary">
										Reporter:
									</Typography>
									<Typography variant="body2" fontWeight={600} color="text.primary">
										{selectedReport.userName}{" "}
										{selectedReport.userEmail ? `(${selectedReport.userEmail})` : "(Guest)"}
									</Typography>
								</Box>
								<Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
									<Typography variant="body2" color="text.secondary">
										Page Location:
									</Typography>
									<Typography variant="body2" sx={{ fontFamily: "monospace" }} color="text.primary">
										{selectedReport.pageUrl || "/"}
									</Typography>
								</Box>
								<Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
									<Typography variant="body2" color="text.secondary">
										Submitted:
									</Typography>
									<Typography variant="body2" color="text.primary">
										{new Date(selectedReport.createdAt).toLocaleString()}
									</Typography>
								</Box>
							</Stack>

							{/* Admin Internal Notes */}
							<Typography
								variant="overline"
								color="text.secondary"
								sx={{ display: "block", mb: 0.5 }}
							>
								Admin Internal Notes
							</Typography>
							<TextField
								fullWidth
								multiline
								rows={3}
								size="small"
								placeholder="Add internal debugging notes, Jira links, or resolution status here..."
								value={adminNotes}
								onChange={(e) => setAdminNotes(e.target.value)}
								slotProps={{ htmlInput: { maxLength: 1000 } }}
								helperText={`${adminNotes.length}/1000 characters`}
							/>
							<Button
								size="small"
								variant="outlined"
								onClick={handleSaveNotes}
								disabled={savingNotes}
								sx={{ mt: 1, minHeight: 40 }}
							>
								{savingNotes ? "Saving..." : "Save Admin Notes"}
							</Button>
						</DialogContent>

						<DialogActions sx={{ justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
							<FormControl size="small" sx={{ minWidth: 150 }}>
								<InputLabel id="dialog-status-label">Update Status</InputLabel>
								<Select
									labelId="dialog-status-label"
									label="Update Status"
									value={selectedReport.status}
									onChange={(e) => handleStatusChange(selectedReport._id, e.target.value)}
								>
									<MenuItem value="pending">Pending</MenuItem>
									<MenuItem value="in_progress">In Progress</MenuItem>
									<MenuItem value="resolved">Resolved</MenuItem>
									<MenuItem value="dismissed">Dismissed</MenuItem>
								</Select>
							</FormControl>

							<Button
								onClick={() => setSelectedReport(null)}
								color="primary"
								variant="contained"
								sx={{ minHeight: 40 }}
							>
								Done
							</Button>
						</DialogActions>
					</>
				)}
			</Dialog>

			{/* Fullscreen Lightbox for Screenshot Inspection */}
			{selectedReport && selectedReport.images && selectedReport.images.length > 0 && (
				<MediaLightbox
					open={lightboxOpen}
					onClose={() => setLightboxOpen(false)}
					images={selectedReport.images}
					initialIndex={lightboxIndex}
					title={selectedReport.title}
					authorName={selectedReport.userName}
				/>
			)}
		</Card>
	);
}
