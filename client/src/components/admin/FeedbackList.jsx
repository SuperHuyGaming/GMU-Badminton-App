import {
	Alert,
	Box,
	Button,
	Chip,
	LinearProgress,
	ListItemButton,
	Pagination,
	Skeleton,
	Stack,
	Typography,
} from "@mui/material";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import EmptyState from "../EmptyState";
import { shortDate } from "./adminFormat";
import { PAGE_SIZE, SEVERITY_COLORS, STATUS_CONFIG, TYPE_CONFIG } from "./FeedbackMeta";

export default function FeedbackList({
	items,
	total,
	loaded,
	stale,
	loading,
	error,
	page,
	onPageChange,
	onRetry,
	selectedId,
	onSelect,
	showType,
	showStatus,
	phone,
	label,
	emptyTitle,
	emptyDescription,
	emptyActionLabel,
	onEmptyAction,
}) {
	const pages = Math.ceil(total / PAGE_SIZE);
	const hideRowsForError = Boolean(error) && (!loaded || stale);

	let body = null;
	if (!loaded && !error) {
		body = (
			<Box sx={{ p: 2 }} role="status" aria-label="Loading reports">
				{Array.from({ length: 6 }, (_, idx) => (
					<Skeleton key={idx} variant="rounded" height={64} sx={{ mb: 1 }} />
				))}
			</Box>
		);
	} else if (!hideRowsForError && items.length === 0) {
		body = (
			<EmptyState
				compact
				bordered={false}
				type="no-results"
				title={emptyTitle}
				description={emptyDescription}
				actionLabel={emptyActionLabel}
				onAction={onEmptyAction}
			/>
		);
	} else if (!hideRowsForError) {
		body = (
			<Box component="ul" aria-label={label} sx={{ listStyle: "none", m: 0, p: 0 }}>
				{items.map((item) => {
					const isSelected = selectedId === item._id;
					const typeCfg = TYPE_CONFIG[item.type] || TYPE_CONFIG.bug;
					const statusCfg = STATUS_CONFIG[item.status] || STATUS_CONFIG.pending;
					const severityColor = SEVERITY_COLORS[item.severity] || "info";
					const photoCount = typeof item.imageCount === "number" ? item.imageCount : item.images?.length || 0;

					return (
						<Box component="li" key={item._id}>
							<ListItemButton
								component="button"
								type="button"
								selected={isSelected}
								aria-current={isSelected ? "true" : undefined}
								onClick={() => onSelect(item._id)}
								sx={{
									width: "100%",
									textAlign: "left",
									display: "flex",
									alignItems: "center",
									gap: 1,
									px: 2,
									py: 1.5,
									minHeight: { xs: 68, md: 64 },
									borderBottom: 1,
									borderColor: "divider",
									bgcolor: isSelected ? "action.selected" : "transparent",
									boxShadow: (theme) =>
										isSelected && !phone ? `inset 3px 0 0 ${theme.palette.primary.main}` : "none",
									"@media (hover: hover)": {
										"&:hover": {
											bgcolor: isSelected ? "action.selected" : "action.hover",
										},
									},
									"&:active": {
										bgcolor: "action.selected",
									},
									"&:focus-visible": {
										outline: "2px solid",
										outlineColor: "primary.main",
										outlineOffset: -2,
									},
								}}
							>
								<Box component="span" sx={{ display: "block", flex: 1, minWidth: 0 }}>
									<Box component="span" sx={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 1 }}>
										<Typography
											component="span"
											variant="body2"
											noWrap
											sx={{
												display: "block",
												fontSize: { xs: 16, md: 14 },
												fontWeight: isSelected || item.status === "pending" ? 600 : 500,
												color: "text.primary",
												minWidth: 0,
											}}
										>
											{item.title}
										</Typography>
										<Typography
											component="span"
											variant="caption"
											sx={{
												color: "text.secondary",
												flexShrink: 0,
												fontVariantNumeric: "tabular-nums",
											}}
										>
											{shortDate(item.createdAt)}
										</Typography>
									</Box>

									{item.description && (
										<Typography
											component="span"
											variant="body2"
											noWrap
											sx={{
												display: "block",
												fontSize: { xs: 14, md: 13 },
												color: "text.secondary",
												mt: 0.25,
											}}
										>
											{item.description}
										</Typography>
									)}

									<Stack
										component="span"
										direction="row"
										spacing={0.75}
										useFlexGap
										sx={{ mt: 0.75, alignItems: "center", flexWrap: "wrap" }}
									>
										<Typography component="span" variant="caption" noWrap sx={{ color: "text.secondary", maxWidth: 160 }}>
											{item.userName || "Anonymous"}
										</Typography>

										{item.pageUrl && (
											<Typography
												component="span"
												variant="caption"
												noWrap
												sx={{
													fontFamily: "monospace",
													color: "text.secondary",
													bgcolor: "action.hover",
													px: 0.5,
													borderRadius: 0.5,
													maxWidth: 140,
												}}
											>
												{item.pageUrl}
											</Typography>
										)}

										{showType && (
											<Chip
												component="span"
												size="small"
												label={typeCfg.label}
												color={typeCfg.color}
												variant="outlined"
												sx={{ height: 20, fontSize: "0.7rem" }}
											/>
										)}

										{item.type === "bug" && item.severity && (
											<Chip
												component="span"
												size="small"
												label={item.severity}
												color={severityColor}
												variant="filled"
												sx={{ height: 20, fontSize: "0.7rem" }}
											/>
										)}

										{showStatus && (
											<Chip
												component="span"
												size="small"
												label={statusCfg.label}
												color={statusCfg.color}
												variant="outlined"
												sx={{ height: 20, fontSize: "0.7rem" }}
											/>
										)}

										{photoCount > 0 && (
											<Box
												component="span"
												aria-label={`${photoCount} attached ${photoCount === 1 ? "picture" : "pictures"}`}
												sx={{
													display: "inline-flex",
													alignItems: "center",
													gap: 0.25,
													color: "text.secondary",
													fontSize: "0.75rem",
												}}
											>
												<PhotoCameraOutlinedIcon sx={{ fontSize: 14 }} />
												<span>{photoCount}</span>
											</Box>
										)}
									</Stack>
								</Box>

								{phone && <ChevronRightIcon fontSize="small" sx={{ color: "text.secondary", flexShrink: 0 }} />}
							</ListItemButton>
						</Box>
					);
				})}
			</Box>
		);
	}

	return (
		<Box sx={{ position: "relative", display: "flex", flexDirection: "column", minHeight: 0 }}>
			{loading && loaded && (
				<LinearProgress aria-label="Refreshing reports" sx={{ position: "absolute", top: 0, left: 0, right: 0 }} />
			)}

			{error && (
				<Alert
					severity="error"
					sx={{ m: 2 }}
					action={
						<Button color="inherit" size="small" onClick={onRetry} sx={{ minHeight: { xs: 44, md: 32 } }}>
							Try again
						</Button>
					}
				>
					{error}
				</Alert>
			)}

			{body && (
				<Box inert={stale} sx={stale ? { opacity: 0.5 } : undefined}>
					{body}
				</Box>
			)}

			{loaded && total > 0 && !hideRowsForError && (
				<Box
					sx={{
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 1.5,
						px: 2,
						py: 1.5,
						borderTop: 1,
						borderColor: "divider",
						mt: "auto",
					}}
				>
					<Typography variant="body2" aria-live="polite" sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>
						{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
					</Typography>
					{pages > 1 && (
						<Pagination
							count={pages}
							page={page}
							siblingCount={phone ? 0 : 1}
							size={phone ? "large" : "medium"}
							onChange={(_, next) => {
								onPageChange(next);
								window.scrollTo?.(0, 0);
							}}
						/>
					)}
				</Box>
			)}
		</Box>
	);
}
