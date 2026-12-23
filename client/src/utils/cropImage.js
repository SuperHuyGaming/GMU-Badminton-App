export const createImage = (url) =>
	new Promise((resolve, reject) => {
		const image = new Image();
		image.addEventListener("load", () => resolve(image));
		image.addEventListener("error", (error) => reject(error));
		image.setAttribute("crossOrigin", "anonymous");
		image.src = url;
	});

// Scale (width, height) down to fit inside maxWidth x maxHeight, keeping the shape. Never upscales.
export function fitWithin(width, height, maxWidth, maxHeight) {
	const scale = Math.min(1, maxWidth / width, maxHeight / height);
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale)),
	};
}

/**
 * Cut `pixelCrop` (in the original photo's pixels) out of `imageSrc` and return a JPEG blob.
 * Only the cropped area is drawn, straight into a canvas no bigger than maxWidth x maxHeight,
 * so a 12 MP phone photo no longer means painting and copying the whole picture.
 */
export default async function getCroppedImg(
	imageSrc,
	pixelCrop,
	{ maxWidth = 2048, maxHeight = 2048, type = "image/jpeg", quality = 0.9 } = {}
) {
	const image = await createImage(imageSrc);
	const { width, height } = fitWithin(pixelCrop.width, pixelCrop.height, maxWidth, maxHeight);

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	// A JPEG has no see-through parts: without this they turn black.
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, width, height);
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(image, pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height, 0, 0, width, height);

	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(file) => (file ? resolve(file) : reject(new Error("Canvas is empty"))),
			type,
			quality
		);
	});
}
