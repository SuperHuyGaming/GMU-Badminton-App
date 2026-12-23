// client/src/components/messages/messageUtils.test.js
import { describe, it, expect } from "vitest";
import {
	chatText,
	parseSingleUrl,
	isImageUrl,
	isPhotoMessage,
	isAttachmentUrl,
	formatMessagePreview,
	formatInboxPreview,
	splitTextWithLinks,
	mergeServerAndLiveMessages,
} from "./messageUtils";

describe("URL classification in messageUtils", () => {
	it("detects single image URLs including Cloudinary image uploads", () => {
		expect(isImageUrl("https://res.cloudinary.com/demo/image/upload/v1234/photo.jpg")).toBe(true);
		expect(isImageUrl("https://res.cloudinary.com/demo/image/upload/v1234/no_ext")).toBe(true);
		expect(isImageUrl("  https://res.cloudinary.com/demo/image/upload/v1/smash.webp  ")).toBe(true);
	});

	it("does NOT treat an image on any other site as a photo", () => {
		expect(isImageUrl("https://example.com/court.png?width=800")).toBe(false);
		expect(isImageUrl("https://res.cloudinary.com/demo/image/fetch/https://example.com/court.png")).toBe(false);
		expect(formatMessagePreview("https://example.com/court.png")).toBe("Sent a link");
	});

	it("shows a picture only when the server says it is one of our own uploads", () => {
		const content = "https://res.cloudinary.com/demo/image/upload/v1/court.jpg";
		expect(isPhotoMessage({ content, isPhoto: true })).toBe(true);
		expect(isPhotoMessage({ content })).toBe(false);
		expect(isPhotoMessage({ content, isPhoto: true, isDeletedByAdmin: true })).toBe(false);
		expect(isPhotoMessage({ content: "https://tracker.example/pixel.png", isPhoto: true })).toBe(false);
		// Group messages carry a kind instead.
		expect(isPhotoMessage({ content, kind: "photo" })).toBe(true);
		expect(isPhotoMessage({ content, kind: "text" })).toBe(false);
		expect(isPhotoMessage(null)).toBe(false);
	});

	it("does NOT treat text mentioning cloudinary.com or text containing an image URL as an image", () => {
		expect(isImageUrl("check out cloudinary.com")).toBe(false);
		expect(isImageUrl("https://example.com check cloudinary.com")).toBe(false);
		expect(isImageUrl("Look at https://res.cloudinary.com/demo/image/upload/v1/pic.jpg")).toBe(false);
		expect(isImageUrl("https://res.cloudinary.com/demo/image/upload/a.jpg https://res.cloudinary.com/demo/image/upload/b.jpg")).toBe(false);
		expect(isImageUrl("https://cloudinary.com/pricing")).toBe(false);
	});

	it("classifies video and file URLs as attachments, not images", () => {
		const videoUrl = "https://res.cloudinary.com/demo/video/upload/v1/rally.mp4";
		const rawFileUrl = "https://res.cloudinary.com/demo/raw/upload/v1/schedule.pdf";
		const pdfUrl = "https://example.com/files/bracket.pdf?dl=1";

		expect(isAttachmentUrl(videoUrl)).toBe(true);
		expect(isImageUrl(videoUrl)).toBe(false);
		expect(isAttachmentUrl(rawFileUrl)).toBe(true);
		expect(isImageUrl(rawFileUrl)).toBe(false);
		expect(isAttachmentUrl(pdfUrl)).toBe(true);
		expect(isImageUrl(pdfUrl)).toBe(false);
	});

	it("parses only single valid http/https URLs", () => {
		expect(parseSingleUrl("https://recreation.gmu.edu/facilities-hours/")).not.toBeNull();
		expect(parseSingleUrl("Check https://recreation.gmu.edu/facilities-hours/")).toBeNull();
		expect(parseSingleUrl("javascript:alert(1)")).toBeNull();
	});
});

describe("text the server's filter escaped", () => {
	it("shows < and > as they were typed", () => {
		expect(chatText("I &lt;3 this, 5 &gt; 4")).toBe("I <3 this, 5 > 4");
		expect(chatText(undefined)).toBeUndefined();
	});

	it("decodes once and leaves everything else alone", () => {
		expect(chatText("&amp;lt;")).toBe("&amp;lt;");
		expect(chatText("&amp;amp;lt; &quot; &#60; & R&D")).toBe("&amp;amp;lt; &quot; &#60; & R&D");
		for (const text of ["&&lt;lt;", "&l&lt;t;", "&lt;b&gt;"]) expect(chatText(chatText(text))).toBe(chatText(text));
	});

	it("uses the typed text in previews", () => {
		expect(formatMessagePreview("I &lt;3 this")).toBe("I <3 this");
		expect(formatMessagePreview({ content: "&lt;3" }, { isMine: true })).toBe("You: <3");
	});
});

describe("formatMessagePreview and formatInboxPreview", () => {
	const photoUrl = "https://res.cloudinary.com/demo/image/upload/v123/court.jpg";
	const videoUrl = "https://res.cloudinary.com/demo/video/upload/v123/clip.mp4";
	const pdfUrl = "https://example.com/rules.pdf";
	const linkUrl = "https://recreation.gmu.edu/facilities-hours/";

	it("formats photo, link, and attachment messages without raw URLs or doubled You prefix", () => {
		expect(formatMessagePreview(photoUrl)).toBe("Sent a photo");
		expect(formatMessagePreview(photoUrl, { isMine: true })).toBe("You sent a photo");

		expect(formatMessagePreview(linkUrl)).toBe("Sent a link");
		expect(formatMessagePreview(linkUrl, { isMine: true })).toBe("You sent a link");

		expect(formatMessagePreview(videoUrl)).toBe("Sent an attachment");
		expect(formatMessagePreview(videoUrl, { isMine: true })).toBe("You sent an attachment");
		expect(formatMessagePreview(pdfUrl)).toBe("Sent an attachment");
		expect(formatMessagePreview(pdfUrl, { isMine: true })).toBe("You sent an attachment");
	});

	it("keeps text for messages that merely contain a URL", () => {
		const msg = `Check schedule at ${linkUrl}`;
		expect(formatMessagePreview(msg)).toBe(msg);
		expect(formatMessagePreview(msg, { isMine: true })).toBe(`You: ${msg}`);

		const cloudinaryMention = "We host images on cloudinary.com now";
		expect(formatMessagePreview(cloudinaryMention)).toBe(cloudinaryMention);
		expect(formatMessagePreview(cloudinaryMention, { isMine: true })).toBe(`You: ${cloudinaryMention}`);
	});

	it("formats conversation previews consistently for own and partner messages", () => {
		expect(
			formatInboxPreview({ lastMessage: { content: photoUrl, sender: { _id: "me" } } }, "me")
		).toBe("You sent a photo");
		expect(
			formatInboxPreview({ lastMessage: { content: photoUrl, sender: { _id: "them" } } }, "me")
		).toBe("Sent a photo");
		expect(
			formatInboxPreview({ lastMessage: { content: linkUrl, sender: { _id: "me" } } }, "me")
		).toBe("You sent a link");
		expect(
			formatInboxPreview({ lastMessage: { content: pdfUrl, sender: { _id: "them" } } }, "me")
		).toBe("Sent an attachment");
		expect(
			formatInboxPreview({ lastMessage: { content: "See you at 7", sender: { _id: "me" } } }, "me")
		).toBe("You: See you at 7");
		expect(
			formatInboxPreview({ lastMessage: { content: photoUrl, isDeletedByAdmin: true, sender: { _id: "them" } } }, "me")
		).toBe("Message removed");
	});
});

describe("splitTextWithLinks", () => {
	it("splits ordinary URLs out of text and preserves trailing punctuation", () => {
		expect(splitTextWithLinks("Meet at court 2")).toEqual([{ type: "text", value: "Meet at court 2" }]);
		expect(splitTextWithLinks("See https://recreation.gmu.edu/hours.")).toEqual([
			{ type: "text", value: "See " },
			{ type: "link", value: "https://recreation.gmu.edu/hours", href: "https://recreation.gmu.edu/hours" },
			{ type: "text", value: "." },
		]);
		expect(splitTextWithLinks("(https://en.wikipedia.org/wiki/Badminton_(sport))")).toEqual([
			{ type: "text", value: "(" },
			{
				type: "link",
				value: "https://en.wikipedia.org/wiki/Badminton_(sport)",
				href: "https://en.wikipedia.org/wiki/Badminton_(sport)",
			},
			{ type: "text", value: ")" },
		]);
	});
});

describe("mergeServerAndLiveMessages", () => {
	it("deduplicates 'I <3 badminton' when the server returns HTML-escaped entities", () => {
		const now = "2026-12-10T10:00:00Z";
		const serverMessages = [
			{ _id: "msg-heart", sender: { _id: "me" }, receiver: { _id: "alice" }, content: "I &lt;3 badminton", timestamp: now },
		];
		const existingMessages = [
			{ _id: "temp-heart", sender: { _id: "me" }, receiver: { _id: "alice" }, content: "I <3 badminton", status: "sending", timestamp: now },
		];

		const merged = mergeServerAndLiveMessages(serverMessages, [], existingMessages, "me");
		expect(merged).toHaveLength(1);
		expect(merged[0]._id).toBe("msg-heart");
	});
});
