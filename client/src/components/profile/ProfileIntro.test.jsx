import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import ProfileIntro from "./ProfileIntro";

const base = { _id: "u1", name: "Alice" };

describe("ProfileIntro friends count", () => {
	it("shows the count when the friends list is visible", () => {
		render(<ProfileIntro profileData={{ ...base, friends: ["a", "b"] }} isOwnProfile={false} onFriendsClick={() => {}} />);
		expect(screen.getByText("2")).toBeInTheDocument();
	});

	it("shows 'None yet' for a visible but empty friends list", () => {
		render(<ProfileIntro profileData={{ ...base, friends: [] }} isOwnProfile={false} onFriendsClick={() => {}} />);
		expect(screen.getByText("None yet")).toBeInTheDocument();
	});

	it("shows 'Hidden' when the owner's privacy setting hides the friends list", () => {
		render(<ProfileIntro profileData={{ ...base }} isOwnProfile={false} onFriendsClick={() => {}} />);
		expect(screen.getByText("Hidden")).toBeInTheDocument();
		expect(screen.queryByText("None yet")).not.toBeInTheDocument();
	});

	it("does not show Matches or Win Streak stats", () => {
		render(
			<ProfileIntro
				profileData={{
					...base,
					friends: ["a"],
					skillLevel: "B Level",
					stats: { totalMatches: 14, winStreak: 5 },
				}}
				isOwnProfile={false}
				onFriendsClick={() => {}}
			/>
		);
		expect(screen.getByText("Friends")).toBeInTheDocument();
		expect(screen.getByText("Level")).toBeInTheDocument();
		expect(screen.queryByText(/matches/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/win streak/i)).not.toBeInTheDocument();
		expect(screen.queryByText("14")).not.toBeInTheDocument();
		expect(screen.queryByText("5")).not.toBeInTheDocument();
	});
});

describe("ProfileIntro join date", () => {
	it("formats createdAt as 'Joined <Month YYYY>'", () => {
		render(
			<ProfileIntro
				profileData={{ ...base, createdAt: "2025-03-15T12:00:00.000Z" }}
				isOwnProfile={false}
				onFriendsClick={() => {}}
			/>
		);
		expect(screen.getByText("Joined March 2025")).toBeInTheDocument();
		expect(screen.queryByText(/joined recently/i)).not.toBeInTheDocument();
	});

	it("hides the join date line when createdAt is missing or invalid", () => {
		const { rerender } = render(
			<ProfileIntro profileData={{ ...base }} isOwnProfile={false} onFriendsClick={() => {}} />
		);
		expect(screen.queryByText(/joined/i)).not.toBeInTheDocument();

		rerender(
			<ProfileIntro
				profileData={{ ...base, createdAt: "not-a-date" }}
				isOwnProfile={false}
				onFriendsClick={() => {}}
			/>
		);
		expect(screen.queryByText(/joined/i)).not.toBeInTheDocument();
	});
});
