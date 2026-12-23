import { useMemo } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	Alert,
	Box,
	Button,
	Checkbox,
	Chip,
	CircularProgress,
	LinearProgress,
	Link,
	Skeleton,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Tooltip,
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import ErrorOutlineOutlinedIcon from "@mui/icons-material/ErrorOutlineOutlined";
import EventBusyOutlinedIcon from "@mui/icons-material/EventBusyOutlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import OpenInNewOutlinedIcon from "@mui/icons-material/OpenInNewOutlined";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import TravelExploreOutlinedIcon from "@mui/icons-material/TravelExploreOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import EmptyState from "../../components/EmptyState";
import { useFocusAfterRemoval } from "../../utils/focusMain";
import { toSafeHttpUrl } from "../../utils/safeUrl";
import {
	extractDomain,
	formatDateOnly,
	getConfidenceMeta,
	getProposalDateStatus,
	sortProposals,
} from "./tournamentApprovalUtils";

function getConfidenceIcon(color) {
	if (color === "success") return <CheckCircleOutlinedIcon />;
	if (color === "warning") return <WarningAmberOutlinedIcon />;
	return <ErrorOutlineOutlinedIcon />;
}

export default function PendingProposalsList({
	proposals = [],
	loading = false,
	loaded = false,
	error = "",
	selectedIds = [],
	submitting = false,
	discoveryTotal = 0,
	hunting = false,
	onToggleSelect,
	onToggleSelectAll,
	onReview,
	onApprove,
	onReject,
	onBulkApprove,
	onBulkReject,
	onClearSelection,
	onRunHunter,
	onRefresh,
	onOpenDiscovery,
}) {
	const theme = useTheme();
	const rows = useMediaQuery(theme.breakpoints.down("lg"));
	const phone = useMediaQuery(theme.breakpoints.down("md"));

	useFocusAfterRemoval(proposals.length);

	const sorted = useMemo(() => sortProposals(proposals), [proposals]);
	const hasLowConfidence = useMemo(
		() => sorted.some((p) => (p.confidenceScore ?? 0) < 80),
		[sorted]
	);
	const allSelected = sorted.length > 0 && selectedIds.length === sorted.length;
	const actionMinHeight = phone ? 44 : 36;
	const emptyActionMinHeight = phone ? 44 : 40;

	if (error && sorted.length === 0) {
		return (
			<Box>
				{loaded && loading && <LinearProgress aria-label="Loading" />}
				<Alert
					severity="error"
					sx={{ m: 2 }}
					action={
						<Button
							color="inherit"
							size="small"
							onClick={onRefresh}
							sx={{ minHeight: actionMinHeight }}
						>
							Try again
						</Button>
					}
				>
					{error}
				</Alert>
			</Box>
		);
	}

	if (!loaded && loading) {
		return (
			<Box sx={{ p: 2 }} role="status" aria-label="Loading">
				{Array.from({ length: 5 }, (_, i) => (
					<Skeleton key={i} height={52} />
				))}
			</Box>
		);
	}

	if (!loaded) {
		return null;
	}

	if (sorted.length === 0) {
		return (
			<Box>
				{loading && <LinearProgress aria-label="Loading" />}
				<EmptyState
					type="no-tournaments"
					bordered={false}
					title="No tournaments waiting for review"
					description={`All found tournaments have been reviewed. Live tournaments are already visible on the public tournaments page.${
						discoveryTotal > 0
							? ` There ${discoveryTotal === 1 ? "is" : "are"} ${discoveryTotal} ${
									discoveryTotal === 1 ? "web page" : "web pages"
								} in the Found online tab.`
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
						onClick={onRunHunter}
						disabled={hunting || loading}
						sx={{ minHeight: emptyActionMinHeight }}
					>
						{hunting ? "Finding tournaments…" : "Find new tournaments"}
					</Button>
					<Button
						variant="outlined"
						startIcon={<RefreshOutlinedIcon />}
						onClick={onRefresh}
						disabled={loading}
						sx={{ minHeight: emptyActionMinHeight }}
					>
						Refresh
					</Button>
					{discoveryTotal > 0 && onOpenDiscovery && (
						<Button
							variant="outlined"
							onClick={onOpenDiscovery}
							sx={{ minHeight: emptyActionMinHeight }}
						>
							View found online ({discoveryTotal})
						</Button>
					)}
					<Button
						component={RouterLink}
						to="/tournaments"
						variant="outlined"
						sx={{ minHeight: emptyActionMinHeight }}
					>
						View public tournaments
					</Button>
				</EmptyState>
			</Box>
		);
	}

	return (
		<Box sx={{ position: "relative" }}>
			{loading && <LinearProgress aria-label="Loading" />}

			{error && (
				<Alert severity="error" sx={{ m: 2 }} action={<Button color="inherit" size="small" onClick={onRefresh} sx={{ minHeight: actionMinHeight }}>Try again</Button>}>
					{error}
				</Alert>
			)}

			{hasLowConfidence && (
				<Alert severity="warning" sx={{ m: 2 }}>
					Some entries below have low certainty (under 80% — how sure the site is that the details are
					right). Check the original post and flyer before approving them.
				</Alert>
			)}

			{(selectedIds.length > 0 || rows) && (
				<Box
					sx={{
						px: 2,
						py: 1.25,
						borderBottom: 1,
						borderColor: "divider",
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 1,
						bgcolor: selectedIds.length > 0 ? "action.selected" : "transparent",
					}}
				>
					<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
						{selectedIds.length > 0 && (
							<Typography variant="body2" fontWeight={600}>
								{selectedIds.length} selected
							</Typography>
						)}
						{rows && !allSelected && (
							<Button
								size="small"
								variant="outlined"
								onClick={() => onToggleSelectAll?.(true)}
								disabled={submitting}
								sx={{ minHeight: actionMinHeight }}
							>
								Select all
							</Button>
						)}
					</Box>
					{selectedIds.length > 0 && (
						<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
							<Button
								size="small"
								variant="contained"
								color="primary"
								onClick={onBulkApprove}
								disabled={submitting}
								sx={{ minHeight: actionMinHeight }}
							>
								Approve selected ({selectedIds.length})
							</Button>
							<Button
								size="small"
								variant="outlined"
								color="error"
								onClick={onBulkReject}
								disabled={submitting}
								sx={{ minHeight: actionMinHeight }}
							>
								Reject selected ({selectedIds.length})
							</Button>
							<Button
								size="small"
								variant="text"
								onClick={onClearSelection}
								disabled={submitting}
								sx={{ minHeight: actionMinHeight }}
							>
								Clear selection
							</Button>
						</Box>
					)}
				</Box>
			)}

			{rows ? (
				<Box
					component="ul"
					aria-label="Pending tournament approvals"
					sx={{ listStyle: "none", m: 0, p: 0 }}
				>
					{sorted.map((proposal) => {
						const isSelected = selectedIds.includes(proposal._id);
						const dateStatus = getProposalDateStatus(proposal.date);
						const confidence = getConfidenceMeta(proposal.confidenceScore);

						return (
							<Box
								component="li"
								key={proposal._id}
								sx={{
									px: 2,
									py: 1.5,
									borderBottom: 1,
									borderColor: "divider",
									borderLeft: 3,
									borderLeftColor: confidence.isLow ? "warning.main" : "transparent",
									opacity: dateStatus === "past" ? 0.85 : 1,
								}}
							>
								<Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
									<Checkbox
										color="primary"
										checked={isSelected}
										onChange={() => onToggleSelect?.(proposal._id)}
										sx={{ minWidth: 44, minHeight: 44, p: 1.25, mt: -0.5, ml: -1 }}
										slotProps={{
											input: { "aria-label": `Select ${proposal.tournamentName}` },
										}}
									/>
									<Box sx={{ flex: 1, minWidth: 0 }}>
										<Typography
											sx={{
												fontSize: 16,
												fontWeight: 600,
												color: "text.primary",
												overflowWrap: "anywhere",
											}}
										>
											{proposal.tournamentName}
										</Typography>

										<Box
											sx={{
												display: "flex",
												flexWrap: "wrap",
												alignItems: "center",
												gap: 0.75,
												mt: 0.75,
											}}
										>
											<Chip
												icon={getConfidenceIcon(confidence.color)}
												label={
													<Box
														component="span"
														sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
													>
														<span>{confidence.score}%</span>
														<span>{confidence.label}</span>
													</Box>
												}
												color={confidence.color}
												variant="outlined"
												size="small"
											/>
											{dateStatus === "past" && (
												<Chip
													icon={<HistoryOutlinedIcon />}
													label="Already over"
													size="small"
													variant="outlined"
												/>
											)}
											{dateStatus === "missing" && (
												<Chip
													icon={<EventBusyOutlinedIcon />}
													label="No date yet"
													size="small"
													variant="outlined"
												/>
											)}
											{confidence.isLow && (
												<Chip
													icon={<WarningAmberOutlinedIcon />}
													label="Needs a closer look"
													color="warning"
													size="small"
													variant="outlined"
												/>
											)}
										</Box>

										<Typography
											variant="body2"
											color="text.secondary"
											sx={{ mt: 0.75, overflowWrap: "anywhere" }}
										>
											{proposal.location || "Location not listed"}
										</Typography>

										<Box
											sx={{
												display: "flex",
												flexWrap: "wrap",
												alignItems: "center",
												columnGap: 1.5,
												rowGap: 0.25,
												mt: 0.25,
												minWidth: 0,
												fontSize: 14,
												color: "text.secondary",
												overflowWrap: "anywhere",
											}}
										>
											<span style={{ overflowWrap: "anywhere" }}>
												{proposal.entryFee || "Fee not listed"}
											</span>
											<span>{formatDateOnly(proposal.date)}</span>
											{toSafeHttpUrl(proposal.sourceUrl) ? (
												<Link
													href={toSafeHttpUrl(proposal.sourceUrl)}
													target="_blank"
													rel="noopener noreferrer"
													underline="hover"
													sx={{
														display: "inline-flex",
														alignItems: "center",
														gap: 0.5,
														minHeight: 44,
														overflowWrap: "anywhere",
													}}
												>
													<span>{extractDomain(proposal.sourceUrl)}</span>
													<OpenInNewOutlinedIcon fontSize="inherit" aria-hidden="true" />
												</Link>
											) : (
												<span>{extractDomain(proposal.sourceUrl)}</span>
											)}
										</Box>

										<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 1 }}>
											<Button
												size="small"
												variant="outlined"
												color="primary"
												onClick={() => onReview?.(proposal)}
												aria-label={`Review ${proposal.tournamentName}`}
												sx={{ minHeight: 44 }}
											>
												Review
											</Button>
											<Button
												size="small"
												variant={dateStatus === "upcoming" ? "contained" : "outlined"}
												color="primary"
												onClick={() => onApprove?.(proposal._id)}
												disabled={submitting}
												aria-label={`Approve ${proposal.tournamentName}`}
												sx={{ minHeight: 44 }}
											>
												Approve
											</Button>
											<Button
												size="small"
												variant="outlined"
												color="error"
												onClick={() => onReject?.(proposal._id)}
												disabled={submitting}
												aria-label={`Reject ${proposal.tournamentName}`}
												sx={{ minHeight: 44 }}
											>
												Reject
											</Button>
										</Box>
									</Box>
								</Box>
							</Box>
						);
					})}
				</Box>
			) : (
				<TableContainer>
					<Table
						size="small"
						aria-label="Pending tournament approvals"
						sx={{ tableLayout: "fixed", width: "100%", fontVariantNumeric: "tabular-nums" }}
					>
						<TableHead>
							<TableRow>
								<TableCell padding="checkbox" sx={{ width: 44 }}>
									<Checkbox
										color="primary"
										indeterminate={selectedIds.length > 0 && selectedIds.length < sorted.length}
										checked={allSelected}
										onChange={(e) => onToggleSelectAll?.(e.target.checked)}
										slotProps={{
											input: { "aria-label": "Select all pending tournaments" },
										}}
									/>
								</TableCell>
								<TableCell>Tournament</TableCell>
								<TableCell sx={{ width: 145 }}>Date</TableCell>
								<TableCell sx={{ width: 140 }}>
									<Tooltip title="How sure the site is that these details are right">
										<span>Certainty</span>
									</Tooltip>
								</TableCell>
								<TableCell align="right" sx={{ width: 255, whiteSpace: "nowrap" }}>
									Actions
								</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{sorted.map((proposal) => {
								const isSelected = selectedIds.includes(proposal._id);
								const dateStatus = getProposalDateStatus(proposal.date);
								const confidence = getConfidenceMeta(proposal.confidenceScore);

								return (
									<TableRow
										key={proposal._id}
										hover
										sx={{
											borderLeft: 3,
											borderLeftColor: confidence.isLow ? "warning.main" : "transparent",
											bgcolor: confidence.isLow ? "action.hover" : "transparent",
											opacity: dateStatus === "past" ? 0.85 : 1,
										}}
									>
										<TableCell padding="checkbox" sx={{ width: 44 }}>
											<Checkbox
												color="primary"
												checked={isSelected}
												onChange={() => onToggleSelect?.(proposal._id)}
												slotProps={{
													input: { "aria-label": `Select ${proposal.tournamentName}` },
												}}
											/>
										</TableCell>
										<TableCell sx={{ minWidth: 0 }}>
											<Typography
												variant="body2"
												fontWeight={600}
												color="text.primary"
												sx={{ overflowWrap: "anywhere" }}
											>
												{proposal.tournamentName}
											</Typography>
											<Typography
												variant="body2"
												color="text.secondary"
												sx={{ mt: 0.5, fontSize: 13, overflowWrap: "anywhere" }}
											>
												{proposal.location || "Location not listed"}
											</Typography>
											<Box
												sx={{
													display: "flex",
													flexWrap: "wrap",
													alignItems: "center",
													columnGap: 1.5,
													rowGap: 0.5,
													mt: 0.25,
													minWidth: 0,
													fontSize: 13,
													color: "text.secondary",
													overflowWrap: "anywhere",
												}}
											>
												<span style={{ overflowWrap: "anywhere" }}>
													{proposal.entryFee || "Fee not listed"}
												</span>
												{toSafeHttpUrl(proposal.sourceUrl) ? (
													<Link
														href={toSafeHttpUrl(proposal.sourceUrl)}
														target="_blank"
														rel="noopener noreferrer"
														underline="hover"
														sx={{
															display: "inline-flex",
															alignItems: "center",
															gap: 0.25,
															overflowWrap: "anywhere",
														}}
													>
														<span>{extractDomain(proposal.sourceUrl)}</span>
														<OpenInNewOutlinedIcon fontSize="inherit" aria-hidden="true" />
													</Link>
												) : (
													<span>{extractDomain(proposal.sourceUrl)}</span>
												)}
												{confidence.isLow && (
													<Chip
														icon={<WarningAmberOutlinedIcon />}
														label="Needs a closer look"
														color="warning"
														size="small"
														variant="outlined"
													/>
												)}
											</Box>
										</TableCell>
										<TableCell sx={{ width: 145 }}>
											<Typography
												variant="body2"
												color={dateStatus === "missing" ? "text.secondary" : "text.primary"}
											>
												{formatDateOnly(proposal.date)}
											</Typography>
											{dateStatus === "past" && (
												<Chip
													icon={<HistoryOutlinedIcon />}
													label="Already over"
													size="small"
													variant="outlined"
													sx={{ mt: 0.5 }}
												/>
											)}
										</TableCell>
										<TableCell sx={{ width: 140 }}>
											<Box
												sx={{
													display: "inline-flex",
													flexDirection: "column",
													alignItems: "flex-start",
													gap: 0.25,
												}}
											>
												<Chip
													icon={getConfidenceIcon(confidence.color)}
													label={<span>{confidence.score}%</span>}
													color={confidence.color}
													variant="outlined"
													size="small"
												/>
												<Typography variant="caption" component="span" color="text.secondary">
													{confidence.label}
												</Typography>
											</Box>
										</TableCell>
										<TableCell align="right" sx={{ width: 255, whiteSpace: "nowrap" }}>
											<Box sx={{ display: "inline-flex", justifyContent: "flex-end", gap: 0.75 }}>
												<Button
													size="small"
													variant="outlined"
													color="primary"
													onClick={() => onReview?.(proposal)}
													aria-label={`Review ${proposal.tournamentName}`}
													sx={{ minWidth: 0, px: 1.25, minHeight: 36 }}
												>
													Review
												</Button>
												<Button
													size="small"
													variant={dateStatus === "upcoming" ? "contained" : "outlined"}
													color="primary"
													onClick={() => onApprove?.(proposal._id)}
													disabled={submitting}
													aria-label={`Approve ${proposal.tournamentName}`}
													sx={{ minWidth: 0, px: 1.25, minHeight: 36 }}
												>
													Approve
												</Button>
												<Button
													size="small"
													variant="outlined"
													color="error"
													onClick={() => onReject?.(proposal._id)}
													disabled={submitting}
													aria-label={`Reject ${proposal.tournamentName}`}
													sx={{ minWidth: 0, px: 1.25, minHeight: 36 }}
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
	);
}
