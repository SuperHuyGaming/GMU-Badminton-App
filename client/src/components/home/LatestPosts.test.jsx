import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LatestPosts from "./LatestPosts";
import apiFetch from "../../utils/api";

vi.mock("../../utils/api", () => ({ default: vi.fn() }));

const post = (id, extra = {}) => ({
	_id: id,
	title: `Post ${id}`,
	content: "Anyone up for doubles tonight?",
	authorName: "Anna Lee",
	authorPic: "",
	createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
	...extra,
});
const renderCard = () => render(<MemoryRouter><LatestPosts /></MemoryRouter>);

beforeEach(() => vi.clearAllMocks());

describe("Latest posts on Home", () => {
	it("shows the newest few Community posts with links, and a way to see more", async () => {
		apiFetch.mockResolvedValue({ ok: true, json: async () => ({ feed: [post("p1"), post("p2", { title: "", content: "Lost racket at court 3" }), post("p3")] }) });
		renderCard();
		expect(await screen.findByRole("link", { name: /Post p1/ })).toHaveAttribute("href", "/post/p1");
		expect(screen.getByRole("link", { name: /Lost racket at court 3/ })).toHaveAttribute("href", "/post/p2");
		expect(screen.getAllByText(/Anna Lee/).length).toBeGreaterThan(0);
		expect(screen.getByRole("link", { name: /See all posts/ })).toHaveAttribute("href", "/community");
		expect(apiFetch).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/feed\?tab=latest&limit=3/));
	});

	it("invites the first post when there are none", async () => {
		apiFetch.mockResolvedValue({ ok: true, json: async () => ({ feed: [] }) });
		renderCard();
		expect(await screen.findByText(/No posts yet/)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /Write a post/ })).toHaveAttribute("href", "/community");
	});

	it("says so when posts can't be loaded", async () => {
		apiFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
		renderCard();
		expect(await screen.findByText(/Couldn't load the latest posts/)).toBeInTheDocument();
	});
});
