// client/src/pages/Messages.chatFixes.test.jsx
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Messages from "./Messages";
import apiFetch from "../utils/api";
import chatCache from "../utils/chatCache";

const ALICE = { id: "user-alice", _id: "user-alice", name: "Alice Tran", profilePic: "" };
const BOB = { _id: "user-bob", name: "Bob Park", profilePic: "" };

vi.mock("../context/AuthContext", () => ({
	useAuth: () => ({ user: ALICE }),
}));

vi.mock("../utils/api", () => ({
	default: vi.fn(),
}));

vi.mock("../utils/socket", () => ({
	default: {
		on: vi.fn(),
		off: vi.fn(),
		emit: vi.fn(),
	},
}));

const json = (data, ok = true) => ({
	ok,
	status: ok ? 200 : 500,
	json: async () => data,
});

describe("Messages page chat fixes (IME, photo lightbox, previews, links)", () => {
	const photoUrl = "https://res.cloudinary.com/demo/image/upload/v1/court_photo.jpg";
	const farUrl = "https://res.cloudinary.com/someone-else/image/upload/v1/pixel.png";
	const linkUrl = "https://recreation.gmu.edu/facilities-hours/";

	beforeEach(() => {
		vi.clearAllMocks();
		chatCache.clear();
		localStorage.clear();
		Element.prototype.scrollIntoView = vi.fn();

		apiFetch.mockImplementation(async (url, opts) => {
			if (url.startsWith("/api/messages/recent/")) {
				return json([
					{
						friend: BOB,
						lastMessage: {
							_id: "m-photo",
							sender: ALICE,
							receiver: BOB,
							content: photoUrl,
							isPhoto: true,
							timestamp: "2026-11-01T12:00:00Z",
							read: true,
						},
						unreadCount: 0,
					},
				]);
			}
			if (url.startsWith("/api/friends/")) {
				return json({ friends: [BOB] });
			}
			if (url.startsWith(`/api/messages/${ALICE.id}/${BOB._id}`)) {
				return json({
					messages: [
						{
							_id: "m-photo",
							sender: BOB,
							receiver: ALICE,
							content: photoUrl,
							isPhoto: true,
							timestamp: "2026-11-01T12:00:00Z",
							read: true,
						},
						{
							_id: "m-far",
							sender: BOB,
							receiver: ALICE,
							content: farUrl,
							timestamp: "2026-11-01T12:00:30Z",
							read: true,
						},
						{
							_id: "m-heart",
							sender: BOB,
							receiver: ALICE,
							content: "I &lt;3 this",
							timestamp: "2026-11-01T12:00:45Z",
							read: true,
						},
						{
							_id: "m-link",
							sender: BOB,
							receiver: ALICE,
							content: `Court hours: ${linkUrl}`,
							timestamp: "2026-11-01T12:01:00Z",
							read: true,
						},
					],
					hasMore: false,
				});
			}
			if (url === "/api/messages" && opts?.method === "POST") {
				const body = JSON.parse(opts.body);
				return json({
					_id: "m-sent",
					sender: ALICE,
					receiver: BOB,
					content: body.content,
					timestamp: new Date().toISOString(),
					read: false,
				});
			}
			return json({});
		});
	});

	it("shows 'You sent a photo' in inbox preview (no raw URL), opens full-page lightbox on photo click, and keeps ordinary links clickable", async () => {
		render(
			<MemoryRouter initialEntries={[`/messages?userId=${BOB._id}`]}>
				<Messages />
			</MemoryRouter>
		);

		const bobRow = await screen.findByRole("button", { name: "Conversation with Bob Park" });
		expect(within(bobRow).getByText("You sent a photo")).toBeInTheDocument();
		expect(within(bobRow).queryByText(photoUrl)).not.toBeInTheDocument();

		// Ordinary link stays clickable in the conversation
		const link = await screen.findByRole("link", { name: linkUrl });
		expect(link).toHaveAttribute("href", linkUrl);
		expect(link).toHaveAttribute("target", "_blank");

		// A picture address that isn't one of our uploads stays a link, here and in the message details
		const farLink = screen.getByRole("link", { name: farUrl });
		fireEvent.click(farLink.closest("p").parentElement);
		expect(await screen.findByRole("button", { name: "Close message details" })).toBeInTheDocument();
		expect(document.querySelector(`img[src="${farUrl}"]`)).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Close message details" }));

		// Photo is keyboard-reachable with accessible name and opens MediaLightbox
		const photoBtn = await screen.findByRole("button", { name: "View photo from Bob Park" });
		fireEvent.click(photoBtn);

		const fullImg = screen.getByAltText("Media attachment 1");
		expect(fullImg).toHaveAttribute("src", photoUrl);

		// Escape closes the lightbox
		fireEvent.keyDown(window, { key: "Escape" });
		expect(screen.queryByAltText("Media attachment 1")).not.toBeInTheDocument();

		// Opening inspect drawer on the photo bubble and clicking the drawer photo also opens MediaLightbox
		const photoBubble = photoBtn.parentElement.parentElement;
		fireEvent.click(photoBubble);
		const closeDetailsBtn = await screen.findByRole("button", { name: "Close message details" });
		const drawer = closeDetailsBtn.closest(".MuiDrawer-paper");
		fireEvent.click(within(drawer).getByRole("button", { name: "View photo from Bob Park" }));
		expect(screen.getByAltText("Media attachment 1")).toHaveAttribute("src", photoUrl);
		fireEvent.click(screen.getByRole("button", { name: "Close fullscreen gallery" }));
		expect(screen.queryByAltText("Media attachment 1")).not.toBeInTheDocument();
	});

	it("shows <3 as typed, and copies it that way", async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true, writable: true });
		render(
			<MemoryRouter initialEntries={[`/messages?userId=${BOB._id}`]}>
				<Messages />
			</MemoryRouter>
		);

		fireEvent.click((await screen.findByText("I <3 this")).parentElement);
		const copy = await screen.findByRole("button", { name: "Copy Text" });
		expect(within(copy.closest(".MuiDrawer-paper")).getByText("I <3 this")).toBeInTheDocument();
		await act(async () => { fireEvent.click(copy); });
		expect(writeText).toHaveBeenCalledWith("I <3 this");
	});

	it("ignores Enter while IME is composing (isComposing or Safari keyCode 229) without sending or preventDefault", async () => {
		render(
			<MemoryRouter initialEntries={[`/messages?userId=${BOB._id}`]}>
				<Messages />
			</MemoryRouter>
		);

		const input = await screen.findByRole("textbox", { name: "Type a message" });
		fireEvent.change(input, { target: { value: "tin nhắn" } });

		const composingEvent = new KeyboardEvent("keydown", {
			key: "Enter",
			bubbles: true,
			cancelable: true,
			isComposing: true,
		});
		input.dispatchEvent(composingEvent);
		expect(composingEvent.defaultPrevented).toBe(false);

		const safariEvent = new KeyboardEvent("keydown", {
			key: "Enter",
			keyCode: 229,
			bubbles: true,
			cancelable: true,
			isComposing: false,
		});
		input.dispatchEvent(safariEvent);
		expect(safariEvent.defaultPrevented).toBe(false);

		const postCalls = apiFetch.mock.calls.filter(([url, opts]) => url === "/api/messages" && opts?.method === "POST");
		expect(postCalls).toHaveLength(0);

		// Normal Enter sends the message once
		fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
		await waitFor(() => {
			const sent = apiFetch.mock.calls.filter(([url, opts]) => url === "/api/messages" && opts?.method === "POST");
			expect(sent).toHaveLength(1);
		});
	});

	it("commits composing text on Send click without leaving word behind, skips blur on normal send, deduplicates rapid Enter, and allows resending same text", async () => {
		render(
			<MemoryRouter initialEntries={[`/messages?userId=${BOB._id}`]}>
				<Messages />
			</MemoryRouter>
		);

		const input = await screen.findByRole("textbox", { name: "Type a message" });
		act(() => {
			input.focus();
		});

		fireEvent.compositionStart(input);
		fireEvent.change(input, { target: { value: "sài g" } });
		input.addEventListener("blur", () => {
			const proto = input.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
			Object.getOwnPropertyDescriptor(proto, "value").set.call(input, "sài gòn");
			input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "gòn" }));
			input.dispatchEvent(new Event("input", { bubbles: true }));
		}, { once: true });

		fireEvent.click(screen.getByRole("button", { name: "Send message" }));

		await waitFor(() => {
			const sent = apiFetch.mock.calls.filter(([url, opts]) => url === "/api/messages" && opts?.method === "POST");
			expect(sent).toHaveLength(1);
			expect(JSON.parse(sent[0][1].body).content).toBe("sài gòn");
		});
		expect(input.value).toBe("");
		expect(document.activeElement).toBe(input);

		// Normal send does not blur and rapid double Enter before re-render sends once
		const blurSpy = vi.spyOn(input, "blur");
		fireEvent.change(input, { target: { value: "sài gòn" } });
		act(() => {
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }));
		});

		await waitFor(() => {
			const sent = apiFetch.mock.calls.filter(([url, opts]) => url === "/api/messages" && opts?.method === "POST");
			expect(sent).toHaveLength(2);
			expect(JSON.parse(sent[1][1].body).content).toBe("sài gòn");
		});
		expect(blurSpy).not.toHaveBeenCalled();
		expect(input.value).toBe("");
	});
});
