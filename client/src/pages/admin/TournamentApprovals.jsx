import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	Box,
	Button,
	Card,
	Chip,
	CircularProgress,
	Tab,
	Tabs,
	Typography,
} from "@mui/material";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import RestartAltOutlinedIcon from "@mui/icons-material/RestartAltOutlined";
import TravelExploreOutlinedIcon from "@mui/icons-material/TravelExploreOutlined";
import { toast } from "react-hot-toast";
import ConfirmDialog from "../../components/admin/ConfirmDialog";
import { ADMIN_CHANGED_EVENT } from "../../components/admin/adminActions";
import PageHeader from "../../components/layout/PageHeader";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import DiscoveryQueuePanel from "./DiscoveryQueuePanel";
import ManualTournamentDialog from "./ManualTournamentDialog";
import PendingProposalsList from "./PendingProposalsList";
import ProposalReviewDialog from "./ProposalReviewDialog";
import {
	buildBulkApproveConfirm,
	dateInputToIso,
	formatDateForInput,
	getErrorMessage,
	getProposalDateStatus,
	parseApiResponse,
} from "./tournamentApprovalUtils";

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

const initialEditForm = {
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
};

export default function TournamentApprovals() {
	const [proposals, setProposals] = useState([]);
	const [selectedIds, setSelectedIds] = useState([]);
	const [loading, setLoading] = useState(true);
	const [proposalsLoaded, setProposalsLoaded] = useState(false);
	const [proposalsError, setProposalsError] = useState("");
	const [selectedProposal, setSelectedProposal] = useState(null);
	const [submitting, setSubmitting] = useState(false);
	const [editForm, setEditForm] = useState(initialEditForm);

	const [manualModalOpen, setManualModalOpen] = useState(false);
	const [manualForm, setManualForm] = useState(initialManualForm);
	const [submittingManual, setSubmittingManual] = useState(false);

	const [hunting, setHunting] = useState(false);
	const [currentTab, setCurrentTab] = useState(0);
	const [discoveryItems, setDiscoveryItems] = useState([]);
	const [discoveryTotal, setDiscoveryTotal] = useState(0);
	const [discoveryLoading, setDiscoveryLoading] = useState(false);
	const [discoveryLoaded, setDiscoveryLoaded] = useState(false);
	const [discoveryError, setDiscoveryError] = useState("");
	const [discoveryStatusFilter, setDiscoveryStatusFilter] = useState("");
	const [processingQueue, setProcessingQueue] = useState(false);
	const [wiping, setWiping] = useState(false);
	const [confirmRequest, setConfirmRequest] = useState(null);

	const fetchProposals = useCallback(async () => {
		try {
			setLoading(true);
			setProposalsError("");
			const res = await apiFetch("/api/admin/tournaments/proposed");
			const data = await parseApiResponse(res, "Could not load waiting tournaments.");
			setProposals(Array.isArray(data) ? data : []);
			setSelectedIds([]);
			setProposalsLoaded(true);
		} catch (err) {
			const message = getErrorMessage(err, "Could not load waiting tournaments.");
			setProposalsError(message);
			toast.error(message);
		} finally {
			setLoading(false);
		}
	}, []);

	const fetchDiscoveryQueue = useCallback(async () => {
		try {
			setDiscoveryLoading(true);
			setDiscoveryError("");
			const query = discoveryStatusFilter
				? `?status=${encodeURIComponent(discoveryStatusFilter)}`
				: "";
			const res = await apiFetch(`/api/admin/tournaments/discovery-queue${query}`);
			const data = await parseApiResponse(res, "Could not load the Found online list.");
			setDiscoveryItems(Array.isArray(data?.items) ? data.items : []);
			setDiscoveryTotal(data?.totalCount || 0);
			setDiscoveryLoaded(true);
		} catch (err) {
			const message = getErrorMessage(err, "Could not load the Found online list.");
			setDiscoveryError(message);
			toast.error(message);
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
				toast.success("Finished checking online sources. Lists updated.");
			} else if (payload?.error) {
				toast.error(`Search finished with an issue: ${payload.error}`);
			}
			fetchProposals();
			fetchDiscoveryQueue();
		};

		socket.on("hunterComplete", onHunterComplete);
		return () => {
			socket.off("hunterComplete", onHunterComplete);
		};
	}, [fetchProposals, fetchDiscoveryQueue]);

	const handleToggleSelect = (id) => {
		setSelectedIds((prev) =>
			prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
		);
	};

	const handleToggleSelectAll = (checked) => {
		setSelectedIds(checked ? proposals.map((p) => p._id) : []);
	};

	const handleRunHunter = async () => {
		if (hunting) return;
		try {
			setHunting(true);
			const res = await apiFetch("/api/admin/tournaments/discovery-queue/run-hunt", {
				method: "POST",
			});
			const data = await parseApiResponse(res, "Could not search online sources.");
			const summary = data?.result?.summary;
			const msg = summary
				? `Search complete: ${summary.addedToQueue} found online, ${summary.newProposalsCreated} ready for review.`
				: data?.message || "Searching online sources in the background.";
			toast.success(msg);
			await fetchProposals();
			if (currentTab === 1) {
				await fetchDiscoveryQueue();
			}
		} catch (err) {
			toast.error(getErrorMessage(err, "Could not search online sources."));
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
			const data = await parseApiResponse(res, "Could not check the next batch.");
			const processed = data?.result?.processedCount ?? 0;
			const proposalsCreated = data?.result?.proposalsCreated ?? 0;
			const msg = data?.result
				? `Checked ${processed} web pages (${proposalsCreated} ready for review).`
				: data?.message || "Finished checking batch.";
			toast.success(msg);
			await fetchDiscoveryQueue();
			await fetchProposals();
		} catch (err) {
			toast.error(getErrorMessage(err, "Could not check the next batch."));
		} finally {
			setProcessingQueue(false);
		}
	};

	const handleWipeAndRestart = () => {
		setConfirmRequest({
			title: "Reset tournament lists?",
			body: "This erases all waiting tournament proposals, clears the Found online list, and removes pre-2026 or invalid entries from the public tournament list. Valid upcoming public tournaments stay published. This cannot be undone.",
			confirmLabel: "Reset lists",
			busyLabel: "Resetting…",
			confirmColor: "error",
			run: async () => {
				try {
					setWiping(true);
					const res = await apiFetch("/api/admin/tournaments/wipe-and-restart", {
						method: "POST",
					});
					const data = await parseApiResponse(res, "Could not reset tournament lists.");
					const result = data?.result;
					const msg = result
						? `Lists reset: cleared ${result.clearedDiscoveryQueue} found online, ${result.clearedProposedTournaments} waiting, removed ${result.purgedTournaments} old or invalid.`
						: data?.message || "Tournament lists reset.";
					toast.success(msg);
					window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
					await fetchProposals();
					if (currentTab === 1) {
						await fetchDiscoveryQueue();
					}
				} finally {
					setWiping(false);
				}
			},
		});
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

	const handleSaveEdits = async ({ throwOnError = false } = {}) => {
		if (!selectedProposal) return false;
		if (!editForm.tournamentName.trim()) {
			const msg = "Tournament name cannot be empty.";
			toast.error(msg);
			if (throwOnError) throw new Error(msg);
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
				// null clears a date; undefined would leave the old one.
				date: dateInputToIso(editForm.date) ?? null,
				registrationDeadline: dateInputToIso(editForm.registrationDeadline) ?? null,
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
			const data = await parseApiResponse(res, "Could not save your changes.");
			toast.success(data?.message || "Tournament details saved.");

			const updated = data?.proposedTournament || {
				...selectedProposal,
				...payload,
			};
			setSelectedProposal(updated);
			setProposals((prev) =>
				prev.map((p) => (p._id === selectedProposal._id ? { ...p, ...updated } : p))
			);
			return true;
		} catch (err) {
			const message = getErrorMessage(err, "Could not save your changes.");
			toast.error(message);
			if (throwOnError) throw new Error(message, { cause: err });
			return false;
		} finally {
			setSubmitting(false);
		}
	};

	const executeSingleApprove = async (targetId, isFromReview, { throwOnError = false } = {}) => {
		if (isFromReview) {
			const saved = await handleSaveEdits({ throwOnError });
			if (!saved) return;
		}

		try {
			setSubmitting(true);
			const res = await apiFetch(`/api/admin/tournaments/approve/${targetId}`, {
				method: "POST",
			});
			const data = await parseApiResponse(res, "Could not approve this tournament.");
			toast.success(data?.message || "Tournament approved and published.");
			setProposals((prev) => prev.filter((p) => p._id !== targetId));
			setSelectedIds((prev) => prev.filter((item) => item !== targetId));
			if (selectedProposal && selectedProposal._id === targetId) {
				setSelectedProposal(null);
			}
			window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
		} catch (err) {
			const message = getErrorMessage(err, "Could not approve this tournament.");
			toast.error(message);
			if (throwOnError) throw new Error(message, { cause: err });
		} finally {
			setSubmitting(false);
		}
	};

	const handleApprove = (id) => {
		const targetId = id || selectedProposal?._id;
		if (!targetId) return;

		const isFromReview = Boolean(selectedProposal && selectedProposal._id === targetId);
		if (isFromReview && !editForm.tournamentName.trim()) {
			toast.error("Tournament name cannot be empty.");
			return;
		}

		const proposal = proposals.find((p) => p._id === targetId) || selectedProposal;
		const dateStatus = getProposalDateStatus(isFromReview ? editForm.date : proposal?.date);

		if (dateStatus === "upcoming") {
			executeSingleApprove(targetId, isFromReview);
			return;
		}

		setConfirmRequest({
			title:
				dateStatus === "past"
					? "Publish past tournament?"
					: "Publish tournament without a date?",
			body:
				dateStatus === "past"
					? "This tournament is already over. Are you sure you want to publish it to the public tournament list?"
					: "This tournament has no date yet. Are you sure you want to publish it without a date?",
			confirmLabel: "Publish anyway",
			busyLabel: "Publishing…",
			confirmColor: "warning",
			run: () => executeSingleApprove(targetId, isFromReview, { throwOnError: true }),
		});
	};

	const handleBulkApprove = () => {
		if (selectedIds.length === 0) return;
		const selectedProposals = proposals.filter((p) => selectedIds.includes(p._id));
		const confirmMeta = buildBulkApproveConfirm(selectedProposals);

		setConfirmRequest({
			title: confirmMeta.title,
			body: confirmMeta.body,
			confirmLabel: confirmMeta.confirmLabel,
			busyLabel: "Approving…",
			confirmColor: confirmMeta.confirmColor,
			run: async () => {
				try {
					setSubmitting(true);
					const results = await Promise.allSettled(
						selectedIds.map(async (id) => {
							const res = await apiFetch(`/api/admin/tournaments/approve/${id}`, {
								method: "POST",
							});
							return parseApiResponse(res, "Could not approve all selected tournaments.");
						})
					);
					const failed = results.filter((r) => r.status === "rejected");
					if (failed.length > 0) {
						// The dialog closes: what failed is still in the list, to select again.
						toast.error(`${failed.length} of ${results.length} didn't work: ${getErrorMessage(failed[0].reason, "please try again.")}`);
						return;
					}
					toast.success(
						`${selectedIds.length} ${selectedIds.length === 1 ? "tournament" : "tournaments"} approved and published.`
					);
				} finally {
					setSubmitting(false);
					// Even when one failed, the others went through.
					window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
					await fetchProposals();
				}
			},
		});
	};

	const handleOpenRejectDialog = (id) => {
		const targetId = id || selectedProposal?._id;
		if (!targetId) return;

		setConfirmRequest({
			title: "Reject this tournament?",
			body: "It will be removed from the waiting list.",
			confirmLabel: "Reject",
			busyLabel: "Rejecting…",
			confirmColor: "error",
			reasonLabel: "Reason for rejecting (optional)",
			run: async (reason) => {
				try {
					setSubmitting(true);
					const payload = reason ? { reason } : {};
					const res = await apiFetch(`/api/admin/tournaments/reject/${targetId}`, {
						method: "POST",
						body: JSON.stringify(payload),
					});
					const data = await parseApiResponse(res, "Could not reject this tournament.");
					toast.success(data?.message || "Tournament removed from waiting list.");
					setProposals((prev) => prev.filter((p) => p._id !== targetId));
					setSelectedIds((prev) => prev.filter((item) => item !== targetId));
					if (selectedProposal && selectedProposal._id === targetId) {
						setSelectedProposal(null);
					}
					window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
				} finally {
					setSubmitting(false);
				}
			},
		});
	};

	const handleBulkReject = () => {
		if (selectedIds.length === 0) return;

		setConfirmRequest({
			title: "Reject selected tournaments?",
			body: `${selectedIds.length} ${selectedIds.length === 1 ? "tournament" : "tournaments"} will be removed from the waiting list.`,
			confirmLabel: `Reject ${selectedIds.length}`,
			busyLabel: "Rejecting…",
			confirmColor: "error",
			run: async () => {
				try {
					setSubmitting(true);
					const results = await Promise.allSettled(
						selectedIds.map(async (id) => {
							const res = await apiFetch(`/api/admin/tournaments/reject/${id}`, {
								method: "POST",
							});
							return parseApiResponse(res, "Could not reject all selected tournaments.");
						})
					);
					const failed = results.filter((r) => r.status === "rejected");
					if (failed.length > 0) {
						// The dialog closes: what failed is still in the list, to select again.
						toast.error(`${failed.length} of ${results.length} didn't work: ${getErrorMessage(failed[0].reason, "please try again.")}`);
						return;
					}
					toast.success(
						`${selectedIds.length} ${selectedIds.length === 1 ? "tournament" : "tournaments"} rejected.`
					);
				} finally {
					setSubmitting(false);
					// Even when one failed, the others went through.
					window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
					await fetchProposals();
				}
			},
		});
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
				startDate: dateInputToIso(manualForm.startDate),
				endDate: dateInputToIso(manualForm.endDate),
				registrationDeadline: dateInputToIso(manualForm.registrationDeadline),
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
			const data = await parseApiResponse(res, "Could not add this tournament.");
			toast.success(data?.message || "Tournament added to the public list.");
			window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
			setManualModalOpen(false);
			setManualForm(initialManualForm);
		} catch (err) {
			toast.error(getErrorMessage(err, "Could not add this tournament."));
		} finally {
			setSubmittingManual(false);
		}
	};

	return (
		<Box>
			<Button
				component={RouterLink}
				to="/admin"
				startIcon={<ArrowBackIcon />}
				color="inherit"
				sx={{ display: { xs: "inline-flex", md: "none" }, minHeight: 44, ml: -1, mb: 0.5 }}
			>
				Admin
			</Button>

			<PageHeader
				title="Tournament approvals"
				subtitle="Check tournaments found online before publishing them to the site."
				actions={
					<>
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
							sx={{ minHeight: { xs: 44, md: 40 } }}
						>
							{hunting ? "Searching…" : "Find new tournaments"}
						</Button>
						<Button
							variant="outlined"
							startIcon={<AddOutlinedIcon />}
							onClick={() => setManualModalOpen(true)}
							sx={{ minHeight: { xs: 44, md: 40 } }}
						>
							Add tournament
						</Button>
						<Button
							variant="outlined"
							startIcon={<RefreshOutlinedIcon />}
							onClick={currentTab === 0 ? fetchProposals : fetchDiscoveryQueue}
							disabled={loading || discoveryLoading}
							sx={{ minHeight: { xs: 44, md: 40 } }}
						>
							Refresh
						</Button>
					</>
				}
			/>

			<Card sx={{ mx: { xs: -2, sm: -3, md: 0 }, borderRadius: { xs: 0, md: 1 }, overflow: "hidden" }}>
				<Tabs
					value={currentTab}
					onChange={(_, val) => setCurrentTab(val)}
					aria-label="Tournament approval views"
					variant="scrollable"
					scrollButtons="auto"
					sx={{ borderBottom: 1, borderColor: "divider", px: 1 }}
				>
					<Tab
						id="tournament-approvals-tab-0"
						aria-controls="tournament-approvals-panel-0"
						label={
							<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
								<span>Waiting for review</span>
								{proposals.length > 0 && (
									<Chip label={proposals.length} size="small" color="primary" />
								)}
							</Box>
						}
					/>
					<Tab
						id="tournament-approvals-tab-1"
						aria-controls="tournament-approvals-panel-1"
						label={
							<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
								<span>Found online</span>
								{discoveryTotal > 0 && (
									<Chip label={discoveryTotal} size="small" variant="outlined" />
								)}
							</Box>
						}
					/>
				</Tabs>

				{currentTab === 0 && (
					<Box
						role="tabpanel"
						id="tournament-approvals-panel-0"
						aria-labelledby="tournament-approvals-tab-0"
					>
						<PendingProposalsList
							proposals={proposals}
							loading={loading}
							loaded={proposalsLoaded}
							error={proposalsError}
							selectedIds={selectedIds}
							submitting={submitting}
							discoveryTotal={discoveryTotal}
							hunting={hunting}
							onToggleSelect={handleToggleSelect}
							onToggleSelectAll={handleToggleSelectAll}
							onReview={handleOpenReview}
							onApprove={handleApprove}
							onReject={handleOpenRejectDialog}
							onBulkApprove={handleBulkApprove}
							onBulkReject={handleBulkReject}
							onClearSelection={() => setSelectedIds([])}
							onRunHunter={handleRunHunter}
							onRefresh={fetchProposals}
							onOpenDiscovery={() => setCurrentTab(1)}
						/>
					</Box>
				)}

				{currentTab === 1 && (
					<Box
						role="tabpanel"
						id="tournament-approvals-panel-1"
						aria-labelledby="tournament-approvals-tab-1"
					>
						<DiscoveryQueuePanel
							items={discoveryItems}
							loading={discoveryLoading}
							loaded={discoveryLoaded}
							error={discoveryError}
							statusFilter={discoveryStatusFilter}
							processingQueue={processingQueue}
							hunting={hunting}
							onStatusFilterChange={setDiscoveryStatusFilter}
							onProcessBatch={handleProcessQueueBatch}
							onRunHunter={handleRunHunter}
							onRefresh={fetchDiscoveryQueue}
						/>
					</Box>
				)}
			</Card>

			<Box
				component="section"
				aria-labelledby="reset-lists-heading"
				sx={{
					mt: 4,
					pt: 3,
					borderTop: 1,
					borderColor: "divider",
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 2,
				}}
			>
				<Box sx={{ maxWidth: 680 }}>
					<Typography id="reset-lists-heading" variant="subtitle1" fontWeight={600}>
						Reset tournament lists
					</Typography>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
						Clears waiting tournament proposals, clears the Found online list, and removes old
						(pre-2026) or invalid entries from the live tournament list.
					</Typography>
				</Box>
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
					sx={{ minHeight: { xs: 44, md: 40 } }}
				>
					{wiping ? "Resetting…" : "Reset tournament lists"}
				</Button>
			</Box>

			<ProposalReviewDialog
				proposal={selectedProposal}
				editForm={editForm}
				setEditForm={setEditForm}
				submitting={submitting}
				onClose={handleCloseReview}
				onSave={() => handleSaveEdits()}
				onApprove={handleApprove}
				onReject={handleOpenRejectDialog}
			/>

			<ManualTournamentDialog
				open={manualModalOpen}
				form={manualForm}
				setForm={setManualForm}
				submitting={submittingManual}
				onClose={() => !submittingManual && setManualModalOpen(false)}
				onSubmit={handleCreateManualTournament}
			/>

			<ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
		</Box>
	);
}
