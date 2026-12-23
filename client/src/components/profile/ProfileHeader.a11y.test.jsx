import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import ProfileHeader from "./ProfileHeader";

vi.mock("../FriendActionButton", () => ({
	default: () => <button type="button">Add friend</button>,
}));

describe("ProfileHeader accessibility", () => {
	const profileData = {
		_id: "u1",
		name: "Jordan Lee",
		skillLevel: "B Level",
		homeUniversity: "George Mason University",
		bio: "Doubles player",
	};

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("does not nest the Edit cover photo button inside another interactive element", () => {
		render(
			<MemoryRouter>
				<ProfileHeader
					profileData={profileData}
					isOwnProfile={true}
					displayProfilePic=""
					displayCoverPic="https://example.com/cover.jpg"
					handleImageUpload={vi.fn()}
					activeTab="posts"
					setActiveTab={vi.fn()}
					friendStatus="none"
					setFriendStatus={vi.fn()}
					isOnline={true}
				/>
			</MemoryRouter>
		);

		const editCoverBtn = screen.getByRole("button", { name: /Edit cover photo/i });
		expect(editCoverBtn.parentElement?.closest('button, [role="button"]')).toBeNull();
	});

	it("restores focus to the Share profile button after closing the QR dialog", async () => {
		const origShare = navigator.share;
		Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
		try {
			render(
				<MemoryRouter>
					<ProfileHeader
						profileData={profileData}
						isOwnProfile={true}
						displayProfilePic=""
						displayCoverPic=""
						handleImageUpload={vi.fn()}
						activeTab="posts"
						setActiveTab={vi.fn()}
						friendStatus="none"
						setFriendStatus={vi.fn()}
						isOnline={false}
					/>
				</MemoryRouter>
			);

			const shareBtn = screen.getByRole("button", { name: "Share profile" });
			shareBtn.focus();
			expect(document.activeElement).toBe(shareBtn);

			fireEvent.click(shareBtn);
			const dialog = await screen.findByRole("dialog", { name: "Scan to Connect" });
			expect(dialog).toBeInTheDocument();

			fireEvent.click(screen.getByRole("button", { name: "Close" }));
			await waitFor(() => {
				expect(document.activeElement).toBe(shareBtn);
			});
		} finally {
			Object.defineProperty(navigator, "share", { configurable: true, value: origShare });
		}
	});
});
