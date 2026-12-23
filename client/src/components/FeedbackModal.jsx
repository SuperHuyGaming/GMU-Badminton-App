// client/src/components/FeedbackModal.jsx
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "react";
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Typography,
	Box,
	Button,
	ButtonBase,
	TextField,
	Chip,
	IconButton,
	Alert,
	CircularProgress,
	Stack,
	Paper,
	Tooltip,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import RemoveIcon from "@mui/icons-material/Remove";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import BugReportIcon from "@mui/icons-material/BugReport";
import LightbulbIcon from "@mui/icons-material/Lightbulb";
import FeedbackIcon from "@mui/icons-material/Feedback";
import SendIcon from "@mui/icons-material/Send";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import LinkIcon from "@mui/icons-material/Link";
import CameraAltIcon from "@mui/icons-material/CameraAlt";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import apiFetch from "../utils/api";
import { isComposingKey } from "../utils/ime";
import { toSafeHttpUrl } from "../utils/safeUrl";
import { compressImage } from "../utils/imageUtils";
import { focusMain } from "../utils/focusMain";
import PageHeader from "./layout/PageHeader";
import { aboveBottomNav } from '../theme';

const CATEGORIES = [
	{ id: "bug", label: "Bug Report", icon: BugReportIcon, colorKey: "error" },
	{ id: "feature", label: "Feature Request", icon: LightbulbIcon, colorKey: "warning" },
	{ id: "feedback", label: "General Feedback", icon: FeedbackIcon, colorKey: "info" },
];

const SEVERITIES = [
	{ id: "low", label: "Low", color: "success", desc: "Cosmetic or minor" },
	{ id: "medium", label: "Medium", color: "info", desc: "Normal usability" },
	{ id: "high", label: "High", color: "warning", desc: "Feature impaired" },
	{ id: "critical", label: "Critical", color: "error", desc: "App broken / crash" },
];

// Two shapes of the same form: the dialog (phones, error screens, landing page) and, with `asPage`,
// the standalone /feedback page that the desktop account menu opens in a new tab.
export default function FeedbackModal({ asPage = false, fromPage = "" }) {
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
	const {
		isOpen: dialogOpen,
		isMinimized,
		draft,
		initialData: dialogData,
		closeFeedbackModal,
		minimizeFeedbackModal,
		maximizeFeedbackModal,
		saveDraft,
		clearDraft,
	} = useFeedback();
	const { user } = useAuth();
	const isOpen = asPage || dialogOpen;
	const pageData = useMemo(() => ({ type: "bug", severity: "medium", pageUrl: fromPage }), [fromPage]);
	const initialData = asPage ? pageData : dialogData;
	const [submitted, setSubmitted] = useState(false);

	const [type, setType] = useState("bug");
	const [severity, setSeverity] = useState("medium");
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [pageUrl, setPageUrl] = useState("");
	const [guestName, setGuestName] = useState("");
	const [guestEmail, setGuestEmail] = useState("");
	const [images, setImages] = useState([]);
	const [uploadingImage, setUploadingImage] = useState(false);
	const [capturingScreen, setCapturingScreen] = useState(false);
	const [showUrlInput, setShowUrlInput] = useState(false);
	const [urlInput, setUrlInput] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [errorMessage, setErrorMessage] = useState("");
	const [fieldErrors, setFieldErrors] = useState({});
	const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
	const hasInitializedRef = useRef(false);
	const fileInputRef = useRef(null);
	const openerRef = useRef(null);

	// Before the dialog takes the focus: closing the minimized draft gives it back.
	useLayoutEffect(() => {
		if (isOpen) openerRef.current = document.activeElement;
	}, [isOpen]);

	const closeMinimized = () => {
		const opener = openerRef.current;
		closeFeedbackModal();
		if (opener?.isConnected && opener !== document.body) opener.focus();
		else focusMain();
	};

	// Initialize from draft or initialData when opened
	/* eslint-disable react-hooks/set-state-in-effect */
	useEffect(() => {
		if (isOpen) {
			if (hasInitializedRef.current) return;
			hasInitializedRef.current = true;

			const hasContextualPrefill = Boolean(initialData?.title || initialData?.description);
			if (!hasContextualPrefill && draft && (draft.title || draft.description || (draft.images && draft.images.length > 0))) {
				setType(draft.type || "bug");
				setSeverity(draft.severity || "medium");
				setTitle(draft.title || "");
				setDescription(draft.description || "");
				setPageUrl(draft.pageUrl || (typeof window !== "undefined" ? window.location.pathname : "/"));
				setGuestName(draft.guestName || "");
				setGuestEmail(draft.guestEmail || "");
				setImages(draft.images || []);
				setHasRestoredDraft(true);
			} else {
				setType(initialData?.type || "bug");
				setSeverity(initialData?.severity || "medium");
				setTitle(initialData?.title || "");
				setDescription(initialData?.description || "");
				setPageUrl(initialData?.pageUrl || (typeof window !== "undefined" ? window.location.pathname : "/"));
				setGuestName("");
				setGuestEmail("");
				setImages([]);
				setHasRestoredDraft(false);
			}
			setShowUrlInput(false);
			setUrlInput("");
			setErrorMessage("");
			setFieldErrors({});
		} else {
			hasInitializedRef.current = false;
		}
	}, [isOpen, initialData, draft]);
	/* eslint-enable react-hooks/set-state-in-effect */

	// Auto-persist draft to context/sessionStorage whenever relevant fields change
	useEffect(() => {
		if (!isOpen) return;
		const hasContent = Boolean(
			title.trim() ||
			description.trim() ||
			images.length > 0 ||
			guestName.trim() ||
			guestEmail.trim()
		);

		if (hasContent) {
			saveDraft({
				type,
				severity,
				title,
				description,
				pageUrl,
				guestName,
				guestEmail,
				images,
			});
		}
	}, [isOpen, type, severity, title, description, pageUrl, guestName, guestEmail, images, saveDraft]);

	const handleFileUpload = useCallback(async (files) => {
		if (!files || files.length === 0) return 0;

		let added = 0;
		const remainingSlots = 4 - images.length;
		if (remainingSlots <= 0) {
			setErrorMessage("You can attach a maximum of 4 pictures.");
			return 0;
		}

		const filesToUpload = Array.from(files).slice(0, remainingSlots);
		setUploadingImage(true);
		setErrorMessage("");

		for (const picked of filesToUpload) {
			if (!picked.type.startsWith("image/")) {
				setErrorMessage("Only image files (PNG, JPG, WEBP, GIF) are allowed.");
				continue;
			}
			const file = await compressImage(picked, { maxSizeMB: 0.5 });
			if (file.size > 5 * 1024 * 1024) {
				setErrorMessage(`Image "${picked.name}" exceeds the 5MB size limit.`);
				continue;
			}

			try {
				const formData = new FormData();
				formData.append("image", file);

				const res = await apiFetch("/api/feedback/upload", {
					method: "POST",
					body: formData,
				});

				const data = res.ok ? await res.json() : {};
				if (!data.imageUrl) throw new Error("upload failed");
				setImages((prev) => [...prev, data.imageUrl].slice(0, 4));
				added += 1;
			} catch (err) {
				console.warn("Could not upload the picture:", err);
				setErrorMessage((err?.status && err.data?.message) || `Could not upload "${picked.name}". Please try again.`);
			}
		}
		setUploadingImage(false);
		return added;
	}, [images.length]);

	const handleCaptureScreen = async () => {
		if (images.length >= 4) {
			setErrorMessage("You can attach a maximum of 4 pictures.");
			return;
		}

		if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
			toast.error("Screen capture is not supported in this browser. Upload or paste a screenshot instead.");
			return;
		}

		setCapturingScreen(true);
		setErrorMessage("");

		let stream = null;
		let video = null;

		try {
			stream = await navigator.mediaDevices.getDisplayMedia({
				video: { mediaSource: "screen" },
			});

			video = document.createElement("video");
			video.srcObject = stream;
			video.muted = true;
			video.playsInline = true;

			await new Promise((resolve, reject) => {
				video.onloadedmetadata = () => {
					video.play().then(resolve).catch(reject);
				};
				// Timeout safety in case metadata event does not fire
				setTimeout(resolve, 500);
			});

			const originalWidth = video.videoWidth || 1280;
			const originalHeight = video.videoHeight || 720;

			let targetWidth = originalWidth;
			let targetHeight = originalHeight;
			if (targetWidth > 1280) {
				const scale = 1280 / targetWidth;
				targetWidth = 1280;
				targetHeight = Math.round(originalHeight * scale);
			}

			const canvas = document.createElement("canvas");
			canvas.width = targetWidth;
			canvas.height = targetHeight;
			const ctx = canvas.getContext("2d");
			if (ctx) {
				ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
			}

			// Stop sharing before the upload, not after it.
			stream.getTracks().forEach((t) => t.stop());
			const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.7));
			if (!blob) throw new Error("empty capture");
			if (await handleFileUpload([new File([blob], "screen.jpg", { type: "image/jpeg" })])) {
				toast.success("Screen captured.");
			}
		} catch (err) {
			if (err.name !== "NotAllowedError" && err.name !== "AbortError") {
				console.error("Screen capture error:", err);
				toast.error("Could not capture screen. You can paste with Ctrl+V or upload a screenshot.");
			}
		} finally {
			if (stream) {
				stream.getTracks().forEach((t) => t.stop());
			}
			if (video) video.srcObject = null;
			setCapturingScreen(false);
		}
	};

	// Global clipboard paste listener: active whenever modal is open or minimized
	useEffect(() => {
		if (!isOpen) return;

		const handleGlobalPaste = (e) => {
			const items = e.clipboardData?.items;
			if (!items) return;

			const imageFiles = [];
			for (let i = 0; i < items.length; i++) {
				if (items[i].type.indexOf("image") !== -1) {
					const file = items[i].getAsFile();
					if (file) imageFiles.push(file);
				}
			}

			if (imageFiles.length > 0) {
				e.preventDefault();
				handleFileUpload(imageFiles);
				toast.success(
					isMinimized && !asPage
						? "Screenshot attached to minimized draft."
						: "Pasted screenshot attached."
				);
			}
		};

		window.addEventListener("paste", handleGlobalPaste);
		return () => window.removeEventListener("paste", handleGlobalPaste);
	}, [isOpen, isMinimized, asPage, handleFileUpload]);

	const handleAddImageUrl = () => {
		if (!urlInput.trim()) return;
		if (images.length >= 4) {
			setErrorMessage("You can attach a maximum of 4 pictures.");
			return;
		}
		const safeUrl = toSafeHttpUrl(urlInput);
		if (!safeUrl) {
			setErrorMessage("Please enter a valid http:// or https:// image URL.");
			return;
		}
		setErrorMessage("");
		setImages((prev) => [...prev, safeUrl].slice(0, 4));
		setUrlInput("");
		setShowUrlInput(false);
	};

	const handleRemoveImage = (indexToRemove) => {
		setImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
	};

	const handleClearDraft = () => {
		clearDraft();
		setTitle("");
		setDescription("");
		setImages([]);
		setFieldErrors({});
		setErrorMessage("");
		setHasRestoredDraft(false);
		toast.success("Draft cleared.");
	};

	const handleSubmit = async (e) => {
		if (e) e.preventDefault();
		setErrorMessage("");

		const nextErrors = {};
		if (!title.trim() || title.trim().length < 3) {
			nextErrors.title = "Please enter a title (at least 3 characters).";
		}

		if (!description.trim() || description.trim().length < 5) {
			nextErrors.description = "Please enter a description (at least 5 characters).";
		}

		if (!user && guestEmail.trim()) {
			const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
			if (!emailRegex.test(guestEmail.trim())) {
				nextErrors.guestEmail = "Please enter a valid email address.";
			}
		}

		if (Object.keys(nextErrors).length > 0) {
			setFieldErrors(nextErrors);
			return;
		}

		setFieldErrors({});
		setSubmitting(true);
		try {
			const payload = {
				type,
				title: title.trim(),
				description: description.trim(),
				severity: type === "bug" ? severity : "medium",
				pageUrl: pageUrl.trim(),
				userName: user ? (user.username || user.name) : guestName.trim() || "Anonymous Guest",
				userEmail: user ? (user.email || "") : guestEmail.trim() || "",
				images,
			};

			const res = await apiFetch("/api/feedback", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});

			const data = await res.json();

			if (!res.ok) {
				throw new Error(data.message || "Failed to submit feedback.");
			}

			toast.success("Feedback submitted.");
			clearDraft();
			if (asPage) {
				setTitle("");
				setDescription("");
				setImages([]);
				setHasRestoredDraft(false);
				setSubmitted(true);
			} else {
				closeFeedbackModal();
			}
		} catch (err) {
			setErrorMessage(err.message || "Could not submit report. Please try again.");
		} finally {
			setSubmitting(false);
		}
	};

	if (!isOpen) return null;

	const activeCat = CATEGORIES.find((c) => c.id === type) || CATEGORIES[0];
	const ActiveCatIcon = activeCat.icon;

	// Minimized Floating Pill Mode
	if (isMinimized && !asPage) {
		return (
			<Paper
				sx={{
					position: "fixed",
					bottom: { xs: aboveBottomNav(24), md: 24 },
					right: { xs: 16, md: 24 },
					zIndex: 1350,
					display: "flex",
					alignItems: "center",
					gap: 1,
					py: 1,
					px: 1.5,
					bgcolor: "background.paper",
					border: 1,
					borderColor: "divider",
					boxShadow: 6,
					maxWidth: { xs: "calc(100vw - 32px)", sm: 340 },
				}}
			>
				<ButtonBase
					onClick={maximizeFeedbackModal}
					aria-label="Expand bug report draft"
					sx={{
						display: "flex",
						alignItems: "center",
						gap: 1.5,
						minWidth: 0,
						flex: 1,
						textAlign: "left",
						borderRadius: 1,
						px: 0.5,
						py: 0.25,
						"&:hover": {
							bgcolor: "action.hover",
						},
					}}
				>
					<ActiveCatIcon fontSize="small" sx={{ color: `${activeCat.colorKey}.main`, flexShrink: 0 }} />
					<Box sx={{ minWidth: 0, flex: 1 }}>
						<Typography variant="subtitle2" noWrap>
							{title.trim() ? title.trim() : `${activeCat.label} (Draft)`}
						</Typography>
						<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
							{images.length > 0
								? `${images.length} pic${images.length > 1 ? "s" : ""} · Click to resume`
								: "Click to resume draft"}
						</Typography>
					</Box>
				</ButtonBase>
				<Tooltip title="Expand form">
					<IconButton
						size="small"
						aria-label="Expand form"
						onClick={maximizeFeedbackModal}
						sx={{ color: "text.secondary", minWidth: 40, minHeight: 40 }}
					>
						<OpenInFullIcon fontSize="small" />
					</IconButton>
				</Tooltip>
				<Tooltip title="Close draft">
					<IconButton
						size="small"
						aria-label="Close draft"
						onClick={closeMinimized}
						sx={{ color: "text.secondary", minWidth: 40, minHeight: 40, "&:hover": { color: "error.main" } }}
					>
						<CloseIcon fontSize="small" />
					</IconButton>
				</Tooltip>
			</Paper>
		);
	}

	const form = (
		<Stack spacing={2}>
			<Typography variant="body2" color="text.secondary">
				Report a bug, request a feature, or share feedback with the club team.
			</Typography>

			{/* Non-blocking UX Tip */}
			<Box
				sx={{
					p: 1.5,
					bgcolor: "action.hover",
					border: 1,
					borderColor: "divider",
					borderRadius: 1,
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 1,
				}}
			>
				<Typography variant="caption" color="text.secondary">
					{asPage ? "Press " : "Minimize to inspect the page, or press "}<strong>Ctrl+V</strong> anywhere to attach a screenshot.
				</Typography>
				{(title || description || images.length > 0) && (
					<Button
						size="small"
						color="inherit"
						onClick={handleClearDraft}
						sx={{ flexShrink: 0 }}
					>
						Clear draft
					</Button>
				)}
			</Box>

			{errorMessage && (
				<Alert severity="error">
					{errorMessage}
				</Alert>
			)}

			{/* Category Selector */}
			<Box>
				<Typography variant="overline" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
					Submission Category
				</Typography>
				<Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
					{CATEGORIES.map((cat) => {
						const Icon = cat.icon;
						const isSelected = type === cat.id;
						return (
							<Chip
								key={cat.id}
								icon={<Icon fontSize="small" />}
								label={cat.label}
								clickable
								onClick={() => setType(cat.id)}
								color={isSelected ? "primary" : "default"}
								variant={isSelected ? "filled" : "outlined"}
							/>
						);
					})}
				</Stack>
			</Box>

			{/* Severity Selector (Shown for Bug Reports) */}
			{type === "bug" && (
				<Box>
					<Typography variant="overline" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
						Severity Level
					</Typography>
					<Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
						{SEVERITIES.map((sev) => {
							const isSelected = severity === sev.id;
							return (
								<Chip
									key={sev.id}
									label={`${sev.label} (${sev.desc})`}
									clickable
									onClick={() => setSeverity(sev.id)}
									size="small"
									color={isSelected ? sev.color : "default"}
									variant={isSelected ? "filled" : "outlined"}
								/>
							);
						})}
					</Stack>
				</Box>
			)}

			{/* Title / Subject Input */}
			<TextField
				fullWidth
				size="small"
				required
				label="Subject / Title"
				placeholder={
					type === "bug"
						? "e.g., Tournament registration button gives a 404 error"
						: type === "feature"
							? "e.g., Add doubles round-robin bracket view"
							: "e.g., Suggestion for court queue clarity"
				}
				value={title}
				onChange={(e) => {
					setTitle(e.target.value);
					if (fieldErrors.title) setFieldErrors((prev) => ({ ...prev, title: "" }));
				}}
				error={Boolean(fieldErrors.title)}
				slotProps={{ htmlInput: { maxLength: 150 } }}
				helperText={fieldErrors.title || `${title.length}/150 characters`}
			/>

			{/* Description Input */}
			<TextField
				fullWidth
				size="small"
				required
				multiline
				rows={4}
				label="Detailed Description"
				placeholder={
					type === "bug"
						? "What happened? What were you doing right before the bug occurred?"
						: "Describe the suggestion, idea, or feedback in detail..."
				}
				value={description}
				onChange={(e) => {
					setDescription(e.target.value);
					if (fieldErrors.description) setFieldErrors((prev) => ({ ...prev, description: "" }));
				}}
				error={Boolean(fieldErrors.description)}
				slotProps={{ htmlInput: { maxLength: 3000 } }}
				helperText={fieldErrors.description || `${description.length}/3000 characters`}
			/>

			{/* Attach Pictures / Screenshots */}
			<Box>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap", mb: 1 }}>
					<Typography variant="overline" color="text.secondary">
						Pictures &amp; Screenshots ({images.length}/4)
					</Typography>
					<Typography variant="caption" color="text.secondary">
						Paste screenshot with Ctrl+V
					</Typography>
				</Box>

				<Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
					<input
						ref={fileInputRef}
						type="file"
						accept="image/*"
						multiple
						id="feedback-image-upload"
						style={{ display: "none" }}
						onChange={(e) => {
							handleFileUpload(e.target.files);
							e.target.value = "";
						}}
					/>
					<Button
						variant="outlined"
						size="small"
						onClick={() => fileInputRef.current?.click()}
						disabled={uploadingImage || capturingScreen || images.length >= 4}
						startIcon={uploadingImage ? <CircularProgress size={16} /> : <AddPhotoAlternateIcon />}
						sx={{ minHeight: { xs: 44, md: 40 } }}
					>
						{uploadingImage ? "Uploading..." : "Upload Picture"}
					</Button>

					<Button
						variant="outlined"
						size="small"
						disabled={capturingScreen || uploadingImage || images.length >= 4}
						startIcon={capturingScreen ? <CircularProgress size={16} /> : <CameraAltIcon />}
						onClick={handleCaptureScreen}
						sx={{ minHeight: 40 }}
					>
						{capturingScreen ? "Capturing..." : "Capture Screen"}
					</Button>

					<Button
						variant="text"
						size="small"
						color="inherit"
						onClick={() => setShowUrlInput(!showUrlInput)}
						disabled={images.length >= 4}
						startIcon={<LinkIcon />}
						sx={{ minHeight: 40 }}
					>
						Add via URL
					</Button>
				</Stack>

				{showUrlInput && (
					<Box sx={{ display: "flex", gap: 1, mt: 1.5, alignItems: "flex-start" }}>
						<TextField
							size="small"
							fullWidth
							label="Image URL"
							placeholder="https://example.com/screenshot.png"
							value={urlInput}
							onChange={(e) => setUrlInput(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !isComposingKey(e)) {
									e.preventDefault();
									handleAddImageUrl();
								}
							}}
						/>
						<Button variant="contained" size="small" onClick={handleAddImageUrl} sx={{ minHeight: 40 }}>
							Add
						</Button>
					</Box>
				)}

				{images.length > 0 && (
					<Stack direction="row" spacing={1.5} useFlexGap sx={{ mt: 1.5, flexWrap: "wrap" }}>
						{images.map((imgUrl, idx) => (
							<Box
								key={idx}
								sx={{
									position: "relative",
									width: 88,
									height: 88,
									borderRadius: 1,
									overflow: "hidden",
									border: 1,
									borderColor: "divider",
									bgcolor: "background.default",
								}}
							>
								<Box
									component="img"
									src={imgUrl}
									alt={`Attachment ${idx + 1}`}
									sx={{ width: "100%", height: "100%", objectFit: "cover" }}
								/>
								<IconButton
									size="small"
									onClick={() => handleRemoveImage(idx)}
									aria-label={`Remove picture ${idx + 1}`}
									sx={{
										position: "absolute",
										top: 2,
										right: 2,
										bgcolor: "background.paper",
										color: "text.primary",
										border: 1,
										borderColor: "divider",
										width: 36,
										height: 36,
										"&:hover": {
											bgcolor: "error.main",
											color: "error.contrastText",
											borderColor: "error.main",
										},
									}}
								>
									<CloseIcon sx={{ fontSize: 18 }} />
								</IconButton>
							</Box>
						))}
					</Stack>
				)}
			</Box>

			{/* Auto-Captured Page Context */}
			<Box
				sx={{
					p: 1.5,
					borderRadius: 1,
					bgcolor: "action.hover",
					border: 1,
					borderColor: "divider",
					display: "flex",
					alignItems: "center",
					gap: 1,
				}}
			>
				<LocationOnOutlinedIcon fontSize="small" sx={{ color: "text.secondary", flexShrink: 0 }} aria-hidden="true" />
				<Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1, overflowWrap: "anywhere" }}>
					<strong>Detected Location:</strong> {pageUrl || "/"}
				</Typography>
			</Box>

			{/* Submitter Info */}
			<Box>
				{user ? (
					<Box
						sx={{
							p: 1.5,
							borderRadius: 1,
							border: 1,
							borderColor: "divider",
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							gap: 1,
							flexWrap: "wrap",
						}}
					>
						<Typography variant="body2" color="text.secondary">
							Submitting as: <strong>{user.username || user.name || "Member"}</strong> ({user.email})
						</Typography>
						<Chip size="small" label="Authenticated" color="success" variant="outlined" />
					</Box>
				) : (
					<Stack spacing={1.5}>
						<Typography variant="overline" color="text.secondary">
							Your Contact Details (Optional)
						</Typography>
						<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
							<TextField
								fullWidth
								size="small"
								label="Your Name (Optional)"
								placeholder="e.g. Patriot Shuttler"
								value={guestName}
								onChange={(e) => setGuestName(e.target.value)}
							/>
							<TextField
								fullWidth
								size="small"
								label="Email (Optional, for reply)"
								placeholder="e.g. you@gmu.edu"
								value={guestEmail}
								onChange={(e) => {
									setGuestEmail(e.target.value);
									if (fieldErrors.guestEmail) setFieldErrors((prev) => ({ ...prev, guestEmail: "" }));
								}}
								error={Boolean(fieldErrors.guestEmail)}
								helperText={fieldErrors.guestEmail || ""}
							/>
						</Stack>
					</Stack>
				)}
			</Box>
		</Stack>
	);

	const submitButton = (
		<Button
			onClick={handleSubmit}
			variant="contained"
			color="primary"
			disabled={submitting || uploadingImage}
			sx={{ minHeight: { xs: 44, md: 36 } }}
			startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <SendIcon fontSize="small" />}
		>
			{submitting ? "Sending..." : "Submit Report"}
		</Button>
	);

	if (asPage) {
		return (
			<Box sx={{ maxWidth: 640, mx: "auto" }}>
				<PageHeader title={submitted ? "Thank you" : "Feedback & Report Bug"} />
				<Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
					{submitted ? (
						<Stack spacing={2} sx={{ alignItems: "flex-start" }}>
							<Alert severity="success" sx={{ width: "100%" }}>
								Your report was sent. You can close this tab.
							</Alert>
							<Button variant="outlined" onClick={() => setSubmitted(false)}>
								Send another report
							</Button>
						</Stack>
					) : (
						<>
							{form}
							<Box sx={{ display: "flex", justifyContent: "flex-end", mt: 3 }}>{submitButton}</Box>
						</>
					)}
				</Paper>
			</Box>
		);
	}

	// Expanded Dialog Mode (fullScreen on phones; non-blocking docked dialog on desktop)
	return (
		<Dialog
			open={isOpen}
			onClose={closeFeedbackModal}
			fullScreen={fullScreen}
			hideBackdrop={!fullScreen}
			disableScrollLock={!fullScreen}
			disableEnforceFocus={!fullScreen}
			maxWidth="sm"
			fullWidth
			aria-labelledby="feedback-dialog-title"
			slotProps={
				fullScreen
					? undefined
					: {
						paper: {
							sx: {
								position: "fixed",
								bottom: 24,
								right: 24,
								m: 0,
								width: 540,
								maxHeight: "82vh",
								border: 1,
								borderColor: "divider",
							},
						},
					}
			}
		>
			<DialogTitle
				id="feedback-dialog-title"
				sx={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					gap: 1,
					pt: fullScreen ? "calc(16px + env(safe-area-inset-top))" : undefined,
				}}
			>
				<Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flexWrap: "wrap" }}>
					<span>Feedback &amp; Issue Reporting</span>
					{hasRestoredDraft && (
						<Chip
							size="small"
							label="Draft Restored"
							color="warning"
							variant="outlined"
						/>
					)}
				</Box>
				<Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
					<Tooltip title="Minimize to floating bar">
						<IconButton
							onClick={minimizeFeedbackModal}
							aria-label="Minimize report form"
							sx={{ color: "text.secondary", minWidth: { xs: 44, md: 34 }, minHeight: { xs: 44, md: 34 } }}
						>
							<RemoveIcon fontSize="small" />
						</IconButton>
					</Tooltip>
					<Tooltip title="Close dialog">
						<IconButton
							onClick={closeFeedbackModal}
							aria-label="Close feedback dialog"
							edge="end"
							sx={{ color: "text.secondary", minWidth: { xs: 44, md: 34 }, minHeight: { xs: 44, md: 34 } }}
						>
							<CloseIcon fontSize="small" />
						</IconButton>
					</Tooltip>
				</Stack>
			</DialogTitle>

			<DialogContent dividers>{form}</DialogContent>

			<DialogActions sx={{ pb: fullScreen ? "calc(12px + env(safe-area-inset-bottom))" : undefined }}>
				<Button onClick={closeFeedbackModal} color="inherit" disabled={submitting} sx={{ minHeight: { xs: 44, md: 36 } }}>
					Cancel
				</Button>
				{submitButton}
			</DialogActions>
		</Dialog>
	);
}
