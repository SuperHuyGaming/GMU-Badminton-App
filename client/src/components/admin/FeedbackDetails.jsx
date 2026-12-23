import { useState } from "react";
import {
	Alert,
	Box,
	Button,
	Chip,
	Divider,
	Paper,
	Skeleton,
	Stack,
	TextField,
	Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import MediaLightbox from "../MediaLightbox";
import FeedbackReply from "./FeedbackReply";
import { dateAndTime } from "./adminFormat";
import { quickActionsFor, SEVERITY_COLORS, STATUS_CONFIG, TYPE_CONFIG } from "./FeedbackMeta";
import { toSafeImageSrc } from "../../utils/safeUrl";

export default function FeedbackDetails({
	selectedId,
	report,
	loading,
	error,
	onRetry,
	onClose,
	phone,
	notesValue,
	hasUnsavedNotes,
	onNotesChange,
	onSaveNotes,
	savingNotes,
	onStatusChange,
	updatingStatus,
	onDelete,
}) {
	const [lightbox, setLightbox] = useState({ id: null, index: 0 });
	const lightboxOpen = Boolean(report?._id) && lightbox.id === report._id;

	const headerBar = phone ? (
		<Box
			sx={{
				position: "sticky",
				top: 0,
				zIndex: 2,
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				gap: 1,
				px: 1,
				pt: "calc(8px + env(safe-area-inset-top, 0px))",
				pb: 1,
				bgcolor: "background.paper",
				borderBottom: 1,
				borderColor: "divider",
			}}
		>
			<Button
				startIcon={<ArrowBackIcon />}
				color="inherit"
				onClick={onClose}
				sx={{ minHeight: 44, px: 1.5 }}
			>
				Back
			</Button>
		</Box>
	) : null;

	if (!selectedId) {
		return (
			<Box
				sx={{
					p: 4,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					minHeight: 320,
					textAlign: "center",
				}}
			>
				<Typography variant="body2" sx={{ color: "text.secondary" }}>
					Select a report to view details.
				</Typography>
			</Box>
		);
	}

	if (loading) {
		return (
			<Box>
				{headerBar}
				<Box sx={{ p: { xs: 2, md: 3 } }} role="status" aria-label="Loading report details">
					<Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
						<Skeleton variant="rounded" width={72} height={24} />
						<Skeleton variant="rounded" width={80} height={24} />
					</Stack>
					<Skeleton variant="text" width="65%" height={32} />
					<Skeleton variant="rounded" height={40} sx={{ mt: 2, mb: 3 }} />
					<Skeleton variant="rounded" height={120} sx={{ mb: 2 }} />
					<Skeleton variant="rounded" height={90} />
				</Box>
			</Box>
		);
	}

	if (error || !report) {
		return (
			<Box>
				{headerBar}
				<Box sx={{ p: { xs: 2, md: 3 } }}>
					<Alert
						severity="error"
						action={
							<Button color="inherit" size="small" onClick={onRetry} sx={{ minHeight: { xs: 44, md: 32 } }}>
								Try again
							</Button>
						}
					>
						{error || "Could not load report details."}
					</Alert>
				</Box>
			</Box>
		);
	}

	const typeCfg = TYPE_CONFIG[report.type] || TYPE_CONFIG.bug;
	const statusCfg = STATUS_CONFIG[report.status] || STATUS_CONFIG.pending;
	const quickActions = quickActionsFor(report.status);
	const reporterName = report.userName || report.user?.name || "Anonymous";
	const reporterEmail = report.userEmail || report.user?.email || "";
	const images = Array.isArray(report.images)
		? report.images.map(toSafeImageSrc).filter(Boolean)
		: [];

	return (
		<Box>
			{headerBar}
			<Box
				sx={{
					p: { xs: 2, md: 3 },
					pb: { xs: "calc(24px + env(safe-area-inset-bottom, 0px))", md: 3 },
				}}
			>
				<Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", mb: 1 }}>
					<Chip size="small" label={typeCfg.label} color={typeCfg.color} variant="outlined" />
					{report.type === "bug" && report.severity && (
						<Chip
							size="small"
							label={`Severity: ${report.severity}`}
							color={SEVERITY_COLORS[report.severity] || "info"}
						/>
					)}
					<Chip size="small" label={statusCfg.label} color={statusCfg.color} variant="outlined" />
				</Stack>

				<Typography
					variant="h6"
					component="h2"
					sx={{ color: "text.primary", fontWeight: 700, overflowWrap: "anywhere" }}
				>
					{report.title}
				</Typography>

				{/* Quick status actions + delete */}
				<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 2 }}>
					{quickActions.map((action) => (
						<Button
							key={action.status}
							size="small"
							variant={action.variant}
							color={action.color}
							disabled={updatingStatus}
							onClick={() => onStatusChange(report._id, action.status)}
							sx={{ minHeight: { xs: 44, md: 36 } }}
						>
							{action.label}
						</Button>
					))}
					{onDelete && (
						<Button
							size="small"
							variant="outlined"
							color="error"
							startIcon={<DeleteOutlineOutlinedIcon fontSize="small" />}
							onClick={() => onDelete(report._id)}
							aria-label="Delete report"
							sx={{ minHeight: { xs: 44, md: 36 }, ml: { sm: "auto" } }}
						>
							Delete
						</Button>
					)}
				</Box>

				<Divider sx={{ my: 2.5 }} />

				{/* Metadata */}
				<Stack spacing={1} sx={{ mb: 2.5 }}>
					<Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
						<Typography variant="body2" sx={{ color: "text.secondary" }}>
							Reporter
						</Typography>
						<Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600, overflowWrap: "anywhere" }}>
							{reporterName} {reporterEmail ? `(${reporterEmail})` : "(Guest)"}
						</Typography>
					</Box>
					<Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
						<Typography variant="body2" sx={{ color: "text.secondary" }}>
							Page
						</Typography>
						<Typography
							variant="body2"
							sx={{
								fontFamily: "monospace",
								color: "text.primary",
								bgcolor: "action.hover",
								px: 0.75,
								py: 0.125,
								borderRadius: 0.5,
								overflowWrap: "anywhere",
							}}
						>
							{report.pageUrl || "/"}
						</Typography>
					</Box>
					<Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
						<Typography variant="body2" sx={{ color: "text.secondary" }}>
							Submitted
						</Typography>
						<Typography variant="body2" sx={{ color: "text.primary", fontVariantNumeric: "tabular-nums" }}>
							{dateAndTime(report.createdAt)}
						</Typography>
					</Box>
				</Stack>

				{/* Description */}
				<Typography variant="overline" sx={{ color: "text.secondary", display: "block" }}>
					Description
				</Typography>
				<Paper variant="outlined" sx={{ p: 2, mt: 0.5, mb: 2.5, bgcolor: "background.default" }}>
					<Typography
						variant="body2"
						sx={{
							whiteSpace: "pre-wrap",
							overflowWrap: "anywhere",
							fontSize: { xs: 16, md: 14 },
							color: "text.primary",
						}}
					>
						{report.description}
					</Typography>
				</Paper>

				{/* Attached Pictures */}
				{images.length > 0 && (
					<Box sx={{ mb: 2.5 }}>
						<Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 1 }}>
							<PhotoCameraOutlinedIcon fontSize="small" color="action" />
							<Typography variant="overline" sx={{ color: "text.secondary" }}>
								Attached Pictures ({images.length})
							</Typography>
						</Box>
						<Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap" }}>
							{images.map((imgUrl, idx) => (
								<Box
									key={idx}
									component="button"
									type="button"
									aria-label={`Open picture ${idx + 1}`}
									onClick={() => setLightbox({ id: report._id, index: idx })}
									sx={{
										width: 84,
										height: 84,
										p: 0,
										borderRadius: 1.5,
										overflow: "hidden",
										border: 1,
										borderColor: "divider",
										bgcolor: "background.default",
										cursor: "pointer",
										"@media (hover: hover)": {
											"&:hover": { borderColor: "primary.main" },
										},
										"&:focus-visible": {
											outline: "2px solid",
											outlineColor: "primary.main",
											outlineOffset: 2,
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

				<FeedbackReply key={report._id} report={report} />

				{/* Admin Notes */}
				<Typography variant="overline" sx={{ color: "text.secondary", display: "block", mb: 0.75 }}>
					Admin Notes
				</Typography>
				<TextField
					fullWidth
					multiline
					rows={3}
					size="small"
					label="Admin notes"
					placeholder="Add internal debugging notes or resolution details…"
					value={notesValue}
					onChange={(e) => onNotesChange(e.target.value)}
					slotProps={{ htmlInput: { maxLength: 1000 } }}
					helperText={
						hasUnsavedNotes
							? `${notesValue.length}/1000 · Unsaved changes`
							: `${notesValue.length}/1000`
					}
					sx={{ "& textarea": { fontSize: { xs: 16, md: 14 } } }}
				/>
				<Button
					size="small"
					variant="outlined"
					onClick={onSaveNotes}
					disabled={savingNotes}
					sx={{ mt: 1, minHeight: { xs: 44, md: 36 } }}
				>
					{savingNotes ? "Saving…" : "Save notes"}
				</Button>
			</Box>

			{images.length > 0 && (
				<MediaLightbox
					open={lightboxOpen}
					onClose={() => setLightbox({ id: null, index: 0 })}
					images={images}
					initialIndex={lightbox.index}
					title={report.title}
					authorName={reporterName}
				/>
			)}
		</Box>
	);
}
