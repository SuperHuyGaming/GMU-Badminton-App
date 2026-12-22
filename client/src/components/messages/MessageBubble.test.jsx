// client/src/components/messages/MessageBubble.test.jsx
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import MessageBubble from "./MessageBubble";

describe("MessageBubble photo viewer and clickable links", () => {
	const photoUrl = "https://res.cloudinary.com/demo/image/upload/v1/court_photo.jpg";
	const partner = { _id: "p1", name: "Alex Chen", profilePic: "" };

	it("opens full-screen MediaLightbox when clicking or pressing Enter on a photo message and closes on Escape / X", () => {
		render(
			<MessageBubble
				message={{ _id: "m1", content: photoUrl, isPhoto: true, timestamp: "2026-11-01T12:00:00Z" }}
				isMe={false}
				partner={partner}
			/>
		);

		const photoBtn = screen.getByRole("button", { name: "View photo from Alex Chen" });
		expect(photoBtn).toBeInTheDocument();

		// Open via keyboard Enter
		fireEvent.keyDown(photoBtn, { key: "Enter" });
		const lightboxImg = screen.getByAltText("Media attachment 1");
		expect(lightboxImg).toHaveAttribute("src", photoUrl);

		// Close via Escape
		fireEvent.keyDown(window, { key: "Escape" });
		expect(screen.queryByAltText("Media attachment 1")).not.toBeInTheDocument();

		// Open via click and close via X button
		fireEvent.click(photoBtn);
		expect(screen.getByAltText("Media attachment 1")).toBeInTheDocument();
		const closeBtn = screen.getByRole("button", { name: "Close fullscreen gallery" });
		fireEvent.click(closeBtn);
		expect(screen.queryByAltText("Media attachment 1")).not.toBeInTheDocument();
	});

	it("delegates to onOpenPhoto when provided", () => {
		const onOpenPhoto = vi.fn();
		const msg = { _id: "m2", content: photoUrl, isPhoto: true, timestamp: "2026-11-01T12:00:00Z" };
		render(
			<MessageBubble
				message={msg}
				isMe={true}
				partner={partner}
				onOpenPhoto={onOpenPhoto}
			/>
		);

		fireEvent.click(screen.getByRole("button", { name: "View photo from You" }));
		expect(onOpenPhoto).toHaveBeenCalledWith(msg);
	});

	it.each([
		"https://tracker.example/pixel.png",
		"https://res.cloudinary.com/someone-else/image/upload/v1/pixel.png",
	])("keeps the picture address %s a link, so its owner can't see who opened the chat", (content) => {
		const { container } = render(
			<MessageBubble message={{ _id: "m4", content, timestamp: "2026-11-01T12:00:00Z" }} isMe={false} partner={partner} />
		);
		expect(container.querySelector(`img[src="${content}"]`)).toBeNull();
		expect(screen.queryByRole("button", { name: /view photo/i })).not.toBeInTheDocument();
		expect(screen.getByRole("link", { name: content })).toHaveAttribute("href", content);
	});

	const show = (content) => render(
		<MessageBubble message={{ _id: "m5", content, timestamp: "2026-11-01T12:00:00Z" }} isMe={false} partner={partner} />
	);

	it("shows <3 as typed, on screen and to screen readers", () => {
		show("I &lt;3 this");
		expect(screen.getByText("I <3 this")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /I <3 this/ })).toBeInTheDocument();
	});

	it("shows typed HTML as words, never as part of the page", () => {
		const { container } = show("&lt;img src=x onerror=alert(1)&gt;");
		expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
		expect(container.querySelector('img[src="x"]')).toBeNull();
	});

	it.each([
		["&lt;https://a.example/x&gt;", "https://a.example/x"],
		["https://a.example/x&lt;b", "https://a.example/x"],
		["https://a.example&lt;@evil.example", "https://a.example"],
		["https://a.example/?q=&amp;lt;b", "https://a.example/?q=&amp;lt;b"],
	])("links %s to exactly the address it shows", (content, address) => {
		show(content);
		const link = screen.getByRole("link");
		expect(link.textContent).toBe(address);
		expect(new URL(link.textContent).href).toBe(link.href);
	});

	it("renders ordinary links as clickable anchors and does not treat cloudinary mentions as photos", () => {
		render(
			<MessageBubble
				message={{
					_id: "m3",
					content: "Schedule is at https://recreation.gmu.edu/facilities-hours/ (not cloudinary.com)",
					timestamp: "2026-11-01T12:00:00Z",
				}}
				isMe={false}
				partner={partner}
			/>
		);

		expect(screen.queryByRole("img", { name: "Shared attachment" })).not.toBeInTheDocument();
		const link = screen.getByRole("link", { name: "https://recreation.gmu.edu/facilities-hours/" });
		expect(link).toHaveAttribute("href", "https://recreation.gmu.edu/facilities-hours/");
		expect(link).toHaveAttribute("target", "_blank");
	});
});
