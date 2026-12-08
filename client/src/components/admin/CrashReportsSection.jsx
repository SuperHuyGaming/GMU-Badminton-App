import { useEffect, useState } from "react";
import {
	Alert,
	Box,
	Button,
	Chip,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Stack,
	Typography,
} from "@mui/material";
import AdminList, { SearchBox } from "./AdminList";
import useAdminList from "./useAdminList";
import { dateAndTime } from "./adminFormat";
import apiFetch from "../../utils/api";

const countFormat = new Intl.NumberFormat();

const SOURCE_LABELS = {
	render: "While showing the page",
	window: "On the page",
	promise: "Background task",
};

function formatTimesSeen(count) {
	const n = Number(count) || 0;
	return n === 1 ? "Seen 1 time" : `Seen ${countFormat.format(n)} times`;
}

const columns = [
	{ key: "message", label: "What went wrong", primary: true, render: (r) => r.message },
	{ key: "page", label: "Page", width: 200, render: (r) => r.page || "Unknown page" },
	{ key: "count", label: "Times seen", width: 140, render: (r) => formatTimesSeen(r.count) },
	{ key: "lastSeen", label: "Last seen", width: 200, render: (r) => dateAndTime(r.lastSeen) },
];

function CrashDetailDialog({ report, onClose, onUpdated }) {
	const [detail, setDetail] = useState(null);
	const [loadError, setLoadError] = useState("");
	const [attempt, setAttempt] = useState(0);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState("");

	useEffect(() => {
		let current = true;
		const load = async () => {
			setLoadError("");
			try {
				const res = await apiFetch(`/api/error-reports/admin/${report._id}`);
				if (!res.ok) throw new Error("load failed");
				const body = await res.json();
				if (current) setDetail(body);
			} catch {
				if (current) setLoadError("Could not load the crash details. Please try again.");
			}
		};
		load();
		return () => {
			current = false;
		};
	}, [report._id, attempt]);

	const shown = detail || report;
	const isResolved = shown.status === "resolved";
	const nextStatus = isResolved ? "open" : "resolved";
	const sourceLabel = SOURCE_LABELS[shown.source] || "On the page";

	const handleClose = () => {
		if (saving) return;
		onClose();
	};

	const handleToggleStatus = async () => {
		setSaving(true);
		setSaveError("");
		try {
			const res = await apiFetch(`/api/error-reports/admin/${report._id}`, {
				method: "PATCH",
				body: JSON.stringify({ status: nextStatus }),
			});
			if (!res.ok) throw new Error("Could not update this report. Please try again.");
			onUpdated();
			onClose();
		} catch (err) {
			const msg =
				err?.message && err.message !== "Failed to fetch"
					? err.message
					: "Could not update this report. Please try again.";
			setSaveError(msg);
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open onClose={handleClose} fullWidth maxWidth="md" aria-labelledby="crash-report-title">
			<DialogTitle id="crash-report-title" sx={{ overflowWrap: "anywhere" }}>
				{shown.message}
			</DialogTitle>
			<DialogContent sx={{ overscrollBehavior: "contain" }}>
				<Stack spacing={0.5} sx={{ mb: 2 }}>
					<Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
						Page: {shown.page || "Unknown page"}
					</Typography>
					<Typography variant="body2" color="text.secondary">
						{formatTimesSeen(shown.count)} · {sourceLabel}
					</Typography>
					<Typography variant="body2" color="text.secondary">
						First seen: {dateAndTime(shown.firstSeen)} · Last seen: {dateAndTime(shown.lastSeen)}
					</Typography>
				</Stack>

				{loadError ? (
					<Alert
						severity="error"
						action={
							<Button
								color="inherit"
								size="small"
								onClick={() => setAttempt((n) => n + 1)}
								sx={{ minHeight: { xs: 44, md: 32 } }}
							>
								Try again
							</Button>
						}
					>
						{loadError}
					</Alert>
				) : detail === null ? (
					<Typography variant="body2" color="text.secondary">
						Loading technical details…
					</Typography>
				) : (
					<Box>
						<Typography variant="subtitle2" sx={{ mb: 0.75 }}>
							Technical details
						</Typography>
						<Box
							component="pre"
							sx={{
								m: 0,
								p: 1.5,
								borderRadius: 1,
								border: 1,
								borderColor: "divider",
								bgcolor: "action.hover",
								fontFamily: "monospace",
								fontSize: 13,
								whiteSpace: "pre-wrap",
								overflowWrap: "anywhere",
							}}
						>
							{detail.stack || "No technical details were recorded."}
						</Box>
					</Box>
				)}

				{saveError && (
					<Alert severity="error" sx={{ mt: 2 }}>
						{saveError}
					</Alert>
				)}
			</DialogContent>
			<DialogActions>
				<Button color="inherit" disabled={saving} onClick={handleClose} sx={{ minHeight: { xs: 44, md: 40 } }}>
					Close
				</Button>
				<Button
					variant="contained"
					color={isResolved ? "primary" : "success"}
					disabled={saving}
					onClick={handleToggleStatus}
					sx={{ minHeight: { xs: 44, md: 40 } }}
				>
					{saving ? "Saving…" : isResolved ? "Reopen" : "Mark resolved"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}

export default function CrashReportsSection({ onChanged } = {}) {
	const [q, setQ] = useState("");
	const [status, setStatus] = useState("open");
	const [opened, setOpened] = useState(null);
	const list = useAdminList("/api/error-reports/admin", { q, status });

	const statusChip = (label, value) => (
		<Chip
			label={label}
			clickable
			aria-pressed={status === value}
			color={status === value ? "primary" : "default"}
			variant={status === value ? "filled" : "outlined"}
			onClick={() => setStatus(value)}
			sx={{ minHeight: { xs: 44, md: 32 } }}
		/>
	);

	return (
		<>
			<AdminList
				list={list}
				label="Crash reports"
				columns={columns}
				emptyTitle={status === "resolved" ? "No resolved crash reports" : "No open crash reports"}
				filtered={Boolean(q)}
				filters={
					<>
						<SearchBox label="Search crashes or pages" onSearch={setQ} />
						{statusChip("Open", "open")}
						{statusChip("Resolved", "resolved")}
					</>
				}
				renderActions={(r) => (
					<Button
						size="small"
						variant="outlined"
						aria-label={`Details: ${r.message}`}
						onClick={() => setOpened(r)}
						sx={{ minHeight: { xs: 44, md: 32 } }}
					>
						Details
					</Button>
				)}
			/>
			{opened && (
				<CrashDetailDialog
					key={opened._id}
					report={opened}
					onClose={() => setOpened(null)}
					onUpdated={() => {
						list.reload();
						onChanged?.();
					}}
				/>
			)}
		</>
	);
}
