import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ImageCropModal from "./ImageCropModal";
import getCroppedImg from "../../utils/cropImage";

vi.mock("../../utils/cropImage", () => ({ default: vi.fn(async () => new Blob(["x"], { type: "image/jpeg" })) }));

// Give the preview image a laid-out size (jsdom has no layout) and fire its load event.
function loadPreview({ width = 600, height = 400, naturalWidth = 3000, naturalHeight = 2000 } = {}) {
	const img = screen.getByAltText("Crop preview");
	Object.defineProperty(img, "width", { configurable: true, value: width });
	Object.defineProperty(img, "height", { configurable: true, value: height });
	Object.defineProperty(img, "naturalWidth", { configurable: true, value: naturalWidth });
	Object.defineProperty(img, "naturalHeight", { configurable: true, value: naturalHeight });
	fireEvent.load(img);
	return img;
}

const renderModal = (props = {}) =>
	render(
		<ImageCropModal open imageSrc="blob:photo" onClose={() => {}} onCropComplete={() => {}} {...props} />
	);

describe("ImageCropModal", () => {
	beforeEach(() => vi.mocked(getCroppedImg).mockClear());

	it("shows a calm, non-animated crop frame (no marching ants, no third lines)", () => {
		const { container } = renderModal({ variant: "cover" });
		loadPreview();
		const root = container.ownerDocument.querySelector(".ReactCrop");
		expect(root).toHaveClass("ReactCrop--no-animate");
		expect(container.ownerDocument.querySelector(".ReactCrop__rule-of-thirds-hz")).toBeNull();
	});

	it("crops the profile picture as a fixed circle", () => {
		const { container } = renderModal({ variant: "avatar" });
		loadPreview();
		const root = container.ownerDocument.querySelector(".ReactCrop");
		expect(root).toHaveClass("ReactCrop--circular-crop");
		expect(root).toHaveClass("ReactCrop--fixed-aspect");
	});

	it("crops the cover photo at a fixed wide shape", () => {
		const { container } = renderModal({ variant: "cover" });
		loadPreview();
		const root = container.ownerDocument.querySelector(".ReactCrop");
		expect(root).toHaveClass("ReactCrop--fixed-aspect");
		expect(root).not.toHaveClass("ReactCrop--circular-crop");
	});

	it("says so when a photo can't be opened, and doesn't save the frame of the one before", async () => {
		const { rerender } = renderModal();
		loadPreview();
		await waitFor(() => expect(screen.getByRole("button", { name: /save photo/i })).toBeEnabled());
		rerender(<ImageCropModal open imageSrc="blob:heic" onClose={() => {}} onCropComplete={() => {}} />);
		fireEvent.error(screen.getByAltText("Crop preview"));
		expect(screen.getByRole("alert")).toHaveTextContent("Try a JPEG or PNG");
		expect(screen.getByRole("button", { name: /save photo/i })).toBeDisabled();
	});

	it("says so when cropping fails", async () => {
		const onCropComplete = vi.fn();
		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(getCroppedImg).mockRejectedValueOnce(new Error("Canvas is empty"));
		renderModal({ onCropComplete });
		loadPreview();
		const save = screen.getByRole("button", { name: /save photo/i });
		await waitFor(() => expect(save).toBeEnabled());
		fireEvent.click(save);
		expect(await screen.findByRole("alert")).toHaveTextContent("Could not crop this photo");
		expect(onCropComplete).not.toHaveBeenCalled();
	});

	it("starts with a centred frame ready to save, and saves it in the photo's real pixels", async () => {
		const onCropComplete = vi.fn();
		renderModal({ variant: "cover", onCropComplete });
		loadPreview();

		const save = screen.getByRole("button", { name: /save photo/i });
		await waitFor(() => expect(save).toBeEnabled());
		fireEvent.click(save);

		await waitFor(() => expect(onCropComplete).toHaveBeenCalled());
		const [src, pixelCrop, options] = vi.mocked(getCroppedImg).mock.calls[0];
		expect(src).toBe("blob:photo");
		// The initial cover frame is 3:1 and centred; in the 3000x2000 original that is
		// 90% of the width (2700 px) by 900 px, starting 150 px from the left.
		expect(Math.round(pixelCrop.width)).toBe(2700);
		expect(Math.round(pixelCrop.height)).toBe(900);
		expect(Math.round(pixelCrop.x)).toBe(150);
		expect(Math.round(pixelCrop.y)).toBe(550);
		expect(options.maxWidth).toBeLessThanOrEqual(2048);
	});
});
