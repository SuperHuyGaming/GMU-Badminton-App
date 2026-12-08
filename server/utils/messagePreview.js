// server/utils/messagePreview.js
const IMAGE_EXT_RE = /\.(jpeg|jpg|gif|png|webp|avif|heic|heif|bmp|svg)$/i;
const ATTACHMENT_EXT_RE = /\.(mp4|mov|webm|m4v|avi|mkv|ogv|mp3|wav|m4a|ogg|aac|flac|pdf|doc|docx|xls|xlsx|ppt|pptx|csv|txt|zip|rar|7z|tar|gz|ics|rtf)$/i;

function parseSingleUrl(value) {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed || /\s/.test(trimmed)) return null;
	if (!/^https?:\/\//i.test(trimmed)) return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
		if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
			return null;
		}
		return parsed;
	} catch {
		return null;
	}
}

function isAttachmentUrl(value) {
	const parsed = parseSingleUrl(value);
	if (!parsed) return false;
	const host = parsed.hostname.toLowerCase();
	const pathname = parsed.pathname;
	if (ATTACHMENT_EXT_RE.test(pathname)) return true;
	if (
		(host === "cloudinary.com" || host.endsWith(".cloudinary.com")) &&
		/\/(video|raw)\/upload\//i.test(pathname)
	) {
		return true;
	}
	return false;
}

function isImageUrl(value) {
	const parsed = parseSingleUrl(value);
	if (!parsed) return false;
	if (isAttachmentUrl(value)) return false;
	const host = parsed.hostname.toLowerCase();
	const pathname = parsed.pathname;
	if (IMAGE_EXT_RE.test(pathname)) return true;
	if (host === "res.cloudinary.com" && pathname.length > 1) return true;
	return false;
}

function formatMessagePushBody(content, maxLength = 50) {
	if (typeof content !== "string") return "";
	const trimmed = content.trim();
	if (!trimmed) return "";
	if (isImageUrl(trimmed)) return "Sent a photo";
	if (isAttachmentUrl(trimmed)) return "Sent an attachment";
	if (parseSingleUrl(trimmed)) return "Sent a link";
	return trimmed.length > maxLength ? `${trimmed.substring(0, maxLength)}...` : trimmed;
}

module.exports = {
	parseSingleUrl,
	isAttachmentUrl,
	isImageUrl,
	formatMessagePushBody,
};
