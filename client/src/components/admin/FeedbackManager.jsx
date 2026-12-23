// client/src/components/admin/FeedbackManager.jsx
import { useState, useEffect, useRef } from "react";
import {
	Box,
	Button,
	Chip,
	Dialog,
	Divider,
	IconButton,
	Paper,
	Tooltip,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import toast from "react-hot-toast";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";
import { SearchBox } from "./AdminList";
import FeedbackList from "./FeedbackList";
import FeedbackDetails from "./FeedbackDetails";
import { KINDS, PAGE_SIZE, STATUS_CONFIG, STATUS_ORDER, TYPE_CONFIG } from "./FeedbackMeta";
import BackToClose from "../BackToClose";

// The report after the given one (or before it, at the end of the list).
const neighbourOf = (ids, id) => {
	const at = ids.indexOf(id);
	return at < 0 ? null : ids[at + 1] || ids[at - 1] || null;
};

export default function FeedbackManager({ kind = "feedback", reloadKey = 0, promptDelete, onChanged }) {
	const types = KINDS[kind] || KINDS.feedback;
	const scope = types.join(",");
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("lg"));
	const phoneRef = useRef(phone);

	const [statusFilter, setStatusFilter] = useState("pending");
	const [typeFilter, setTypeFilter] = useState("all");
	const [searchQuery, setSearchQuery] = useState("");
	const [searchResetKey, setSearchResetKey] = useState(0);
	const filterKey = `${kind}|${statusFilter}|${typeFilter}|${searchQuery}`;
	const [place, setPlace] = useState({ key: filterKey, page: 1 });
	const [refreshVersion, setRefreshVersion] = useState(0);

	if (place.key !== filterKey) setPlace({ key: filterKey, page: 1 });
	const page = place.key === filterKey ? place.page : 1;
	const setPage = (next) => setPlace({ key: filterKey, page: next });

	const [listData, setListData] = useState(null);
	const [counts, setCounts] = useState(null);
	const [listLoading, setListLoading] = useState(true);
	const [listError, setListError] = useState("");

	const [selectedId, setSelectedId] = useState(null);
	const closeDetails = () => setSelectedId(null);
	const [detailVersion, setDetailVersion] = useState(0);
	const [detailState, setDetailState] = useState({ id: null, report: null, loading: false, error: "" });

	// Unsaved notes keyed by report ID so background list refreshes never wipe them.
	const [draftNotes, setDraftNotes] = useState({});
	const [savingNotes, setSavingNotes] = useState(false);
	const [updatingStatus, setUpdatingStatus] = useState(false);

	const loadedRef = useRef({ ids: [], url: "", reloadKey });


	useEffect(() => {
		phoneRef.current = phone;
	}, [phone]);

	const activeType = types.length > 1 && typeFilter !== "all" ? typeFilter : scope;
	const params = new URLSearchParams({
		page: String(page),
		limit: String(PAGE_SIZE),
		type: activeType,
		scope,
	});
	if (statusFilter !== "all") params.set("status", statusFilter);
	if (searchQuery) params.set("q", searchQuery);
	const listUrl = `/api/feedback/admin?${params.toString()}`;

	const refreshList = () => setRefreshVersion((v) => v + 1);
	const refreshAll = () => {
		refreshList();
		setDetailVersion((v) => v + 1);
	};

	const selectStatus = (next) => {
		if (next === statusFilter) return;
		setStatusFilter(next);
	};

	const selectType = (next) => {
		if (next === typeFilter) return;
		setTypeFilter(next);
	};

	const hasActiveFilters = statusFilter !== "pending" || typeFilter !== "all" || Boolean(searchQuery);

	const resetFilters = () => {
		setStatusFilter("pending");
		setTypeFilter("all");
		setSearchQuery("");
		setSearchResetKey((k) => k + 1);
	};

	// Fetch paged inbox list. Slow old responses are ignored via the cleanup flag.
	useEffect(() => {
		let current = true;
		const load = async () => {
			setListLoading(true);
			setListError("");
			try {
				const res = await apiFetch(listUrl);
				if (!res?.ok) throw new Error("Failed to load reports.");
				const data = await res.json();
				if (!Array.isArray(data?.feedback)) throw new Error("Unexpected response.");
				if (!current) return;

				const nextTotal = typeof data.total === "number" ? data.total : data.feedback.length;
				const lastPage = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
				if (page > lastPage) {
					setPlace({ key: filterKey, page: lastPage });
					return;
				}

				const before = loadedRef.current;
				const ids = data.feedback.map((item) => item._id);
				loadedRef.current = { ids, url: listUrl, reloadKey };

				setListData({
					feedback: data.feedback,
					total: nextTotal,
					url: listUrl,
				});
				if (data.counts) setCounts(data.counts);

				setSelectedId((prev) => {
					if (prev && ids.includes(prev)) return prev;
					const first = phoneRef.current ? null : ids[0] || null;
					// A new page or filter starts at its first report.
					if (!prev || before.url !== listUrl) return first;
					// This admin deleted it.
					if (before.reloadKey !== reloadKey) {
						return phoneRef.current ? null : neighbourOf(before.ids, prev) || first;
					}
					// A background refresh never closes the report being read.
					return prev;
				});
			} catch {
				if (current) setListError("Could not load the reports.");
			} finally {
				if (current) setListLoading(false);
			}
		};
		load();
		return () => {
			current = false;
		};
	}, [listUrl, filterKey, page, reloadKey, refreshVersion]);

	// Fetch full report details (with images and populated user) for the selected row.
	useEffect(() => {
		if (!selectedId) return;
		let current = true;
		const loadDetail = async () => {
			setDetailState((prev) => ({
				id: selectedId,
				report: prev.id === selectedId ? prev.report : null,
				loading: true,
				error: "",
			}));
			try {
				const res = await apiFetch(`/api/feedback/admin/${selectedId}`);
				if (!res?.ok) throw new Error("Failed to load report details.");
				const data = await res.json();
				const report = data?.feedback || data;
				if (!report?._id) throw new Error("Unexpected response.");
				if (!current) return;
				setDetailState({ id: selectedId, report, loading: false, error: "" });
			} catch (err) {
				if (!current) return;
				const message = err?.status === 404
					? "This report could not be found."
					: "Could not load report details.";
				setDetailState((prev) => ({
					id: selectedId,
					report: prev.id === selectedId ? prev.report : null,
					loading: false,
					error: message,
				}));
			}
		};
		loadDetail();
		return () => {
			current = false;
		};
	}, [selectedId, detailVersion]);

	// Real-time socket updates (payloads have the list-row shape, without raw images).
	useEffect(() => {
		const handleCreated = (item) => {
			if (!item || !types.includes(item.type)) return;
			setRefreshVersion((v) => v + 1);
			onChanged?.();
			toast("New report submitted.");
		};

		const handleUpdated = (item) => {
			if (!item?._id) return;
			setListData((prev) =>
				prev
					? {
							...prev,
							feedback: prev.feedback.map((f) => (f._id === item._id ? { ...f, ...item } : f)),
						}
					: prev
			);
			setDetailState((prev) => {
				if (!prev.report || prev.report._id !== item._id) return prev;
				return {
					...prev,
					report: {
						...prev.report,
						...item,
						// Keep already-loaded images and populated user object intact.
						images: prev.report.images,
						user: prev.report.user && typeof prev.report.user === "object" ? prev.report.user : item.user,
					},
				};
			});
			if (types.includes(item.type)) {
				setRefreshVersion((v) => v + 1);
			}
		};

		const handleDeleted = (deletedId) => {
			setListData((prev) =>
				prev
					? {
							...prev,
							feedback: prev.feedback.filter((f) => f._id !== deletedId),
						}
					: prev
			);
			const next = phoneRef.current ? null : neighbourOf(loadedRef.current.ids, deletedId);
			setSelectedId((prev) => (prev === deletedId ? next : prev));
			setRefreshVersion((v) => v + 1);
			onChanged?.();
		};

		socket.on("feedbackCreated", handleCreated);
		socket.on("feedbackUpdated", handleUpdated);
		socket.on("feedbackDeleted", handleDeleted);

		return () => {
			socket.off("feedbackCreated", handleCreated);
			socket.off("feedbackUpdated", handleUpdated);
			socket.off("feedbackDeleted", handleDeleted);
		};
	}, [types, onChanged]);

	const handleStatusChange = async (id, newStatus) => {
		setUpdatingStatus(true);
		// A note being typed is saved along with the decision.
		const draft = draftNotes[id];
		try {
			const res = await apiFetch(`/api/feedback/admin/${id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: newStatus, ...(draft !== undefined && { adminNotes: draft }) }),
			});
			if (!res?.ok) throw new Error("Failed to update status.");

			if (draft !== undefined) {
				setDraftNotes((prev) => {
					if (prev[id] !== draft) return prev;
					const next = { ...prev };
					delete next[id];
					return next;
				});
			}

			const leavesFilter = statusFilter !== "all" && newStatus !== statusFilter;
			if (leavesFilter) {
				const currentItems = listData?.feedback || [];
				const idx = currentItems.findIndex((f) => f._id === id);
				const nextItem = idx >= 0 ? currentItems[idx + 1] || currentItems[idx - 1] || null : null;
				const nextId = nextItem?._id || null;

				setListData((prev) =>
					prev
						? {
								...prev,
								feedback: prev.feedback.filter((f) => f._id !== id),
								total: Math.max(0, prev.total - 1),
							}
						: prev
				);
				// Only if it is still the open one.
				setSelectedId((prev) => (prev === id ? nextId : prev));
			} else {
				setListData((prev) =>
					prev
						? {
								...prev,
								feedback: prev.feedback.map((f) => (f._id === id ? { ...f, status: newStatus } : f)),
							}
						: prev
				);
				setDetailState((prev) =>
					prev.report && prev.report._id === id
						? { ...prev, report: { ...prev.report, status: newStatus, ...(draft !== undefined && { adminNotes: draft }) } }
						: prev
				);
			}

			toast.success(`Status updated to ${STATUS_CONFIG[newStatus]?.label || newStatus}`);
			refreshList();
			onChanged?.();
		} catch (err) {
			toast.error(err?.message || "Could not update status.");
		} finally {
			setUpdatingStatus(false);
		}
	};

	const handleSaveNotes = async () => {
		if (!selectedId) return;
		const id = selectedId;
		const value = Object.prototype.hasOwnProperty.call(draftNotes, id)
			? draftNotes[id]
			: detailState.report?.adminNotes ?? "";

		setSavingNotes(true);
		try {
			const res = await apiFetch(`/api/feedback/admin/${id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ adminNotes: value }),
			});
			if (!res?.ok) throw new Error("Failed to save admin notes.");
			const data = await res.json();
			const savedNotes = data?.feedback?.adminNotes ?? value;

			setDetailState((prev) =>
				prev.report && prev.report._id === id
					? { ...prev, report: { ...prev.report, adminNotes: savedNotes } }
					: prev
			);
			setListData((prev) =>
				prev
					? {
							...prev,
							feedback: prev.feedback.map((f) => (f._id === id ? { ...f, adminNotes: savedNotes } : f)),
						}
					: prev
			);
			setDraftNotes((prev) => {
				if (prev[id] !== value) return prev;
				const next = { ...prev };
				delete next[id];
				return next;
			});
			toast.success("Admin notes saved.");
		} catch (err) {
			toast.error(err?.message || "Failed to save notes.");
		} finally {
			setSavingNotes(false);
		}
	};

	const stale = Boolean(listData) && listData.url !== listUrl;
	const shownList = listData && !(stale && listError) ? listData : null;
	const items = shownList?.feedback || [];
	const total = shownList?.total || 0;
	const loaded = Boolean(shownList);

	const activeReport = selectedId && detailState.id === selectedId ? detailState.report : null;
	const detailLoading = Boolean(selectedId) && (detailState.id !== selectedId || detailState.loading);
	const detailError = selectedId && detailState.id === selectedId ? detailState.error : "";

	const savedNotes = activeReport?.adminNotes ?? "";
	const hasDraft = Boolean(selectedId) && Object.prototype.hasOwnProperty.call(draftNotes, selectedId);
	const notesValue = hasDraft ? draftNotes[selectedId] : savedNotes;
	const hasUnsavedNotes = hasDraft && draftNotes[selectedId] !== savedNotes;

	const emptyTitle = searchQuery || typeFilter !== "all"
		? "No matching reports"
		: statusFilter === "all"
			? "No reports yet"
			: `No ${STATUS_CONFIG[statusFilter]?.label.toLowerCase() || ""} reports`;
	const emptyDescription = searchQuery || typeFilter !== "all"
		? "Try a different search or filter."
		: statusFilter === "pending"
			? "You're all caught up."
			: "Nothing in this view right now.";
	const emptyActionLabel = searchQuery || typeFilter !== "all"
		? "Reset filters"
		: statusFilter !== "all" && (counts?.total || 0) > 0
			? "Show all reports"
			: undefined;
	const handleEmptyAction = searchQuery || typeFilter !== "all"
		? resetFilters
		: statusFilter !== "all" && (counts?.total || 0) > 0
			? () => selectStatus("all")
			: undefined;

	const hideStaleDetails = Boolean(listError) && (!loaded || stale);
	const effectiveSelectedId = hideStaleDetails ? null : selectedId;

	const detailsNode = (
		<FeedbackDetails
			selectedId={effectiveSelectedId}
			report={hideStaleDetails ? null : activeReport}
			loading={hideStaleDetails ? false : detailLoading}
			error={hideStaleDetails ? "" : detailError}
			onRetry={() => setDetailVersion((v) => v + 1)}
			onClose={() => setSelectedId(null)}
			phone={phone}
			notesValue={notesValue}
			hasUnsavedNotes={hasUnsavedNotes}
			onNotesChange={(val) => {
				if (!selectedId) return;
				setDraftNotes((prev) => ({ ...prev, [selectedId]: val }));
			}}
			onSaveNotes={handleSaveNotes}
			savingNotes={savingNotes}
			onStatusChange={handleStatusChange}
			updatingStatus={updatingStatus}
			onDelete={promptDelete ? (id) => promptDelete("feedback", id) : undefined}
		/>
	);

	const listNode = (
		<FeedbackList
			items={items}
			total={total}
			loaded={loaded}
			stale={stale}
			loading={listLoading}
			error={listError}
			page={page}
			onPageChange={setPage}
			onRetry={refreshList}
			selectedId={selectedId}
			onSelect={setSelectedId}
			showType={types.length > 1}
			showStatus={statusFilter === "all"}
			phone={phone}
			label={kind === "errors" ? "Error reports" : "User feedback"}
			emptyTitle={emptyTitle}
			emptyDescription={emptyDescription}
			emptyActionLabel={emptyActionLabel}
			onEmptyAction={handleEmptyAction}
		/>
	);

	const chipSx = { minHeight: { xs: 44, md: 32 } };

	return (
		<Box>
			{/* Search & refresh */}
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
				<SearchBox
					key={searchResetKey}
					label="Search title, description, or reporter"
					onSearch={setSearchQuery}
				/>
				<Tooltip title="Refresh">
					<span>
						<IconButton
							onClick={refreshAll}
							disabled={listLoading}
							aria-label="Refresh reports"
							sx={{ minWidth: 44, minHeight: 44 }}
						>
							<RefreshOutlinedIcon fontSize="small" />
						</IconButton>
					</span>
				</Tooltip>
			</Box>

			{/* Filter chips */}
			<Box
				sx={{
					display: "flex",
					// One row that scrolls sideways on a phone.
					flexWrap: { xs: "nowrap", md: "wrap" },
					overflowX: { xs: "auto", md: "visible" },
					scrollbarWidth: "none",
					mx: { xs: -2, sm: -3, md: 0 },
					px: { xs: 2, sm: 3, md: 0 },
					alignItems: "center",
					gap: 1,
					mb: 2,
					"& > *": { flexShrink: 0 },
				}}
			>
				{STATUS_ORDER.map((s) => {
					const cfg = STATUS_CONFIG[s];
					const count = counts ? counts[cfg.countKey] ?? 0 : null;
					const isSelected = statusFilter === s;
					return (
						<Chip
							key={s}
							label={count === null ? cfg.label : `${cfg.label} (${count})`}
							size="small"
							clickable
							aria-pressed={isSelected}
							onClick={() => selectStatus(s)}
							color={isSelected ? "primary" : count > 0 ? cfg.color : "default"}
							variant={isSelected ? "filled" : "outlined"}
							sx={chipSx}
						/>
					);
				})}

				<Chip
					label={counts ? `All (${counts.total ?? 0})` : "All"}
					size="small"
					clickable
					aria-pressed={statusFilter === "all"}
					onClick={() => selectStatus("all")}
					color={statusFilter === "all" ? "primary" : "default"}
					variant={statusFilter === "all" ? "filled" : "outlined"}
					sx={chipSx}
				/>

				{types.length > 1 && (
					<>
						<Divider
							orientation="vertical"
							flexItem
							sx={{ mx: 0.5, display: { xs: "none", sm: "block" } }}
						/>
						{["all", ...types].map((t) => {
							const isSelected = typeFilter === t;
							return (
								<Chip
									key={t}
									label={t === "all" ? "All Types" : TYPE_CONFIG[t]?.label || t}
									size="small"
									clickable
									aria-pressed={isSelected}
									onClick={() => selectType(t)}
									color={isSelected ? "primary" : "default"}
									variant={isSelected ? "filled" : "outlined"}
									sx={chipSx}
								/>
							);
						})}
					</>
				)}

				{hasActiveFilters && (
					<Button
						size="small"
						variant="text"
						onClick={resetFilters}
						sx={{ ml: { sm: "auto" }, minHeight: { xs: 44, md: 32 }, whiteSpace: "nowrap" }}
					>
						Reset filters
					</Button>
				)}
			</Box>

			{/* Inbox layout: split pane on desktop, edge-to-edge list + full-screen details on phone */}
			{phone ? (
				<>
					<Box
						sx={{
							mx: { xs: -2, sm: -3, md: 0 },
							borderTop: 1,
							borderColor: "divider",
							bgcolor: "background.paper",
						}}
					>
						{listNode}
					</Box>
					<BackToClose active={Boolean(selectedId)} onClose={closeDetails} name="feedback" />
					<Dialog
						fullScreen
						open={Boolean(effectiveSelectedId)}
						onClose={() => setSelectedId(null)}
						slotProps={{ paper: { "aria-label": "Report details", sx: { borderRadius: 0 } } }}
					>
						{detailsNode}
					</Dialog>
				</>
			) : (
				<Paper
					variant="outlined"
					sx={{
						display: "grid",
						gridTemplateColumns: "minmax(300px, 380px) minmax(0, 1fr)",
						alignItems: "start",
						minHeight: 480,
						overflow: "clip",
					}}
				>
					<Box sx={{ borderRight: 1, borderColor: "divider", minHeight: 480 }}>
						{listNode}
					</Box>
					<Box key={selectedId} sx={{ minWidth: 0, position: "sticky", top: 80, maxHeight: "calc(100vh - 96px)", overflowY: "auto" }}>
						{detailsNode}
					</Box>
				</Paper>
			)}
		</Box>
	);
}
