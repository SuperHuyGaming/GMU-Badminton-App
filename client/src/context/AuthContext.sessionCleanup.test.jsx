// Signing out or switching accounts clears per-user storage, drafts, comments cache, query cache, and API caches.
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../utils/api", () => ({ default: vi.fn(async () => ({ ok: true, json: async () => ({}) })) }));
vi.mock("react-hot-toast", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("../utils/socket", () => {
	const socket = { on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(() => socket), connect: vi.fn(() => socket) };
	return { default: socket };
});
vi.mock("../utils/pushSession", () => ({
	forgetPushChoice: vi.fn(),
	syncPush: vi.fn(),
}));
vi.mock("../utils/pushUtils", () => ({
	atMost: vi.fn((_ms, promise) => promise),
	endLeftoverSubscription: vi.fn(async () => {}),
	subscriptionOwner: vi.fn(() => ({ endpoint: "" })),
}));

import { AuthProvider, useAuth } from "./AuthContext";
import socket from "../utils/socket";
import { SESSION_ENDED_EVENT } from "../utils/sessionEvents";
import { postCommentsMemoryCache } from "../components/postCommentsCache";

const ANNA = { id: "anna", name: "Anna" };
const BEN = { id: "ben", name: "Ben" };

function Controls() {
	const { user, login, logout } = useAuth();
	return (
		<>
			<p>{user?.name || "Signed out"}</p>
			<button type="button" onClick={() => logout()}>Sign out</button>
			<button type="button" onClick={() => login(ANNA, "token-anna-2", "refresh-anna-2")}>Sign in as Anna</button>
			<button type="button" onClick={() => login(BEN, "token-ben", "refresh-ben")}>Switch to Ben</button>
		</>
	);
}

const seedUserData = (queryClient) => {
	localStorage.setItem("user", JSON.stringify(ANNA));
	localStorage.setItem("accessToken", "token-anna");
	localStorage.setItem("refreshToken", "refresh-anna");
	localStorage.setItem("onboardingComplete", "true");
	localStorage.setItem("navbarRecentSearches", JSON.stringify([{ _id: "p1", name: "Sam" }]));
	localStorage.setItem("matchmaking_recent_searches", JSON.stringify(["Sam"]));
	sessionStorage.setItem("mbc_community_post_draft", JSON.stringify({ content: "Private note", visibility: "ONLY_ME" }));
	sessionStorage.setItem("mbc_feedback_draft_v1", JSON.stringify({ title: "Draft bug", images: [] }));
	sessionStorage.setItem("emailVerificationBannerDismissed:anna", "true");
	queryClient.setQueryData(["profile", "anna"], { _id: "anna", name: "Anna", bio: "Anna bio" });
	queryClient.setQueryData(["posts", "user", "anna"], [{ _id: "post-1", title: "Anna post" }]);
	postCommentsMemoryCache.set("post-1", [{ _id: "c1", content: "Private comment" }]);
};

const expectUserDataCleared = (queryClient, deleteCacheSpy) => {
	expect(localStorage.getItem("onboardingComplete")).toBeNull();
	expect(localStorage.getItem("navbarRecentSearches")).toBeNull();
	expect(localStorage.getItem("matchmaking_recent_searches")).toBeNull();
	expect(sessionStorage.getItem("mbc_community_post_draft")).toBeNull();
	expect(sessionStorage.getItem("mbc_feedback_draft_v1")).toBeNull();
	expect(sessionStorage.getItem("emailVerificationBannerDismissed:anna")).toBeNull();
	expect(queryClient.getQueryData(["profile", "anna"])).toBeUndefined();
	expect(queryClient.getQueryData(["posts", "user", "anna"])).toBeUndefined();
	expect(postCommentsMemoryCache.size).toBe(0);
	expect(deleteCacheSpy).toHaveBeenCalledWith("feed-cache");
	expect(deleteCacheSpy).toHaveBeenCalledWith("user-profile-cache");
	expect(deleteCacheSpy).toHaveBeenCalledWith("api-cache");
};

describe("clearing user state on sign-out and account switch", () => {
	let queryClient;
	let deleteCacheSpy;
	let originalCaches;

	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, "error").mockImplementation(() => {});
		localStorage.clear();
		sessionStorage.clear();
		postCommentsMemoryCache.clear();
		queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		originalCaches = globalThis.caches;
		deleteCacheSpy = vi.fn(async () => true);
		Object.defineProperty(globalThis, "caches", {
			configurable: true,
			value: { delete: deleteCacheSpy },
		});
		seedUserData(queryClient);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		localStorage.clear();
		sessionStorage.clear();
		postCommentsMemoryCache.clear();
		if (originalCaches === undefined) {
			delete globalThis.caches;
		} else {
			Object.defineProperty(globalThis, "caches", { configurable: true, value: originalCaches });
		}
	});

	it("clears onboarding flag, search history, drafts, cached queries, comment cache, and API caches on sign-out", async () => {
		render(
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<Controls />
				</AuthProvider>
			</QueryClientProvider>
		);

		await act(async () => {
			screen.getByRole("button", { name: "Sign out" }).click();
		});

		expect(screen.getByText("Signed out")).toBeInTheDocument();
		expectUserDataCleared(queryClient, deleteCacheSpy);
	});

	it("clears user storage and in-memory caches when another tab signs out", async () => {
		render(
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<Controls />
				</AuthProvider>
			</QueryClientProvider>
		);

		await act(async () => {
			localStorage.removeItem("user");
			localStorage.removeItem("accessToken");
			localStorage.removeItem("refreshToken");
			window.dispatchEvent(new StorageEvent("storage", { key: "user" }));
		});

		expect(screen.getByText("Signed out")).toBeInTheDocument();
		expectUserDataCleared(queryClient, deleteCacheSpy);
	});

	it("forgets the account when its session ends on a page that stays open", async () => {
		render(
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<Controls />
				</AuthProvider>
			</QueryClientProvider>
		);

		await act(async () => {
			window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
		});

		expect(screen.getByText("Signed out")).toBeInTheDocument();
		expectUserDataCleared(queryClient, deleteCacheSpy);
		expect(socket.disconnect).toHaveBeenCalledTimes(1);
		expect(socket.connect).toHaveBeenCalledTimes(1);
	});

	it("clears the previous person's storage and cached queries when switching accounts directly", async () => {
		render(
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<Controls />
				</AuthProvider>
			</QueryClientProvider>
		);

		await act(async () => {
			screen.getByRole("button", { name: "Switch to Ben" }).click();
		});

		expect(screen.getByText("Ben")).toBeInTheDocument();
		expectUserDataCleared(queryClient, deleteCacheSpy);
		// A new connection, so the server stops sending the previous person's messages here.
		expect(socket.disconnect).toHaveBeenCalledTimes(1);
		expect(socket.connect).toHaveBeenCalledTimes(1);
	});

	it("finishes signing out when the browser refuses to save the goodbye message", async () => {
		const realLocation = window.location;
		const fakeLocation = { href: "/community" };
		Object.defineProperty(window, "location", { configurable: true, value: fakeLocation });
		localStorage.setItem("token", "older-sign-in");
		const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("Storage is full");
		});
		try {
			render(
				<QueryClientProvider client={queryClient}>
					<AuthProvider>
						<Controls />
					</AuthProvider>
				</QueryClientProvider>
			);
			await act(async () => {
				screen.getByRole("button", { name: "Sign out" }).click();
			});
			expect(fakeLocation.href).toBe("/");
			expect(localStorage.getItem("token")).toBeNull();
		} finally {
			setItem.mockRestore();
			Object.defineProperty(window, "location", { configurable: true, value: realLocation });
		}
	});

	it("clears another account's data when a tab opened signed out signs in as someone else", async () => {
		localStorage.clear();
		sessionStorage.clear();
		postCommentsMemoryCache.clear();
		queryClient.clear();

		render(
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<Controls />
				</AuthProvider>
			</QueryClientProvider>
		);
		expect(screen.getByText("Signed out")).toBeInTheDocument();

		// Anna's account and data are saved in storage (e.g. from another tab) while this tab's state is still signed out.
		seedUserData(queryClient);

		await act(async () => {
			screen.getByRole("button", { name: "Switch to Ben" }).click();
		});

		expect(screen.getByText("Ben")).toBeInTheDocument();
		expectUserDataCleared(queryClient, deleteCacheSpy);
	});

	it("keeps the person's unsent post draft when signing in again to the same account", async () => {
		localStorage.clear();
		sessionStorage.clear();

		render(
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<Controls />
				</AuthProvider>
			</QueryClientProvider>
		);

		seedUserData(queryClient);

		await act(async () => {
			screen.getByRole("button", { name: "Sign in as Anna" }).click();
		});

		expect(screen.getByText("Anna")).toBeInTheDocument();
		expect(sessionStorage.getItem("mbc_community_post_draft")).toBe(
			JSON.stringify({ content: "Private note", visibility: "ONLY_ME" })
		);
		expect(deleteCacheSpy).not.toHaveBeenCalled();
	});
});
