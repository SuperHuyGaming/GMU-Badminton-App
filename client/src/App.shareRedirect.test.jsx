import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import App from "./App";
import { AuthContext } from "./context/AuthContext";

vi.mock("./utils/socket", () => ({
	default: {
		on: vi.fn(),
		off: vi.fn(),
		emit: vi.fn(),
		connected: false,
	},
}));

vi.mock("./utils/analytics", () => ({
	default: { capture: vi.fn(), identify: vi.fn(), reset: vi.fn() },
	initAnalytics: vi.fn(),
}));

vi.mock("./components/ServerWarmup", () => ({
	default: ({ children }) => <>{children}</>,
}));

vi.mock("./components/Navbar", () => ({
	default: () => <div data-testid="mock-navbar" />,
}));

vi.mock("./components/layout/SideNav", () => ({
	default: () => <div data-testid="mock-sidenav" />,
}));

vi.mock("./components/FloatingChatDock", () => ({ default: () => null }));
vi.mock("./components/PushNotificationPrompt", () => ({ default: () => null }));
vi.mock("./components/PWAInstallPrompt", () => ({ default: () => null }));
vi.mock("./components/FeedbackModal", () => ({ default: () => null }));
vi.mock("./components/OnboardingWizard", () => ({ default: () => null }));

vi.mock("./pages/Forum", () => ({
	default: () => <div data-testid="forum-post-page">Forum View: {window.location.pathname}</div>,
}));

vi.mock("./pages/Dashboard", () => ({
	default: () => <div data-testid="dashboard-page">Dashboard View</div>,
}));

vi.mock("./pages/Profile", () => ({
	default: () => <div data-testid="profile-page">Profile View: {window.location.pathname}</div>,
}));

vi.mock("./pages/Messages", () => ({
	default: () => <div data-testid="messages-page">Messages View</div>,
}));

vi.mock("./pages/CommunityDirectory", () => ({
	default: () => <div data-testid="directory-page">Directory View</div>,
}));

vi.mock("./pages/SearchResults", () => ({
	default: () => <div data-testid="search-page">Search View: {window.location.search}</div>,
}));

function TestAuthWrapper({ children }) {
	const [user, setUser] = useState(null);
	const login = (u) => setUser(u);
	return (
		<AuthContext.Provider value={{ user, token: user ? "tok" : null, login, logout: () => setUser(null), toastMessage: null, setToastMessage: vi.fn() }}>
			{children}
		</AuthContext.Provider>
	);
}

describe("Bug #9 (client): Copied /post/:postId link preserves destination across /auth login", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		localStorage.setItem("onboardingComplete", "true");
		window.history.pushState({}, "Post", "/post/683000000000000000000101");
		globalThis.fetch = vi.fn().mockResolvedValue({
			ok: true,
			json: async () => ({
				user: { id: "u1", name: "Bot Alice", skillLevel: "C Level" },
				accessToken: "acc",
				refreshToken: "ref",
			}),
		});
	});

	it("returns to /post/:postId after logging in from a copied post link", async () => {
		render(
			<TestAuthWrapper>
				<App />
			</TestAuthWrapper>
		);

		const emailInput = await screen.findByLabelText(/Email Address/i);
		const passwordInput = screen.getByLabelText(/Password/i);
		fireEvent.change(emailInput, { target: { value: "alice@gmu.edu" } });
		fireEvent.change(passwordInput, { target: { value: "secret123" } });
		fireEvent.click(screen.getByRole("button", { name: /^Login$/i }));

		await waitFor(() => {
			expect(screen.getByTestId("forum-post-page")).toBeInTheDocument();
		});
		expect(window.location.pathname).toBe("/post/683000000000000000000101");
	});

	it.each([
		["/profile/user-42", "profile-page", "/profile/user-42", ""],
		["/messages", "messages-page", "/messages", ""],
		["/matchmaking", "directory-page", "/matchmaking", ""],
		["/search?q=Alice", "search-page", "/search", "?q=Alice"],
	])("replaces history on redirect and returns to %s after login", async (targetUrl, testId, expectedPath, expectedSearch) => {
		window.history.pushState({}, "Protected", targetUrl);
		const historyLengthBefore = window.history.length;

		render(
			<TestAuthWrapper>
				<App />
			</TestAuthWrapper>
		);

		const emailInput = await screen.findByLabelText(/Email Address/i);
		expect(window.location.pathname).toBe("/auth");
		expect(window.history.length).toBe(historyLengthBefore);

		const passwordInput = screen.getByLabelText(/Password/i);
		fireEvent.change(emailInput, { target: { value: "alice@gmu.edu" } });
		fireEvent.change(passwordInput, { target: { value: "secret123" } });
		fireEvent.click(screen.getByRole("button", { name: /^Login$/i }));

		await waitFor(() => {
			expect(screen.getByTestId(testId)).toBeInTheDocument();
		});
		expect(window.location.pathname).toBe(expectedPath);
		expect(window.location.search).toBe(expectedSearch);
	});
});
