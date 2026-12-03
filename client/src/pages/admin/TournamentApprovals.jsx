// client/src/pages/admin/TournamentApprovals.jsx
import { useState, useEffect, useCallback } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	Box,
	Typography,
	Card,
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
	Alert,
	CircularProgress,
	IconButton,
	Checkbox,
	Grid,
	Link,
	Tabs,
	Tab,
} from "@mui/material";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import HighlightOffOutlinedIcon from "@mui/icons-material/HighlightOffOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import OpenInNewOutlinedIcon from "@mui/icons-material/OpenInNewOutlined";
import ArrowBackOutlinedIcon from "@mui/icons-material/ArrowBackOutlined";
import TravelExploreOutlinedIcon from "@mui/icons-material/TravelExploreOutlined";
import PlayArrowOutlinedIcon from "@mui/icons-material/PlayArrowOutlined";
import RestartAltOutlinedIcon from "@mui/icons-material/RestartAltOutlined";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import { toast } from "react-hot-toast";

import PageHeader from "../../components/layout/PageHeader";
import EmptyState from "../../components/EmptyState";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";

const formatDateForInput = (dateVal) => {
	if (!dateVal) return "";
	try {
		const d = new Date(dateVal);
		return isNaN(d.getTime()) ? "" : d.toISOString().split("T")[0];
	} catch {
		return "";
	}
};

const formatDateForDisplay = (dateVal) => {
	if (!dateVal) return "TBD";
	try {
		const d = new Date(dateVal);
		return isNaN(d.getTime())
			? "TBD"
			: d.toLocaleDateString(undefined, {
					year: "numeric",
					month: "short",
					day: "numeric",
				});
	} catch {
		return "TBD";
	}
};

const extractDomain = (url) => {
	if (!url) return "Unknown";
	try {
		const parsed = new URL(url);
		return parsed.hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
};

const initialManualForm = {
	tournamentName: "",
	startDate: "",
	endDate: "",
	eventLocation: "",
	entryFee: "",
	registrationUrl: "",
	registrationDeadline: "",
	flyerImageUrl: "",
	skillLevels: "",
	originalCaption: "",
};

export default function TournamentApprovals() {
	const [proposals, setProposals] = useState([]);
	const [selectedIds, setSelectedIds] = useState([]);
	const [loading, setLoading] = useState(true);
	const [selectedProposal, setSelectedProposal] = useState(null);
	const [submitting, setSubmitting] = useState(false);

	// Edit form state for split-screen reviewer
	const [editForm, setEditForm] = useState({
		tournamentName: "",
		date: "",
		location: "",
		entryFee: "",
		registrationLink: "",
		skillLevels: "",
		registrationDeadline: "",
		confidenceScore: 0,
		rawCaption: "",
		flyerImageUrl: "",
	});

	// Reject reason dialog state
	const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
	const [rejectTargetId, setRejectTargetId] = useState(null);
	const [rejectionReason, setRejectionReason] = useState("");

	// Manual Entry modal state
	const [manualModalOpen, setManualModalOpen] = useState(false);
	const [manualForm, setManualForm] = useState(initialManualForm);
	const [submittingManual, setSubmittingManual] = useState(false);

	// Autonomous Tournament Hunter & Discovery Queue state
	const [hunting, setHunting] = useState(false);
	const [currentTab, setCurrentTab] = useState(0);
	const [discoveryItems, setDiscoveryItems] = useState([]);
	const [discoveryTotal, setDiscoveryTotal] = useState(0);
	const [discoveryLoading, setDiscoveryLoading] = useState(false);
	const [discoveryStatusFilter, setDiscoveryStatusFilter] = useState("");
	const [processingQueue, setProcessingQueue] = useState(false);
	const [wiping, setWiping] = useState(false);

	const handleSelectAllClick = (event) => {
		if (event.target.checked) {
			setSelectedIds(proposals.map((n) => n._id));
			return;
		}
		setSelectedIds([]);
	};

	const handleSelectClick = (event, id) => {
		const selectedIndex = selectedIds.indexOf(id);
		let newSelected = [];

		if (selectedIndex === -1) {
			newSelected = newSelected.concat(selectedIds, id);
		} else if (selectedIndex === 0) {
			newSelected = newSelected.concat(selectedIds.slice(1));
		} else if (selectedIndex === selectedIds.length - 1) {
			newSelected = newSelected.concat(selectedIds.slice(0, -1));
		} else if (selectedIndex > 0) {
			newSelected = newSelected.concat(
				selectedIds.slice(0, selectedIndex),
				selectedIds.slice(selectedIndex + 1)
			);
		}
		setSelectedIds(newSelected);
	};

	const fetchProposals = useCallback(async () => {
		try {
			setLoading(true);
			const res = await apiFetch("/api/admin/tournaments/proposed");
			if (!res.ok) {
				if (res.status === 0) return;
				throw new Error(`Failed to load proposals (HTTP ${res.status})`);
			}
			const data = await res.json();
			setProposals(Array.isArray(data) ? data : []);
			setSelectedIds([]);
		} catch (err) {
			toast.error(err.message || "Failed to load tournament proposals");
		} finally {
			setLoading(false);
		}
	}, []);

	const fetchDiscoveryQueue = useCallback(async () => {
		try {
			setDiscoveryLoading(true);
			const query = discoveryStatusFilter
				? `?status=${encodeURIComponent(discoveryStatusFilter)}`
				: "";
			const res = await apiFetch(`/api/admin/tournaments/discovery-queue${query}`);
			if (!res.ok) {
				if (res.status === 0) return;
				throw new Error(`Failed to load discovery queue (HTTP ${res.status})`);
			}
			const data = await res.json();
			setDiscoveryItems(Array.isArray(data?.items) ? data.items : []);
			setDiscoveryTotal(data?.totalCount || 0);
		} catch (err) {
			toast.error(err.message || "Failed to load discovery queue");
		} finally {
			setDiscoveryLoading(false);
		}
	}, [discoveryStatusFilter]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		fetchProposals();
	}, [fetchProposals]);

	useEffect(() => {
		if (currentTab === 1) {
			// eslint-disable-next-line react-hooks/set-state-in-effect
			fetchDiscoveryQueue();
		}
	}, [currentTab, fetchDiscoveryQueue]);

	useEffect(() => {
		const onHunterComplete = (payload) => {
			if (payload?.success) {
				toast.success("Autonomous Hunter completed background cycle. Discovery queue updated.");
			} else if (payload?.error) {
				toast.error(`Hunter background cycle finished with note: ${payload.error}`);
			}
			fetchProposals();
			fetchDiscoveryQueue();
		};

		socket.on("hunterComplete", onHunterComplete);
		return () => {
			socket.off("hunterComplete", onHunterComplete);
		};
	}, [fetchProposals, fetchDiscoveryQueue]);

	const handleBulkApprove = async () => {
		if (selectedIds.length === 0) return;
		if (!window.confirm(`Are you sure you want to approve ${selectedIds.length} proposals?`))
			return;
		try {
			await Promise.all(
				selectedIds.map((id) =>
					apiFetch(`/api/admin/tournaments/approve/${id}`, { method: "POST" })
				)
			);
			toast.success(`${selectedIds.length} proposals approved`);
			fetchProposals();
		} catch (err) {
			toast.error(err.message || "Failed to bulk approve");
		}
	};

	const handleBulkReject = async () => {
		if (selectedIds.length === 0) return;
		if (!window.confirm(`Are you sure you want to reject ${selectedIds.length} proposals?`))
			return;
		try {
			await Promise.all(
				selectedIds.map((id) =>
					apiFetch(`/api/admin/tournaments/reject/${id}`, { method: "POST" })
				)
			);
			toast.success(`${selectedIds.length} proposals rejected`);
			fetchProposals();
		} catch (err) {
			toast.error(err.message || "Failed to bulk reject");
		}
	};

	const handleRunHunter = async () => {
		// The empty-state action can't be disabled, so guard here against a second scrape.
		if (hunting) return;
		try {
			setHunting(true);
			const res = await apiFetch("/api/admin/tournaments/discovery-queue/run-hunt", {
				method: "POST",
			});
			const data = await res.json();
			const summary = data?.result?.summary;
			const msg = summary
				? `Hunter complete: ${summary.addedToQueue} queued, ${summary.newProposalsCreated} proposed`
				: data?.message || "Autonomous Hunter cycle launched in background.";
			toast.success(msg);
			await fetchProposals();
			if (currentTab === 1) {
				await fetchDiscoveryQueue();
			}
		} catch (err) {
			toast.error(err.message || "Failed to execute autonomous hunter cycle");
		} finally {
			setHunting(false);
		}
	};

	const handleProcessQueueBatch = async () => {
		try {
			setProcessingQueue(true);
			const res = await apiFetch("/api/admin/tournaments/discovery-queue/process", {
				method: "POST",
				body: JSON.stringify({ batchSize: 25 }),
			});
			const data = await res.json();
			const processed = data?.result?.processedCount ?? 0;
			const proposalsCreated = data?.result?.proposalsCreated ?? 0;
			const msg = data?.result
				? `Processed ${processed} items (${proposalsCreated} proposals generated)`
				: data?.message || "Queue processing complete";
			toast.success(msg);
			await fetchDiscoveryQueue();
			await fetchProposals();
		} catch (err) {
			toast.error(err.message || "Failed to process discovery queue batch");
		} finally {
			setProcessingQueue(false);
		}
	};

	const handleWipeAndRestart = async () => {
		if (
			!window.confirm(
				"Are you sure you want to completely wipe all tournament discovery queues and restart? This will purge invalid tournaments and clear queues."
			)
		) {
			return;
		}
		try {
			setWiping(true);
			const res = await apiFetch("/api/admin/tournaments/wipe-and-restart", {
				method: "POST",
			});
			const data = await res.json();
			const result = data?.result;
			const msg = result
				? `Wiped: cleared ${result.clearedDiscoveryQueue} in queue, ${result.clearedProposedTournaments} proposals, purged ${result.purgedTournaments} invalid.`
				: data?.message || "Queues wiped successfully";
			toast.success(msg);
			await fetchProposals();
			if (currentTab === 1) {
				await fetchDiscoveryQueue();
			}
		} catch (err) {
			toast.error(err.message || "Failed to wipe and restart tournament system");
		} finally {
			setWiping(false);
		}
	};

	const handleOpenReview = (proposal) => {
		setSelectedProposal(proposal);
		setEditForm({
			tournamentName: proposal.tournamentName || "",
			date: formatDateForInput(proposal.date),
			location: proposal.location || "",
			entryFee: proposal.entryFee || "",
			registrationLink: proposal.registrationLink || "",
			skillLevels: Array.isArray(proposal.skillLevels)
				? proposal.skillLevels.join(", ")
				: proposal.skillLevels || "",
			registrationDeadline: formatDateForInput(proposal.registrationDeadline),
			confidenceScore: proposal.confidenceScore ?? 0,
			rawCaption: proposal.rawCaption || "",
			flyerImageUrl:
				proposal.flyerImageUrl ||
				(proposal.scrapedImageUrls && proposal.scrapedImageUrls[0]) ||
				"",
		});
	};

	const handleCloseReview = () => {
		if (!submitting) {
			setSelectedProposal(null);
		}
	};

	const handleSaveEdits = async () => {
		if (!selectedProposal) return false;
		if (!editForm.tournamentName.trim()) {
			toast.error("Tournament name cannot be empty.");
			return false;
		}

		try {
			setSubmitting(true);
			const flyerUrl = editForm.flyerImageUrl ? editForm.flyerImageUrl.trim() : "";
			const payload = {
				tournamentName: editForm.tournamentName.trim(),
				location: editForm.location.trim() || "TBD",
				entryFee: editForm.entryFee.trim(),
				registrationLink: editForm.registrationLink.trim(),
				skillLevels: editForm.skillLevels
					? editForm.skillLevels
							.split(",")
							.map((s) => s.trim())
							.filter(Boolean)
					: [],
				date: editForm.date ? new Date(editForm.date).toISOString() : undefined,
				registrationDeadline: editForm.registrationDeadline
					? new Date(editForm.registrationDeadline).toISOString()
					: undefined,
				confidenceScore: Number(editForm.confidenceScore),
				rawCaption: typeof editForm.rawCaption === "string" ? editForm.rawCaption.trim() : "",
				flyerImageUrl: flyerUrl,
				scrapedImageUrls: flyerUrl
					? [
							flyerUrl,
							...(selectedProposal.scrapedImageUrls || []).filter((u) => u !== flyerUrl),
						]
					: [],
			};

			const res = await apiFetch(`/api/admin/tournaments/${selectedProposal._id}`, {
				method: "PUT",
				body: JSON.stringify(payload),
			});
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.message || "Failed to save tournament edits");
			}
			toast.success(data.message || "Tournament details updated successfully.");

			const updated = data.proposedTournament || {
				...selectedProposal,
				...payload,
			};
			setSelectedProposal(updated);
			setProposals((prev) =>
				prev.map((p) => (p._id === selectedProposal._id ? { ...p, ...updated } : p))
			);
			return true;
		} catch (err) {
			toast.error(err.message || "Failed to save tournament edits");
			return false;
		} finally {
			setSubmitting(false);
		}
	};

	const handleApprove = async (id) => {
		const targetId = id || selectedProposal?._id;
		if (!targetId) return;

		if (selectedProposal && selectedProposal._id === targetId) {
			const saved = await handleSaveEdits();
			if (!saved) {
				return;
			}
		}

		try {
			setSubmitting(true);
			const res = await apiFetch(`/api/admin/tournaments/approve/${targetId}`, {
				method: "POST",
			});
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.message || "Approval failed");
			}
			toast.success(data.message || "Tournament approved and published.");
			setProposals((prev) => prev.filter((p) => p._id !== targetId));
			if (selectedProposal && selectedProposal._id === targetId) {
				setSelectedProposal(null);
			}
		} catch (err) {
			toast.error(err.message || "Failed to approve tournament");
		} finally {
			setSubmitting(false);
		}
	};

	const handleOpenRejectDialog = (id) => {
		setRejectTargetId(id || selectedProposal?._id);
		setRejectionReason("");
		setRejectDialogOpen(true);
	};

	const handleConfirmReject = async () => {
		if (!rejectTargetId) return;

		try {
			setSubmitting(true);
			const payload = rejectionReason.trim() ? { reason: rejectionReason.trim() } : {};
			const res = await apiFetch(`/api/admin/tournaments/reject/${rejectTargetId}`, {
				method: "POST",
				body: JSON.stringify(payload),
			});
			const data = await res.json();
			toast.success(data.message || "Tournament proposal rejected");
			setProposals((prev) => prev.filter((p) => p._id !== rejectTargetId));
			setRejectDialogOpen(false);
			setRejectionReason("");
			if (selectedProposal && selectedProposal._id === rejectTargetId) {
				setSelectedProposal(null);
			}
		} catch (err) {
			toast.error(err.message || "Failed to reject tournament");
		} finally {
			setSubmitting(false);
		}
	};

	const handleCreateManualTournament = async () => {
		if (!manualForm.tournamentName.trim()) {
			toast.error("Tournament name is required.");
			return;
		}

		try {
			setSubmittingManual(true);
			const payload = {
				tournamentName: manualForm.tournamentName.trim(),
				eventLocation: manualForm.eventLocation.trim() || "TBD",
				startDate: manualForm.startDate ? new Date(manualForm.startDate).toISOString() : undefined,
				endDate: manualForm.endDate ? new Date(manualForm.endDate).toISOString() : undefined,
				registrationDeadline: manualForm.registrationDeadline
					? new Date(manualForm.registrationDeadline).toISOString()
					: undefined,
				registrationUrl: manualForm.registrationUrl.trim(),
				flyerImageUrl: manualForm.flyerImageUrl.trim(),
				skillLevels: manualForm.skillLevels
					? manualForm.skillLevels
							.split(",")
							.map((s) => s.trim())
							.filter(Boolean)
					: [],
				originalCaption: manualForm.originalCaption.trim(),
				entryFee: manualForm.entryFee.trim(),
			};

			const res = await apiFetch("/api/admin/tournaments/manual", {
				method: "POST",
				body: JSON.stringify(payload),
			});
			const data = await res.json();
			toast.success(data.message || "Tournament created successfully.");
			setManualModalOpen(false);
			setManualForm(initialManualForm);
		} catch (err) {
			toast.error(err.message || "Failed to create tournament manually");
		} finally {
			setSubmittingManual(false);
		}
	};

	const hasLowConfidence = proposals.some((p) => (p.confidenceScore ?? 0) < 80);

	return (
		<Box>
			<Button
				component={RouterLink}
				to="/admin"
				size="small"
				startIcon={<ArrowBackOutlinedIcon />}
				sx={{ color: "text.secondary", mb: 1, pl: 0, minHeight: 40 }}
			>
				Back to Admin
			</Button>

			<PageHeader
				title="Tournament Approvals"
				subtitle="Review, edit, and approve scraped tournaments before publishing."
				actions={
					<>
						{selectedIds.length > 0 && currentTab === 0 && (
							<>
								<Button
									variant="contained"
									color="primary"
									onClick={handleBulkApprove}
									sx={{ minHeight: 40 }}
								>
									Approve ({selectedIds.length})
								</Button>
								<Button
									variant="outlined"
									color="error"
									onClick={handleBulkReject}
									sx={{ minHeight: 40 }}
								>
									Reject ({selectedIds.length})
								</Button>
							</>
						)}
						<Button
							variant="contained"
							color="primary"
							startIcon={
								hunting ? (
									<CircularProgress size={16} color="inherit" />
								) : (
									<TravelExploreOutlinedIcon />
								)
							}
							onClick={handleRunHunter}
							disabled={hunting || loading}
							sx={{ minHeight: 40 }}
						>
							{hunting ? "Hunting Tournaments..." : "Run Autonomous Hunter"}
						</Button>
						<Button
							variant="outlined"
							startIcon={<AddOutlinedIcon />}
							onClick={() => setManualModalOpen(true)}
							sx={{ minHeight: 40 }}
						>
							Manual Entry
						</Button>
						<Button
							variant="outlined"
							startIcon={<RefreshOutlinedIcon />}
							onClick={currentTab === 0 ? fetchProposals : fetchDiscoveryQueue}
							disabled={loading || discoveryLoading}
							sx={{ minHeight: 40 }}
						>
							Refresh
						</Button>
						<Button
							variant="outlined"
							color="error"
							startIcon={
								wiping ? (
									<CircularProgress size={16} color="inherit" />
								) : (
									<RestartAltOutlinedIcon />
								)
							}
							onClick={handleWipeAndRestart}
							disabled={wiping || hunting || loading}
							sx={{ minHeight: 40 }}
						>
							{wiping ? "Wiping & Restarting..." : "Wipe & Restart Queues"}
						</Button>
					</>
				}
			/>

			<Card sx={{ overflow: "hidden" }}>
				<Tabs
					value={currentTab}
					onChange={(_, val) => setCurrentTab(val)}
					aria-label="admin tournament tabs"
					variant="scrollable"
					scrollButtons="auto"
					sx={{ borderBottom: 1, borderColor: "divider", px: 1 }}
				>
					<Tab
						label={
							<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
								<span>Pending Approvals</span>
								{proposals.length > 0 && (
									<Chip label={proposals.length} size="small" color="primary" />
								)}
							</Box>
						}
					/>
					<Tab
						label={
							<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
								<span>Discovery Queue</span>
								{discoveryTotal > 0 && (
									<Chip label={discoveryTotal} size="small" variant="outlined" />
								)}
							</Box>
						}
					/>
				</Tabs>

				{/* TAB 0: Pending Approvals Queue */}
				{currentTab === 0 && (
					<Box>
						{!loading && hasLowConfidence && (
							<Alert severity="warning" sx={{ m: 2 }}>
								Low confidence proposals detected (below 80%). Please review flyer and caption
								context carefully before approving.
							</Alert>
						)}

						{loading ? (
							<Box
								sx={{
									display: "flex",
									justifyContent: "center",
									alignItems: "center",
									minHeight: 240,
								}}
							>
								<CircularProgress color="primary" />
							</Box>
						) : proposals.length === 0 ? (
							<EmptyState
								type="no-tournaments"
								bordered={false}
								title="Review Queue is Empty"
								description={`All scraped tournament proposals have been reviewed and processed. Active verified tournaments are already live on the public feed.${
									discoveryTotal > 0
										? ` There are ${discoveryTotal} candidate URLs in the Discovery Queue tab awaiting review.`
										: ""
								}`}
								maxWidth={540}
							>
								<Button
									variant="contained"
									color="primary"
									startIcon={
										hunting ? (
											<CircularProgress size={16} color="inherit" />
										) : (
											<TravelExploreOutlinedIcon />
										)
									}
									onClick={handleRunHunter}
									disabled={hunting || loading}
									sx={{ minHeight: 40 }}
								>
									{hunting ? "Hunting Tournaments..." : "Run Autonomous Hunter"}
								</Button>
								<Button
									variant="outlined"
									startIcon={<RefreshOutlinedIcon />}
									onClick={fetchProposals}
									disabled={loading}
									sx={{ minHeight: 40 }}
								>
									Refresh Queue
								</Button>
								{discoveryTotal > 0 && (
									<Button
										variant="outlined"
										onClick={() => setCurrentTab(1)}
										sx={{ minHeight: 40 }}
									>
										View Discovery Queue ({discoveryTotal})
									</Button>
								)}
								<Button
									component={RouterLink}
									to="/tournaments"
									variant="outlined"
									sx={{ minHeight: 40 }}
								>
									View Live Tournaments Feed
								</Button>
							</EmptyState>
						) : (
							<TableContainer sx={{ width: "100%", overflowX: "auto" }}>
								<Table
									size="small"
									aria-label="pending tournament proposals table"
									sx={{ minWidth: 820 }}
								>
									<TableHead>
										<TableRow>
											<TableCell padding="checkbox">
												<Checkbox
													color="primary"
													indeterminate={
														selectedIds.length > 0 &&
														selectedIds.length < proposals.length
													}
													checked={
														proposals.length > 0 &&
														selectedIds.length === proposals.length
													}
													onChange={handleSelectAllClick}
												/>
											</TableCell>
											<TableCell>Tournament Name</TableCell>
											<TableCell>Date</TableCell>
											<TableCell>Location</TableCell>
											<TableCell>Fee</TableCell>
											<TableCell>Source</TableCell>
											<TableCell>Confidence</TableCell>
											<TableCell align="right">Actions</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{proposals.map((proposal) => {
											const isLowConfidence = (proposal.confidenceScore ?? 0) < 80;
											const confidenceColor =
												(proposal.confidenceScore ?? 0) >= 80
													? "success"
													: (proposal.confidenceScore ?? 0) >= 60
														? "warning"
														: "error";

											return (
												<TableRow
													key={proposal._id}
													hover
													sx={{
														borderLeft: 3,
														borderLeftColor: isLowConfidence
															? "warning.main"
															: "transparent",
														bgcolor: isLowConfidence ? "action.hover" : "transparent",
													}}
												>
													<TableCell padding="checkbox">
														<Checkbox
															color="primary"
															checked={selectedIds.indexOf(proposal._id) !== -1}
															onChange={(event) =>
																handleSelectClick(event, proposal._id)
															}
														/>
													</TableCell>
													<TableCell>
														<Typography
															variant="body2"
															fontWeight={600}
															color="text.primary"
														>
															{proposal.tournamentName}
														</Typography>
														{isLowConfidence && (
															<Typography
																variant="caption"
																color="warning.main"
																fontWeight={600}
															>
																Attention required
															</Typography>
														)}
													</TableCell>
													<TableCell sx={{ whiteSpace: "nowrap" }}>
														{formatDateForDisplay(proposal.date)}
													</TableCell>
													<TableCell>{proposal.location || "TBD"}</TableCell>
													<TableCell sx={{ whiteSpace: "nowrap" }}>
														{proposal.entryFee || "Free / Unspecified"}
													</TableCell>
													<TableCell>
														<Chip
															label={extractDomain(proposal.sourceUrl)}
															size="small"
															variant="outlined"
															component="a"
															href={proposal.sourceUrl}
															target="_blank"
															rel="noopener noreferrer"
															clickable
														/>
													</TableCell>
													<TableCell>
														<Chip
															label={`${proposal.confidenceScore ?? 0}%`}
															color={confidenceColor}
															variant="outlined"
															size="small"
														/>
													</TableCell>
													<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
														<Box
															sx={{
																display: "flex",
																justifyContent: "flex-end",
																gap: 1,
															}}
														>
															<Button
																size="small"
																variant="outlined"
																color="primary"
																startIcon={<VisibilityOutlinedIcon />}
																onClick={() => handleOpenReview(proposal)}
																sx={{ minHeight: 40 }}
															>
																Review
															</Button>
															<Button
																size="small"
																variant="contained"
																color="primary"
																startIcon={<CheckCircleOutlinedIcon />}
																onClick={() => handleApprove(proposal._id)}
																disabled={submitting}
																sx={{ minHeight: 40 }}
															>
																Approve
															</Button>
															<Button
																size="small"
																variant="outlined"
																color="error"
																startIcon={<HighlightOffOutlinedIcon />}
																onClick={() =>
																	handleOpenRejectDialog(proposal._id)
																}
																disabled={submitting}
																sx={{ minHeight: 40 }}
															>
																Reject
															</Button>
														</Box>
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</Table>
							</TableContainer>
						)}
					</Box>
				)}

				{/* TAB 1: Raw Discovery Queue View */}
				{currentTab === 1 && (
					<Box>
						<Box
							sx={{
								p: 2,
								borderBottom: 1,
								borderColor: "divider",
								display: "flex",
								justifyContent: "space-between",
								alignItems: "center",
								flexWrap: "wrap",
								gap: 1.5,
							}}
						>
							<Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
								<Typography variant="caption" fontWeight={600} color="text.secondary">
									Status:
								</Typography>
								{[
									{ label: "All", value: "" },
									{ label: "Pending Evaluation", value: "PENDING_AI_REVIEW" },
									{ label: "Approved by AI", value: "APPROVED_BY_AI" },
									{ label: "Rejected by AI", value: "REJECTED_BY_AI" },
								].map((f) => (
									<Chip
										key={f.label}
										label={f.label}
										clickable
										color={discoveryStatusFilter === f.value ? "primary" : "default"}
										variant={discoveryStatusFilter === f.value ? "filled" : "outlined"}
										size="small"
										onClick={() => setDiscoveryStatusFilter(f.value)}
									/>
								))}
							</Box>

							<Button
								variant="outlined"
								color="primary"
								startIcon={
									processingQueue ? (
										<CircularProgress size={16} color="inherit" />
									) : (
										<PlayArrowOutlinedIcon />
									)
								}
								onClick={handleProcessQueueBatch}
								disabled={processingQueue || discoveryLoading}
								sx={{ minHeight: 40 }}
							>
								{processingQueue ? "Processing..." : "Process Next Batch (25)"}
							</Button>
						</Box>

						{discoveryLoading ? (
							<Box
								sx={{
									display: "flex",
									justifyContent: "center",
									alignItems: "center",
									minHeight: 240,
								}}
							>
								<CircularProgress color="primary" />
							</Box>
						) : discoveryItems.length === 0 ? (
							<EmptyState
								type="no-results"
								bordered={false}
								title="No Discovered URLs Found"
								description={
									discoveryStatusFilter
										? `No items found matching the "${discoveryStatusFilter}" status filter.`
										: "The discovery queue is empty. Run the Autonomous Hunter to discover new tournaments across TournamentSoftware and web portals."
								}
								actionLabel={hunting ? "Hunting..." : "Run Autonomous Hunter Now"}
								onAction={handleRunHunter}
								actionIcon={<TravelExploreOutlinedIcon />}
							/>
						) : (
							<TableContainer sx={{ width: "100%", overflowX: "auto" }}>
								<Table
									size="small"
									aria-label="discovery queue table"
									sx={{ minWidth: 720 }}
								>
									<TableHead>
										<TableRow>
											<TableCell>Discovered URL / Source</TableCell>
											<TableCell>Source Type</TableCell>
											<TableCell>Discovered At</TableCell>
											<TableCell>Status</TableCell>
											<TableCell>Snippet / Context</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{discoveryItems.map((item) => {
											const url = item.sourceUrl || item.url || "#";
											const isApproved = item.status === "APPROVED_BY_AI";
											const isPending = item.status === "PENDING_AI_REVIEW";
											const isRejected = item.status === "REJECTED_BY_AI";
											const statusColor = isApproved
												? "success"
												: isPending
													? "warning"
													: isRejected
														? "error"
														: "default";
											const statusLabel = isApproved
												? "Approved by AI"
												: isPending
													? "Pending Review"
													: isRejected
														? "Rejected by AI"
														: item.status || "Unknown";

											return (
												<TableRow key={item._id} hover>
													<TableCell sx={{ maxWidth: 320 }}>
														<Link
															href={url}
															target="_blank"
															rel="noopener noreferrer"
															underline="hover"
															sx={{
																fontWeight: 600,
																display: "inline-flex",
																alignItems: "center",
																gap: 0.5,
																wordBreak: "break-all",
															}}
														>
															{url}
															<OpenInNewOutlinedIcon fontSize="inherit" />
														</Link>
													</TableCell>
													<TableCell sx={{ whiteSpace: "nowrap" }}>
														<Chip
															label={
																item.sourceType ||
																item.source ||
																"GOOGLE_SEARCH"
															}
															size="small"
															variant="outlined"
														/>
													</TableCell>
													<TableCell sx={{ whiteSpace: "nowrap" }}>
														{formatDateForDisplay(
															item.discoveredAt || item.createdAt
														)}
													</TableCell>
													<TableCell sx={{ whiteSpace: "nowrap" }}>
														<Chip
															label={statusLabel}
															color={statusColor}
															variant="outlined"
															size="small"
														/>
													</TableCell>
													<TableCell sx={{ maxWidth: 300 }}>
														<Typography
															variant="body2"
															color="text.secondary"
															sx={{ wordBreak: "break-word" }}
														>
															{item.rawSnippet
																? item.rawSnippet.length > 150
																	? `${item.rawSnippet.substring(0, 150)}...`
																	: item.rawSnippet
																: item.errorMessage || "—"}
														</Typography>
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</Table>
							</TableContainer>
						)}
					</Box>
				)}
			</Card>

			{/* Split-Screen Reviewer Modal */}
			<Dialog
				open={Boolean(selectedProposal)}
				onClose={handleCloseReview}
				disableRestoreFocus
				maxWidth="lg"
				fullWidth
				aria-labelledby="split-screen-reviewer-dialog-title"
				slotProps={{
					paper: {
						sx: {
							maxHeight: "90vh",
							display: "flex",
							flexDirection: "column",
						},
					},
				}}
			>
				{selectedProposal && (
					<>
						<DialogTitle
							id="split-screen-reviewer-dialog-title"
							sx={{
								display: "flex",
								justifyContent: "space-between",
								alignItems: "center",
								gap: 1.5,
								borderBottom: 1,
								borderColor: "divider",
							}}
						>
							<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap", minWidth: 0 }}>
								<Typography variant="h6" component="span">
									{selectedProposal.tournamentName}
								</Typography>
								<Chip
									label={`${selectedProposal.confidenceScore ?? 0}% Confidence`}
									color={
										(selectedProposal.confidenceScore ?? 0) >= 80
											? "success"
											: (selectedProposal.confidenceScore ?? 0) >= 60
												? "warning"
												: "error"
									}
									variant="outlined"
									size="small"
								/>
							</Box>
							<IconButton
								aria-label="close"
								onClick={handleCloseReview}
								disabled={submitting}
							>
								<CloseOutlinedIcon fontSize="small" />
							</IconButton>
						</DialogTitle>

						<DialogContent dividers sx={{ p: 0, flexGrow: 1, overflowY: "auto" }}>
							<Grid container sx={{ minHeight: "100%" }}>
								{/* Left Side: Raw Scraped Context */}
								<Grid
									size={{ xs: 12, md: 6 }}
									sx={{
										p: { xs: 2, sm: 3 },
										borderRight: { md: 1 },
										borderBottom: { xs: 1, md: 0 },
										borderColor: "divider",
										overflowY: "auto",
										maxHeight: { md: "calc(90vh - 140px)" },
									}}
								>
									<Typography variant="h6" gutterBottom color="text.primary">
										Raw Scraped Context
									</Typography>
									<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
										Visual and textual information extracted by the web scraper.
									</Typography>

									{/* Scraped / Uploaded Flyer Image */}
									<Box
										sx={{
											display: "flex",
											justifyContent: "space-between",
											alignItems: "center",
											mb: 1,
										}}
									>
										<Typography variant="subtitle2">Flyer Image Preview:</Typography>
										{editForm.flyerImageUrl && (
											<Button
												size="small"
												color="error"
												startIcon={<DeleteOutlineOutlinedIcon />}
												onClick={() =>
													setEditForm((prev) => ({ ...prev, flyerImageUrl: "" }))
												}
											>
												Remove Flyer
											</Button>
										)}
									</Box>

									{editForm.flyerImageUrl ? (
										<Box
											component="img"
											src={editForm.flyerImageUrl}
											alt="Scraped Tournament Flyer"
											sx={{
												width: "100%",
												maxHeight: 260,
												objectFit: "contain",
												borderRadius: 1,
												bgcolor: "background.default",
												border: 1,
												borderColor: "divider",
												mb: 1.5,
												display: "block",
											}}
										/>
									) : (
										<Box
											sx={{
												p: 3,
												textAlign: "center",
												bgcolor: "background.default",
												borderRadius: 1,
												mb: 1.5,
												border: "1px dashed",
												borderColor: "divider",
											}}
										>
											<Typography variant="body2" color="text.secondary">
												No flyer image captured. Enter a direct image URL or upload an
												image file below.
											</Typography>
										</Box>
									)}

									{/* Flyer URL & Upload Controls */}
									<Box sx={{ mb: 2, display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
										<TextField
											size="small"
											label="Flyer Image URL"
											placeholder="https://example.com/flyer.jpg"
											value={editForm.flyerImageUrl}
											onChange={(e) =>
												setEditForm((prev) => ({
													...prev,
													flyerImageUrl: e.target.value,
												}))
											}
											sx={{ flex: "1 1 200px" }}
										/>
										<Button
											component="label"
											variant="outlined"
											size="small"
											startIcon={<CloudUploadOutlinedIcon />}
											sx={{ whiteSpace: "nowrap", minHeight: 40 }}
										>
											Upload
											<input
												type="file"
												accept="image/*"
												hidden
												onChange={(e) => {
													const file = e.target.files?.[0];
													if (file) {
														if (file.size > 5 * 1024 * 1024) {
															toast.error("Flyer image file must be under 5MB");
															return;
														}
														const reader = new FileReader();
														reader.onload = (event) => {
															const dataUrl = event.target?.result;
															if (typeof dataUrl === "string") {
																setEditForm((prev) => ({
																	...prev,
																	flyerImageUrl: dataUrl,
																}));
															}
														};
														reader.readAsDataURL(file);
													}
												}}
											/>
										</Button>
									</Box>

									{/* Raw Caption Box (Editable) */}
									<Typography variant="subtitle2" gutterBottom>
										Raw Post Caption / OCR Text (Editable):
									</Typography>
									<TextField
										fullWidth
										multiline
										rows={5}
										size="small"
										placeholder="Edit post caption or extracted flyer OCR context..."
										value={editForm.rawCaption}
										onChange={(e) =>
											setEditForm((prev) => ({
												...prev,
												rawCaption: e.target.value,
											}))
										}
										sx={{
											mb: 2,
											"& .MuiInputBase-input": {
												fontFamily: "monospace",
												fontSize: "0.85rem",
											},
										}}
									/>

									{/* Source URLs & Links */}
									<Typography variant="subtitle2" gutterBottom>
										Source Post:
									</Typography>
									<Box sx={{ mb: 2 }}>
										<Link
											href={selectedProposal.sourceUrl}
											target="_blank"
											rel="noopener noreferrer"
											underline="hover"
											sx={{
												display: "inline-flex",
												alignItems: "center",
												gap: 0.5,
												wordBreak: "break-all",
											}}
										>
											{selectedProposal.sourceUrl}
											<OpenInNewOutlinedIcon fontSize="inherit" />
										</Link>
									</Box>

									{selectedProposal.sourceLinks &&
										selectedProposal.sourceLinks.length > 0 && (
											<>
												<Typography variant="subtitle2" gutterBottom>
													Extracted Source Links:
												</Typography>
												<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
													{selectedProposal.sourceLinks.map((link, idx) => (
														<Chip
															key={idx}
															label={link}
															component="a"
															href={link}
															target="_blank"
															rel="noopener noreferrer"
															size="small"
															variant="outlined"
															clickable
														/>
													))}
												</Box>
											</>
										)}
								</Grid>

								{/* Right Side: Editable AI Extracted Form */}
								<Grid
									size={{ xs: 12, md: 6 }}
									sx={{
										p: { xs: 2, sm: 3 },
										overflowY: "auto",
										maxHeight: { md: "calc(90vh - 140px)" },
									}}
								>
									<Typography variant="h6" gutterBottom color="text.primary">
										Extracted AI Data (Editable)
									</Typography>
									<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
										Verify and edit the structured fields before saving or publishing.
									</Typography>

									{(selectedProposal.confidenceScore ?? 0) < 80 && (
										<Alert severity="warning" sx={{ mb: 2 }}>
											Low confidence AI extraction ({selectedProposal.confidenceScore}%).
											Please double-check dates, location, and registration links against
											the flyer context.
										</Alert>
									)}

									{selectedProposal.linkStatus === "expired" && (
										<Alert
											severity="warning"
											data-testid="expired-link-alert"
											sx={{ mb: 2 }}
											action={
												<Button
													color="inherit"
													size="small"
													variant="outlined"
													data-testid="btn-use-verified-fallback"
													disabled={!selectedProposal.fallbackRegistrationUrl}
													onClick={() => {
														if (selectedProposal.fallbackRegistrationUrl) {
															setEditForm((prev) => ({
																...prev,
																registrationLink:
																	selectedProposal.fallbackRegistrationUrl,
															}));
														}
													}}
													sx={{ whiteSpace: "nowrap", minHeight: 40 }}
												>
													Use Verified Fallback
												</Button>
											}
										>
											<Typography variant="body2" fontWeight={600}>
												Warning: Registration link is expired or broken
												{selectedProposal.linkStatusCode
													? ` (HTTP ${selectedProposal.linkStatusCode})`
													: ""}
												.
											</Typography>
											{selectedProposal.fallbackRegistrationUrl ? (
												<Typography variant="caption" display="block" sx={{ mt: 0.5 }}>
													Verified fallback: {selectedProposal.fallbackRegistrationUrl}
												</Typography>
											) : (
												<Typography
													variant="caption"
													display="block"
													sx={{ mt: 0.5, fontStyle: "italic" }}
												>
													No verified fallback URL registered for this proposal.
												</Typography>
											)}
										</Alert>
									)}

									<TextField
										label="Tournament Name"
										required
										fullWidth
										size="small"
										margin="normal"
										value={editForm.tournamentName}
										onChange={(e) =>
											setEditForm({ ...editForm, tournamentName: e.target.value })
										}
									/>

									<Grid container spacing={2} sx={{ mt: 0.5 }}>
										<Grid size={{ xs: 12, sm: 6 }}>
											<TextField
												label="Tournament Date"
												type="date"
												fullWidth
												size="small"
												slotProps={{ inputLabel: { shrink: true } }}
												value={editForm.date}
												onChange={(e) =>
													setEditForm({ ...editForm, date: e.target.value })
												}
											/>
										</Grid>
										<Grid size={{ xs: 12, sm: 6 }}>
											<TextField
												label="Registration Deadline"
												type="date"
												fullWidth
												size="small"
												slotProps={{ inputLabel: { shrink: true } }}
												value={editForm.registrationDeadline}
												onChange={(e) =>
													setEditForm({
														...editForm,
														registrationDeadline: e.target.value,
													})
												}
											/>
										</Grid>
									</Grid>

									<TextField
										label="Location / Venue"
										fullWidth
										size="small"
										margin="normal"
										value={editForm.location}
										onChange={(e) =>
											setEditForm({ ...editForm, location: e.target.value })
										}
									/>

									<TextField
										label="Entry Fee"
										placeholder="e.g. $35/event, Free"
										fullWidth
										size="small"
										margin="normal"
										value={editForm.entryFee}
										onChange={(e) =>
											setEditForm({ ...editForm, entryFee: e.target.value })
										}
									/>

									<TextField
										label="Registration Link / URL"
										fullWidth
										size="small"
										margin="normal"
										value={editForm.registrationLink}
										onChange={(e) =>
											setEditForm({
												...editForm,
												registrationLink: e.target.value,
											})
										}
									/>

									<TextField
										label="Skill Levels (comma separated)"
										placeholder="e.g. Open, Intermediate, Beginner"
										fullWidth
										size="small"
										margin="normal"
										value={editForm.skillLevels}
										onChange={(e) =>
											setEditForm({ ...editForm, skillLevels: e.target.value })
										}
									/>

									<TextField
										label="Confidence Score (0 - 100)"
										type="number"
										fullWidth
										size="small"
										margin="normal"
										slotProps={{ htmlInput: { min: 0, max: 100 } }}
										value={editForm.confidenceScore}
										onChange={(e) =>
											setEditForm({
												...editForm,
												confidenceScore: Number(e.target.value),
											})
										}
									/>
								</Grid>
							</Grid>
						</DialogContent>

						<DialogActions
							sx={{
								justifyContent: "space-between",
								flexWrap: "wrap",
								gap: 1,
								borderTop: 1,
								borderColor: "divider",
							}}
						>
							<Button
								variant="outlined"
								color="primary"
								onClick={handleSaveEdits}
								disabled={submitting}
								sx={{ minHeight: 40 }}
							>
								{submitting ? "Saving..." : "Save Edits"}
							</Button>
							<Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
								<Button
									variant="outlined"
									color="error"
									onClick={() => handleOpenRejectDialog(selectedProposal._id)}
									disabled={submitting}
									sx={{ minHeight: 40 }}
								>
									Reject
								</Button>
								<Button
									variant="contained"
									color="primary"
									onClick={() => handleApprove(selectedProposal._id)}
									disabled={submitting}
									sx={{ minHeight: 40 }}
								>
									{submitting ? "Approving..." : "Approve & Publish"}
								</Button>
							</Box>
						</DialogActions>
					</>
				)}
			</Dialog>

			{/* Rejection Reason Confirmation Dialog */}
			<Dialog
				open={rejectDialogOpen}
				onClose={() => !submitting && setRejectDialogOpen(false)}
				disableRestoreFocus
				maxWidth="sm"
				fullWidth
				aria-labelledby="reject-dialog-title"
			>
				<DialogTitle id="reject-dialog-title">Reject Tournament Proposal</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
						Optionally provide a reason for rejecting this tournament proposal.
					</Typography>
					<TextField
						fullWidth
						label="Rejection Reason (Optional)"
						placeholder="e.g. Duplicate posting, cancelled tournament, incomplete flyer info"
						value={rejectionReason}
						onChange={(e) => setRejectionReason(e.target.value)}
						multiline
						rows={3}
					/>
				</DialogContent>
				<DialogActions>
					<Button
						onClick={() => setRejectDialogOpen(false)}
						disabled={submitting}
						sx={{ minHeight: 40 }}
					>
						Cancel
					</Button>
					<Button
						variant="contained"
						color="error"
						onClick={handleConfirmReject}
						disabled={submitting}
						sx={{ minHeight: 40 }}
					>
						{submitting ? "Rejecting..." : "Confirm Rejection"}
					</Button>
				</DialogActions>
			</Dialog>

			{/* Manual Tournament Creation Dialog */}
			<Dialog
				open={manualModalOpen}
				onClose={() => !submittingManual && setManualModalOpen(false)}
				disableRestoreFocus
				maxWidth="md"
				fullWidth
				aria-labelledby="manual-entry-dialog-title"
			>
				<DialogTitle
					id="manual-entry-dialog-title"
					sx={{
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
					}}
				>
					<Typography variant="h6" component="span">
						Create Tournament (Manual Entry)
					</Typography>
					<IconButton
						aria-label="close"
						onClick={() => setManualModalOpen(false)}
						disabled={submittingManual}
					>
						<CloseOutlinedIcon fontSize="small" />
					</IconButton>
				</DialogTitle>

				<DialogContent dividers>
					<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
						Directly publish a tournament to the active listings without going through the
						web scraper.
					</Typography>

					<TextField
						label="Tournament Name"
						required
						fullWidth
						size="small"
						margin="normal"
						value={manualForm.tournamentName}
						onChange={(e) =>
							setManualForm({ ...manualForm, tournamentName: e.target.value })
						}
					/>

					<Grid container spacing={2} sx={{ mt: 0.5 }}>
						<Grid size={{ xs: 12, sm: 6 }}>
							<TextField
								label="Start Date"
								type="date"
								fullWidth
								size="small"
								slotProps={{ inputLabel: { shrink: true } }}
								value={manualForm.startDate}
								onChange={(e) =>
									setManualForm({ ...manualForm, startDate: e.target.value })
								}
							/>
						</Grid>
						<Grid size={{ xs: 12, sm: 6 }}>
							<TextField
								label="End Date"
								type="date"
								fullWidth
								size="small"
								slotProps={{ inputLabel: { shrink: true } }}
								value={manualForm.endDate}
								onChange={(e) =>
									setManualForm({ ...manualForm, endDate: e.target.value })
								}
							/>
						</Grid>
					</Grid>

					<Grid container spacing={2} sx={{ mt: 0.5 }}>
						<Grid size={{ xs: 12, sm: 6 }}>
							<TextField
								label="Location / Venue"
								fullWidth
								size="small"
								value={manualForm.eventLocation}
								onChange={(e) =>
									setManualForm({ ...manualForm, eventLocation: e.target.value })
								}
							/>
						</Grid>
						<Grid size={{ xs: 12, sm: 6 }}>
							<TextField
								label="Entry Fee"
								placeholder="e.g. $25/event"
								fullWidth
								size="small"
								value={manualForm.entryFee}
								onChange={(e) =>
									setManualForm({ ...manualForm, entryFee: e.target.value })
								}
							/>
						</Grid>
					</Grid>

					<TextField
						label="Registration Link / URL"
						fullWidth
						size="small"
						margin="normal"
						value={manualForm.registrationUrl}
						onChange={(e) =>
							setManualForm({ ...manualForm, registrationUrl: e.target.value })
						}
					/>

					<TextField
						label="Registration Deadline"
						type="date"
						fullWidth
						size="small"
						margin="normal"
						slotProps={{ inputLabel: { shrink: true } }}
						value={manualForm.registrationDeadline}
						onChange={(e) =>
							setManualForm({
								...manualForm,
								registrationDeadline: e.target.value,
							})
						}
					/>

					<TextField
						label="Flyer Image URL"
						placeholder="https://..."
						fullWidth
						size="small"
						margin="normal"
						value={manualForm.flyerImageUrl}
						onChange={(e) =>
							setManualForm({ ...manualForm, flyerImageUrl: e.target.value })
						}
					/>

					<TextField
						label="Skill Levels (comma separated)"
						placeholder="e.g. Open, Intermediate, Beginner"
						fullWidth
						size="small"
						margin="normal"
						value={manualForm.skillLevels}
						onChange={(e) =>
							setManualForm({ ...manualForm, skillLevels: e.target.value })
						}
					/>

					<TextField
						label="Description / Caption Notes"
						multiline
						rows={3}
						fullWidth
						size="small"
						margin="normal"
						value={manualForm.originalCaption}
						onChange={(e) =>
							setManualForm({
								...manualForm,
								originalCaption: e.target.value,
							})
						}
					/>
				</DialogContent>

				<DialogActions>
					<Button
						onClick={() => setManualModalOpen(false)}
						disabled={submittingManual}
						sx={{ minHeight: 40 }}
					>
						Cancel
					</Button>
					<Button
						variant="contained"
						color="primary"
						onClick={handleCreateManualTournament}
						disabled={submittingManual}
						sx={{ minHeight: 40 }}
					>
						{submittingManual ? "Creating..." : "Create Tournament"}
					</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}
