import { useState, useRef } from "react";
import ReactCrop, { centerCrop, convertToPixelCrop, makeAspectCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { Alert, Dialog, DialogTitle, DialogContent, DialogActions, Button, useMediaQuery, useTheme } from "@mui/material";
import getCroppedImg from "../../utils/cropImage";

// Each photo has one fixed shape, so the frame matches where it is shown, and one output size,
// so a huge phone photo is saved at a sensible resolution.
const VARIANTS = {
	avatar: { aspect: 1, circular: true, output: { maxWidth: 640, maxHeight: 640 } },
	cover: { aspect: 3, circular: false, output: { maxWidth: 1800, maxHeight: 600 } },
};

// A centred frame covering 90% of the photo's limiting side.
function initialCrop(width, height, aspect) {
	const limitByHeight = width / height > aspect;
	return centerCrop(
		makeAspectCrop(limitByHeight ? { unit: "%", height: 90 } : { unit: "%", width: 90 }, aspect, width, height),
		width,
		height
	);
}

export default function ImageCropModal({ open, imageSrc, onClose, onCropComplete, variant = "cover", title = "Crop Image" }) {
	const { aspect, circular, output } = VARIANTS[variant] || VARIANTS.cover;
	const [crop, setCrop] = useState();
	const [completedCrop, setCompletedCrop] = useState(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const imgRef = useRef(null);
	const phone = useMediaQuery(useTheme().breakpoints.down("sm"));

	// Another photo starts over, or the last one's frame would still count.
	const [shownSrc, setShownSrc] = useState(imageSrc);
	if (shownSrc !== imageSrc) {
		setShownSrc(imageSrc);
		setCrop(undefined);
		setCompletedCrop(null);
		setError("");
	}

	const onImageLoad = (e) => {
		const { width, height } = e.currentTarget;
		const start = initialCrop(width, height, aspect);
		setCrop(start);
		// Ready to save straight away, without having to drag first.
		setCompletedCrop(convertToPixelCrop(start, width, height));
	};

	const handleSave = async () => {
		const image = imgRef.current;
		if (!completedCrop || !image) return;
		const scaleX = image.naturalWidth / image.width;
		const scaleY = image.naturalHeight / image.height;
		const pixelCrop = {
			x: completedCrop.x * scaleX,
			y: completedCrop.y * scaleY,
			width: completedCrop.width * scaleX,
			height: completedCrop.height * scaleY,
		};
		setSaving(true);
		setError("");
		try {
			const blob = await getCroppedImg(imageSrc, pixelCrop, output);
			if (!blob) throw new Error("no canvas");
			onCropComplete(blob);
		} catch (e) {
			console.error(e);
			setError("Could not crop this photo. Try another one.");
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog
			open={open}
			onClose={onClose}
			aria-labelledby="crop-image-dialog-title"
			maxWidth="md"
			fullWidth
			fullScreen={phone}
			PaperProps={{ sx: { bgcolor: "background.paper", borderRadius: phone ? 0 : 4, overflow: "hidden" } }}
		>
			<DialogTitle id="crop-image-dialog-title" sx={{ fontWeight: 900, textAlign: "center", py: { xs: 2, sm: 3 }, pt: phone ? "calc(16px + env(safe-area-inset-top))" : undefined }}>
				{title}
			</DialogTitle>
			{error && <Alert severity="error" sx={{ borderRadius: 0 }}>{error}</Alert>}
			<DialogContent
				sx={{
					display: "flex",
					justifyContent: "center",
					alignItems: "center",
					bgcolor: "grey.900",
					minHeight: { xs: 200, sm: 320 },
					p: { xs: 1, sm: 2 },
					overflowY: "auto",
					// A calm, solid frame: no moving dashes, soft handles.
					"& .ReactCrop--no-animate .ReactCrop__crop-selection": {
						outline: "2px solid #fff",
						boxShadow: "0 0 0 1px rgba(0, 0, 0, 0.35)",
					},
					"& .ReactCrop__drag-handle": {
						bgcolor: "#fff",
						border: "none",
						borderRadius: "50%",
					},
				}}
			>
				{imageSrc && (
					<ReactCrop
						className="ReactCrop--no-animate"
						crop={crop}
						onChange={(_, percentCrop) => setCrop(percentCrop)}
						onComplete={(c) => setCompletedCrop(c)}
						aspect={aspect}
						circularCrop={circular}
						keepSelection
						minWidth={60}
						style={{ maxWidth: "100%", maxHeight: "60vh" }}
					>
						<img
							ref={imgRef}
							src={imageSrc}
							onLoad={onImageLoad}
							onError={() => setError("This photo can't be opened here. Try a JPEG or PNG.")}
							decoding="async"
							draggable={false}
							style={{ maxHeight: "60vh", maxWidth: "100%", display: "block", objectFit: "contain" }}
							alt="Crop preview"
						/>
					</ReactCrop>
				)}
			</DialogContent>
			<DialogActions sx={{ p: { xs: 2, sm: 3 }, pb: phone ? "calc(16px + env(safe-area-inset-bottom))" : undefined, display: "flex", justifyContent: "space-between", bgcolor: "background.paper" }}>
				<Button
					onClick={onClose}
					sx={{ borderRadius: 3, textTransform: "none", fontWeight: "bold", color: "text.primary", px: 3, minHeight: 44 }}
				>
					Cancel
				</Button>
				<Button
					onClick={handleSave}
					variant="contained"
					color="primary"
					sx={{ borderRadius: 3, textTransform: "none", fontWeight: "bold", px: 4, py: 1, minHeight: 44 }}
					disabled={saving || Boolean(error && !crop) || !completedCrop?.width || !completedCrop?.height}
				>
					{saving ? "Saving…" : "Save Photo"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
