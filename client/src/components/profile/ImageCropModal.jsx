import { useState, useRef } from "react";
import ReactCrop, { centerCrop, convertToPixelCrop, makeAspectCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { Dialog, DialogTitle, DialogContent, DialogActions, Button } from "@mui/material";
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
	const imgRef = useRef(null);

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
		try {
			const blob = await getCroppedImg(imageSrc, pixelCrop, output);
			onCropComplete(blob);
		} catch (e) {
			console.error(e);
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog
			open={open}
			onClose={onClose}
			disableRestoreFocus
			aria-labelledby="crop-image-dialog-title"
			maxWidth="md"
			fullWidth
			PaperProps={{ sx: { bgcolor: "background.paper", borderRadius: 4, overflow: "hidden" } }}
		>
			<DialogTitle id="crop-image-dialog-title" sx={{ fontWeight: 900, textAlign: "center", py: 3 }}>
				{title}
			</DialogTitle>
			<DialogContent
				sx={{
					display: "flex",
					justifyContent: "center",
					alignItems: "center",
					bgcolor: "grey.900",
					minHeight: 320,
					p: 2,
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
							decoding="async"
							draggable={false}
							style={{ maxHeight: "60vh", maxWidth: "100%", display: "block", objectFit: "contain" }}
							alt="Crop preview"
						/>
					</ReactCrop>
				)}
			</DialogContent>
			<DialogActions sx={{ p: 3, display: "flex", justifyContent: "space-between", bgcolor: "background.paper" }}>
				<Button
					onClick={onClose}
					sx={{ borderRadius: 3, textTransform: "none", fontWeight: "bold", color: "text.primary", px: 3 }}
				>
					Cancel
				</Button>
				<Button
					onClick={handleSave}
					variant="contained"
					color="primary"
					sx={{ borderRadius: 3, textTransform: "none", fontWeight: "bold", px: 4, py: 1 }}
					disabled={saving || !completedCrop?.width || !completedCrop?.height}
				>
					{saving ? "Saving…" : "Save Photo"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
