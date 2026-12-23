import {
	Alert,
	Box,
	Button,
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
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import HighlightOffOutlinedIcon from "@mui/icons-material/HighlightOffOutlined";
import HourglassEmptyOutlinedIcon from "@mui/icons-material/HourglassEmptyOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import OpenInNewOutlinedIcon from "@mui/icons-material/OpenInNewOutlined";
import PlayArrowOutlinedIcon from "@mui/icons-material/PlayArrowOutlined";
import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import TravelExploreOutlinedIcon from "@mui/icons-material/TravelExploreOutlined";
import EmptyState from "../../components/EmptyState";
import { dateAndTime } from "../../components/admin/adminFormat";
import { formatSourceType, getDiscoveryStatusMeta } from "./tournamentApprovalUtils";
import { toSafeHttpUrl } from "../../utils/safeUrl";

const STATUS_FILTERS = [
	{ label: "All", value: "" },
	{ label: "Waiting to be checked", value: "PENDING_AI_REVIEW" },
	{ label: "Sent for review", value: "APPROVED_BY_AI" },
	{ label: "Skipped automatically", value: "REJECTED_BY_AI" },
];

function getStatusIcon(color) {
	if (color === "success") return <CheckCircleOutlinedIcon />;
	if (color === "warning") return <HourglassEmptyOutlinedIcon />;
	if (color === "error") return <HighlightOffOutlinedIcon />;
	return <InfoOutlinedIcon />;
}

function getSnippetText(item) {
	if (item.rawSnippet) {
		return item.rawSnippet.length > 160
			? `${item.rawSnippet.slice(0, 160)}...`
			: item.rawSnippet;
	}
	return item.errorMessage || "—";
}

export default function DiscoveryQueuePanel({
	items = [],
	loading = false,
	loaded = false,
	error = "",
	statusFilter = "",
	processingQueue = false,
	hunting = false,
	onStatusFilterChange,
	onProcessBatch,
	onRunHunter,
	onRefresh,
}) {
	const theme = useTheme();
	const rows = useMediaQuery(theme.breakpoints.down("lg"));

	const errorAlert = error && (
		<Alert
			severity="error"
			sx={{ m: 2 }}
			action={
				<Button
					color="inherit"
					size="small"
					onClick={onRefresh}
					sx={{ minHeight: { xs: 44, md: 36 } }}
				>
					Try again
				</Button>
			}
		>
			{error}
		</Alert>
	);

	let body = null;
	if (error && items.length === 0) {
		body = null;
	} else if (!loaded && loading) {
		body = (
			<Box sx={{ p: 2 }} role="status" aria-label="Loading">
				{Array.from({ length: 5 }, (_, i) => (
					<Skeleton key={i} height={52} />
				))}
			</Box>
		);
	} else if (loaded && items.length === 0) {
		body = (
			<EmptyState
				type="no-results"
				bordered={false}
				title="No links found yet"
				description={
					statusFilter
						? "No web pages match this status filter right now."
						: "No web pages have been collected yet. Find new tournaments to search tournament sites and web pages."
				}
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
					sx={{ minHeight: { xs: 44, md: 40 } }}
				>
					{hunting ? "Finding tournaments…" : "Find new tournaments"}
				</Button>
				<Button
					variant="outlined"
					startIcon={<RefreshOutlinedIcon />}
					onClick={onRefresh}
					disabled={loading}
					sx={{ minHeight: { xs: 44, md: 40 } }}
				>
					Refresh
				</Button>
			</EmptyState>
		);
	} else if (loaded && rows) {
		body = (
			<Box
				component="ul"
				aria-label="Found online list"
				sx={{ listStyle: "none", m: 0, p: 0 }}
			>
				{items.map((item) => {
					const rawUrl = item.sourceUrl || item.url || "";
					const safeUrl = toSafeHttpUrl(rawUrl);
					const statusMeta = getDiscoveryStatusMeta(item.status);
					const sourceLabel = formatSourceType(item.sourceType || item.source || "GOOGLE_SEARCH");
					const foundAt = dateAndTime(item.discoveredAt || item.createdAt) || "—";

					return (
						<Box
							component="li"
							key={item._id}
							sx={{
								px: 2,
								py: 1.5,
								borderBottom: 1,
								borderColor: "divider",
							}}
						>
							{safeUrl ? (
								<Link
									href={safeUrl}
									target="_blank"
									rel="noopener noreferrer"
									underline="hover"
									sx={{
										fontWeight: 600,
										fontSize: 16,
										display: "inline-flex",
										alignItems: "center",
										gap: 0.5,
										minHeight: 44,
										overflowWrap: "anywhere",
									}}
								>
									<span>{safeUrl}</span>
									<OpenInNewOutlinedIcon fontSize="inherit" aria-hidden="true" />
								</Link>
							) : (
								<Typography
									component="span"
									sx={{ fontWeight: 600, fontSize: 16, display: "inline-block", overflowWrap: "anywhere" }}
								>
									{rawUrl || "—"}
								</Typography>
							)}

							<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 0.5 }}>
								<Chip label={sourceLabel} size="small" variant="outlined" />
								<Chip
									icon={getStatusIcon(statusMeta.color)}
									label={statusMeta.label}
									color={statusMeta.color}
									size="small"
									variant="outlined"
								/>
							</Box>

							<Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
								{foundAt}
							</Typography>

							<Typography
								variant="body2"
								color="text.secondary"
								sx={{ mt: 0.5, overflowWrap: "anywhere" }}
							>
								{getSnippetText(item)}
							</Typography>
						</Box>
					);
				})}
			</Box>
		);
	} else if (loaded) {
		body = (
			<TableContainer>
				<Table
					size="small"
					aria-label="Found online list"
					sx={{ tableLayout: "fixed", width: "100%", fontVariantNumeric: "tabular-nums" }}
				>
					<TableHead>
						<TableRow>
							<TableCell>Web page</TableCell>
							<TableCell sx={{ width: 175 }}>Source</TableCell>
							<TableCell sx={{ width: 165 }}>Found</TableCell>
							<TableCell sx={{ width: 205 }}>Status</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{items.map((item) => {
							const rawUrl = item.sourceUrl || item.url || "";
							const safeUrl = toSafeHttpUrl(rawUrl);
							const statusMeta = getDiscoveryStatusMeta(item.status);
							const sourceLabel = formatSourceType(item.sourceType || item.source || "GOOGLE_SEARCH");
							const foundAt = dateAndTime(item.discoveredAt || item.createdAt) || "—";

							return (
								<TableRow key={item._id} hover>
									<TableCell sx={{ overflowWrap: "anywhere" }}>
										{safeUrl ? (
											<Link
												href={safeUrl}
												target="_blank"
												rel="noopener noreferrer"
												underline="hover"
												sx={{
													fontWeight: 600,
													display: "inline-flex",
													alignItems: "center",
													gap: 0.5,
													overflowWrap: "anywhere",
												}}
											>
												<span>{safeUrl}</span>
												<OpenInNewOutlinedIcon fontSize="inherit" aria-hidden="true" />
											</Link>
										) : (
											<Typography component="span" variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
												{rawUrl || "—"}
											</Typography>
										)}
										<Typography
											variant="body2"
											color="text.secondary"
											sx={{ mt: 0.5, overflowWrap: "anywhere" }}
										>
											{getSnippetText(item)}
										</Typography>
									</TableCell>
									<TableCell sx={{ width: 175 }}>
										<Chip
											label={sourceLabel}
											size="small"
											variant="outlined"
											sx={{
												maxWidth: "100%",
												height: "auto",
												"& .MuiChip-label": { whiteSpace: "normal", py: 0.25 },
											}}
										/>
									</TableCell>
									<TableCell sx={{ width: 165 }}>{foundAt}</TableCell>
									<TableCell sx={{ width: 205 }}>
										<Chip
											icon={getStatusIcon(statusMeta.color)}
											label={statusMeta.label}
											color={statusMeta.color}
											variant="outlined"
											size="small"
											sx={{
												maxWidth: "100%",
												height: "auto",
												"& .MuiChip-label": { whiteSpace: "normal", py: 0.25 },
											}}
										/>
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			</TableContainer>
		);
	}

	return (
		<Box sx={{ position: "relative" }}>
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
					{STATUS_FILTERS.map((f) => (
						<Chip
							key={f.label}
							label={f.label}
							clickable
							aria-pressed={statusFilter === f.value}
							color={statusFilter === f.value ? "primary" : "default"}
							variant={statusFilter === f.value ? "filled" : "outlined"}
							size="small"
							onClick={() => onStatusFilterChange?.(f.value)}
							sx={{ minHeight: { xs: 44, md: 32 } }}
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
					onClick={onProcessBatch}
					disabled={processingQueue || loading}
					sx={{ minHeight: { xs: 44, md: 40 } }}
				>
					{processingQueue ? "Checking…" : "Check next batch (25)"}
				</Button>
			</Box>

			{loaded && loading && <LinearProgress aria-label="Loading" />}
			{errorAlert}
			{body}
		</Box>
	);
}
