import { useEffect, useRef, useState } from "react";
import {
	Alert,
	Box,
	Button,
	Chip,
	Dialog,
	DialogActions,
	DialogContent,
	Grid,
	IconButton,
	Link,
	TextField,
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import OpenInNewOutlinedIcon from "@mui/icons-material/OpenInNewOutlined";
import { toast } from "react-hot-toast";
import { getConfidenceMeta, getProposalDateStatus } from "./tournamentApprovalUtils";
import apiFetch from "../../utils/api";
import { compressImage } from "../../utils/imageUtils";
import { toSafeHttpUrl, toSafeImageSrc } from "../../utils/safeUrl";

const MAX_FLYER_BYTES = 5 * 1024 * 1024;
const ALLOWED_FLYER_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const ALLOWED_FLYER_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
const inputFontSx = { "& input": { fontSize: { xs: 16, md: 14 } } };

export default function ProposalReviewDialog({
	proposal,
	editForm,
	setEditForm,
	submitting,
	onClose,
	onSave,
	onApprove,
	onReject,
}) {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));

	const confidence = getConfidenceMeta(proposal?.confidenceScore);
	const dateStatus = getProposalDateStatus(editForm.date);
	const rawScore = proposal?.confidenceScore ?? 0;
	const safeFlyerSrc = toSafeImageSrc(editForm.flyerImageUrl);

	const updateField = (field) => (event) => {
		const { value } = event.target;
		setEditForm((prev) => ({ ...prev, [field]: value }));
	};

	const [uploading, setUploading] = useState(false);
	const busy = submitting || uploading;
	const openId = useRef(null);
	useEffect(() => {
		openId.current = proposal?._id;
	}, [proposal?._id]);

	const handleFlyerUpload = async (event) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		if (!ALLOWED_FLYER_TYPES.has((file.type || "").toLowerCase())) {
			toast.error("Please upload a PNG, JPEG, WebP, or GIF image.");
			return;
		}
		if (file.size > MAX_FLYER_BYTES) {
			toast.error("Flyer image must be smaller than 5 MB.");
			return;
		}
		const id = proposal._id;
		// Uploaded like a post's photo: the picture itself would be too big to save with the details.
		setUploading(true);
		try {
			const body = new FormData();
			body.append("image", await compressImage(file));
			body.append("type", "postAttachment");
			const res = await apiFetch("/api/upload/image", { method: "POST", body });
			const url = res.ok ? toSafeImageSrc((await res.json()).imageUrl) : "";
			if (!url) throw new Error("upload failed");
			// Not onto another tournament opened meanwhile.
			if (openId.current === id) setEditForm((prev) => ({ ...prev, flyerImageUrl: url }));
		} catch (err) {
			toast.error((err?.status && err.data?.message) || "Could not upload the flyer. Please try again.");
		} finally {
			setUploading(false);
		}
	};

	return (
		<Dialog
			open={Boolean(proposal)}
			onClose={onClose}
			maxWidth="lg"
			fullWidth
			fullScreen={phone}
			aria-labelledby="proposal-review-dialog-title"
			slotProps={
				phone
					? { paper: { sx: { borderRadius: 0 } } }
					: { paper: { sx: { maxHeight: "90vh", display: "flex", flexDirection: "column" } } }
			}
		>
			{proposal && (
				<>
					<Box
						sx={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: 1.5,
							pl: { xs: 2, md: 3 },
							pr: 1.5,
							pb: 1.5,
							pt: phone ? "calc(8px + env(safe-area-inset-top))" : 2,
							borderBottom: 1,
							borderColor: "divider",
						}}
					>
						<Box
							sx={{
								display: "flex",
								alignItems: "center",
								gap: 1.5,
								flexWrap: "wrap",
								minWidth: 0,
							}}
						>
							<Typography
								id="proposal-review-dialog-title"
								variant="h6"
								component="h2"
								sx={{ overflowWrap: "anywhere" }}
							>
								{proposal.tournamentName}
							</Typography>
							<Chip
								label={`${confidence.score}% — ${confidence.label}`}
								color={confidence.color}
								variant="outlined"
								size="small"
								title="How sure the site is that these details are right"
							/>
						</Box>
						<IconButton
							aria-label="Close"
							onClick={onClose}
							disabled={submitting}
							sx={{ width: 44, height: 44, flexShrink: 0 }}
						>
							<CloseOutlinedIcon fontSize="small" />
						</IconButton>
					</Box>

					<DialogContent
						dividers
						sx={{ p: 0, flexGrow: 1, overflowY: "auto", overscrollBehavior: "contain" }}
					>
						<Grid container sx={{ minHeight: "100%" }}>
							<Grid
								size={{ xs: 12, md: 6 }}
								sx={{
									p: { xs: 2, sm: 3 },
									borderRight: { md: 1 },
									borderBottom: { xs: 1, md: 0 },
									borderColor: "divider",
								}}
							>
								<Typography variant="h6" component="h3" gutterBottom color="text.primary">
									Original post
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
									The flyer and text collected from the original page.
								</Typography>

								<Box
									sx={{
										display: "flex",
										justifyContent: "space-between",
										alignItems: "center",
										gap: 1,
										mb: 1,
									}}
								>
									<Typography variant="subtitle2">Flyer preview</Typography>
									{editForm.flyerImageUrl && (
										<Button
											size="small"
											color="error"
											startIcon={<DeleteOutlineOutlinedIcon />}
											onClick={() =>
												setEditForm((prev) => ({ ...prev, flyerImageUrl: "" }))
											}
											sx={{ minHeight: { xs: 44, md: 36 } }}
										>
											Remove flyer
										</Button>
									)}
								</Box>

								{safeFlyerSrc ? (
									<Box
										component="img"
										src={safeFlyerSrc}
										alt="Tournament flyer"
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
											{editForm.flyerImageUrl
												? "Flyer link cannot be previewed. Use an http(s) link or upload a PNG, JPEG, WebP, or GIF image."
												: "No flyer image found. Paste an image link or upload a file below."}
										</Typography>
									</Box>
								)}

								<Box
									sx={{
										mb: 2,
										display: "flex",
										gap: 1,
										alignItems: "center",
										flexWrap: "wrap",
									}}
								>
									<TextField
										size="small"
										label="Flyer image link"
										placeholder="https://example.com/flyer.jpg"
										value={editForm.flyerImageUrl}
										onChange={updateField("flyerImageUrl")}
										sx={{ flex: "1 1 200px", ...inputFontSx }}
									/>
									<Button
										component="label"
										variant="outlined"
										size="small"
										disabled={busy}
										startIcon={<CloudUploadOutlinedIcon />}
										sx={{ whiteSpace: "nowrap", minHeight: { xs: 44, md: 40 } }}
									>
										{uploading ? "Uploading…" : "Upload image"}
										<input
											type="file"
											accept={ALLOWED_FLYER_ACCEPT}
											hidden
											onChange={handleFlyerUpload}
										/>
									</Button>
								</Box>

								<TextField
									fullWidth
									multiline
									rows={5}
									size="small"
									label="Original post text"
									placeholder="Edit the post text or details read from the flyer…"
									value={editForm.rawCaption}
									onChange={updateField("rawCaption")}
									sx={{ mb: 2, "& textarea": { fontSize: { xs: 16, md: 14 } } }}
								/>

								<Typography variant="subtitle2" gutterBottom>
									Original link
								</Typography>
								<Box sx={{ mb: 2 }}>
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
												overflowWrap: "anywhere",
												minHeight: { xs: 44, md: 0 },
											}}
										>
											{proposal.sourceUrl}
											<OpenInNewOutlinedIcon fontSize="inherit" sx={{ flexShrink: 0 }} />
										</Link>
									) : proposal.sourceUrl ? (
										<Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
											{proposal.sourceUrl}
										</Typography>
									) : (
										<Typography variant="body2" color="text.secondary">
											No original link saved.
										</Typography>
									)}
								</Box>

								{proposal.sourceLinks?.length > 0 && (
									<>
										<Typography variant="subtitle2" gutterBottom>
											Other links in the post
										</Typography>
										<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
											{proposal.sourceLinks.map((link, idx) => {
												const safeLink = toSafeHttpUrl(link);
												return (
													<Chip
														key={`${link}-${idx}`}
														label={link}
														{...(safeLink
															? {
																	component: "a",
																	href: safeLink,
																	target: "_blank",
																	rel: "noopener noreferrer",
																	clickable: true,
																}
															: {})}
														size="small"
														variant="outlined"
														sx={{
															maxWidth: "100%",
															height: "auto",
															minHeight: { xs: 44, md: 24 },
															py: { xs: 0.5, md: 0 },
															"& .MuiChip-label": {
																whiteSpace: "normal",
																overflowWrap: "anywhere",
															},
														}}
													/>
												);
											})}
										</Box>
									</>
								)}
							</Grid>

							<Grid size={{ xs: 12, md: 6 }} sx={{ p: { xs: 2, sm: 3 } }}>
								<Typography variant="h6" component="h3" gutterBottom color="text.primary">
									Tournament details
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
									Check and fix the details below before saving or publishing.
								</Typography>

								{dateStatus === "past" && (
									<Alert severity="warning" sx={{ mb: 2 }}>
										This tournament&apos;s date has already passed. Make sure you still want
										to publish it.
									</Alert>
								)}

								{dateStatus === "missing" && (
									<Alert severity="info" sx={{ mb: 2 }}>
										This tournament has no date yet. Add a date before publishing if you can.
									</Alert>
								)}

								{rawScore < 80 && (
									<Alert severity="warning" sx={{ mb: 2 }}>
										The site is only {rawScore}% sure these details are right. Check the
										date, location, and registration link against the original post.
									</Alert>
								)}

								{proposal.linkStatus === "expired" && (
									<Alert
										severity="warning"
										data-testid="expired-link-alert"
										sx={{
											mb: 2,
											flexDirection: { xs: "column", sm: "row" },
											"& .MuiAlert-action": {
												pl: { xs: 0, sm: 2 },
												pt: { xs: 1, sm: 0 },
												alignItems: { xs: "flex-start", sm: "center" },
											},
										}}
										action={
											<Button
												color="inherit"
												size="small"
												variant="outlined"
												data-testid="btn-use-verified-fallback"
												disabled={!proposal.fallbackRegistrationUrl}
												onClick={() => {
													if (proposal.fallbackRegistrationUrl) {
														setEditForm((prev) => ({
															...prev,
															registrationLink: proposal.fallbackRegistrationUrl,
														}));
													}
												}}
												sx={{ whiteSpace: "nowrap", minHeight: { xs: 44, md: 36 } }}
											>
												Use backup link
											</Button>
										}
									>
										<Typography variant="body2" fontWeight={600}>
											Registration link looks broken
											{proposal.linkStatusCode ? ` (HTTP ${proposal.linkStatusCode})` : ""}
										</Typography>
										{proposal.fallbackRegistrationUrl ? (
											<Typography
												variant="caption"
												display="block"
												sx={{ mt: 0.5, overflowWrap: "anywhere" }}
											>
												Working backup link: {proposal.fallbackRegistrationUrl}
											</Typography>
										) : (
											<Typography variant="caption" display="block" sx={{ mt: 0.5 }}>
												No backup link is saved for this tournament.
											</Typography>
										)}
									</Alert>
								)}

								<TextField
									label="Tournament name"
									required
									fullWidth
									size="small"
									margin="normal"
									value={editForm.tournamentName}
									onChange={updateField("tournamentName")}
									sx={inputFontSx}
								/>

								<Grid container spacing={2} sx={{ mt: 0.5 }}>
									<Grid size={{ xs: 12, sm: 6 }}>
										<TextField
											label="Tournament date"
											type="date"
											fullWidth
											size="small"
											slotProps={{ inputLabel: { shrink: true } }}
											value={editForm.date}
											onChange={updateField("date")}
											sx={inputFontSx}
										/>
									</Grid>
									<Grid size={{ xs: 12, sm: 6 }}>
										<TextField
											label="Registration deadline"
											type="date"
											fullWidth
											size="small"
											slotProps={{ inputLabel: { shrink: true } }}
											value={editForm.registrationDeadline}
											onChange={updateField("registrationDeadline")}
											sx={inputFontSx}
										/>
									</Grid>
								</Grid>

								<TextField
									label="Location"
									fullWidth
									size="small"
									margin="normal"
									value={editForm.location}
									onChange={updateField("location")}
									sx={inputFontSx}
								/>

								<TextField
									label="Entry fee"
									placeholder="e.g. $35/event, Free"
									fullWidth
									size="small"
									margin="normal"
									value={editForm.entryFee}
									onChange={updateField("entryFee")}
									sx={inputFontSx}
								/>

								<TextField
									label="Registration link"
									fullWidth
									size="small"
									margin="normal"
									value={editForm.registrationLink}
									onChange={updateField("registrationLink")}
									sx={inputFontSx}
								/>

								<TextField
									label="Skill levels (comma separated)"
									placeholder="e.g. Open, Intermediate, Beginner"
									fullWidth
									size="small"
									margin="normal"
									value={editForm.skillLevels}
									onChange={updateField("skillLevels")}
									sx={inputFontSx}
								/>

								<TextField
									label="Certainty (0–100)"
									type="number"
									fullWidth
									size="small"
									margin="normal"
									slotProps={{ htmlInput: { min: 0, max: 100 } }}
									helperText="How sure the site is that these details are right."
									value={editForm.confidenceScore}
									onChange={(e) =>
										setEditForm((prev) => ({
											...prev,
											confidenceScore: Number(e.target.value),
										}))
									}
									sx={inputFontSx}
								/>
							</Grid>
						</Grid>
					</DialogContent>

					<DialogActions
						sx={{
							justifyContent: "space-between",
							flexWrap: "wrap",
							gap: 1,
							px: { xs: 2, md: 3 },
							pt: 1.5,
							pb: phone ? "calc(12px + env(safe-area-inset-bottom))" : 1.5,
							borderTop: 1,
							borderColor: "divider",
						}}
					>
						<Button
							variant="outlined"
							color="primary"
							onClick={onSave}
							disabled={busy}
							sx={{ minHeight: { xs: 44, md: 40 } }}
						>
							{submitting ? "Saving…" : "Save changes"}
						</Button>
						<Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
							<Button
								variant="outlined"
								color="error"
								onClick={() => onReject(proposal._id)}
								disabled={busy}
								sx={{ minHeight: { xs: 44, md: 40 } }}
							>
								Reject
							</Button>
							<Button
								variant="contained"
								color="primary"
								onClick={() => onApprove(proposal._id)}
								disabled={busy}
								sx={{ minHeight: { xs: 44, md: 40 } }}
							>
								{submitting ? "Approving…" : "Approve and publish"}
							</Button>
						</Box>
					</DialogActions>
				</>
			)}
		</Dialog>
	);
}
