import { describe, it, expect } from "vitest";
import { toSafeHttpUrl, toSafeDownloadUrl, toSafeImageSrc } from "./safeUrl";

describe("safeUrl helpers", () => {
	it("allows only http and https addresses in toSafeHttpUrl", () => {
		expect(toSafeHttpUrl("https://example.com/register")).toBe("https://example.com/register");
		expect(toSafeHttpUrl("  http://example.com/open  ")).toBe("http://example.com/open");
		expect(toSafeHttpUrl("data:text/plain;base64,SGVsbG8=")).toBeNull();
		expect(toSafeHttpUrl("ftp://example.com/file.png")).toBeNull();
		expect(toSafeHttpUrl("customapp://open")).toBeNull();
		expect(toSafeHttpUrl("/uploads/file.png")).toBeNull();
		expect(toSafeHttpUrl("//example.com/file.png")).toBeNull();
		expect(toSafeHttpUrl("")).toBeNull();
		expect(toSafeHttpUrl(null)).toBeNull();
	});

	it("allows http, https, and same-origin relative paths in toSafeDownloadUrl", () => {
		expect(toSafeDownloadUrl("https://example.com/photo.jpg")).toBe("https://example.com/photo.jpg");
		expect(toSafeDownloadUrl("/uploads/photo.jpg")).toBe("/uploads/photo.jpg");
		expect(toSafeDownloadUrl("//example.com/photo.jpg")).toBeNull();
		// Browsers read a backslash as a slash, so this is another site too.
		expect(toSafeDownloadUrl("/\\example.com/photo.jpg")).toBeNull();
		expect(toSafeDownloadUrl("data:image/png;base64,iVBORw0KGgo=")).toBeNull();
		expect(toSafeDownloadUrl("ftp://example.com/photo.jpg")).toBeNull();
	});

	it("allows http, https, relative paths, and raster image data URIs in toSafeImageSrc", () => {
		expect(toSafeImageSrc("https://example.com/pic.png")).toBe("https://example.com/pic.png");
		expect(toSafeImageSrc("/uploads/pic.png")).toBe("/uploads/pic.png");
		expect(toSafeImageSrc("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe("data:image/jpeg;base64,/9j/4AAQSkZJRg==");
		expect(toSafeImageSrc("data:image/png;base64,iVBORw0KGgo=")).toBe("data:image/png;base64,iVBORw0KGgo=");
		expect(toSafeImageSrc("data:text/plain;base64,SGVsbG8=")).toBeNull();
		expect(toSafeImageSrc("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBeNull();
		expect(toSafeImageSrc("ftp://example.com/pic.png")).toBeNull();
	});
});
