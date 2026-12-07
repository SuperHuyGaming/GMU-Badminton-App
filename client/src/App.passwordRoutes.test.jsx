import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import App from "./App";
import { AuthContext, AuthProvider } from "./context/AuthContext";
import apiFetch from "./utils/api";

vi.mock("./utils/api", () => ({ default: vi.fn() }));
vi.mock("./utils/socket", () => ({
	default: { on: vi.fn(), off: vi.fn(), emit: vi.fn(), connected: false },
}));
vi.mock("./utils/analytics", () => ({
	default: { capture: vi.fn(), identify: vi.fn(), reset: vi.fn() },
	initAnalytics: vi.fn(),
}));
vi.mock("./components/ServerWarmup", () => ({ default: ({ children }) => <>{children}</> }));
vi.mock("./components/Navbar", () => ({ default: () => <div data-testid="mock-navbar" /> }));
vi.mock("./components/layout/SideNav", () => ({ default: () => <div data-testid="mock-sidenav" /> }));
vi.mock("./components/FloatingChatDock", () => ({ default: () => null }));
vi.mock("./components/PushNotificationPrompt", () => ({ default: () => null }));
vi.mock("./components/PWAInstallPrompt", () => ({ default: () => null }));
vi.mock("./components/FeedbackModal", () => ({ default: () => null }));
vi.mock("./components/FeedbackFAB", () => ({ default: () => null }));
vi.mock("./components/OnboardingWizard", () => ({ default: () => null }));
vi.mock("./pages/Dashboard", () => ({
	default: () => <div data-testid="dashboard-page">Dashboard View</div>,
}));

const renderAppAt = (path, authOverrides = {}) => {
	window.history.pushState({}, "Test", path);
	const value = {
		user: null,
		login: vi.fn(),
		logout: vi.fn(),
		updateUser: vi.fn(),
		toastMessage: null,
		setToastMessage: vi.fn(),
		...authOverrides,
	};
	return render(
		<AuthContext.Provider value={value}>
			<App />
		</AuthContext.Provider>
	);
};

describe("Public privacy and password flow routes in App", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		sessionStorage.clear();
		localStorage.setItem("onboardingComplete", "true");
	});

	it("renders /privacy when signed out", async () => {
		renderAppAt("/privacy");
		expect(await screen.findByRole("heading", { level: 1, name: /^Privacy$/i })).toBeInTheDocument();
		expect(screen.queryByText(/Confirm your email to secure your account/i)).not.toBeInTheDocument();
	});

	it("renders /forgot-password when signed out", async () => {
		renderAppAt("/forgot-password");
		expect(await screen.findByRole("heading", { level: 1, name: /Forgot password/i })).toBeInTheDocument();
	});

	it("renders /reset-password?token=... when signed out", async () => {
		renderAppAt("/reset-password?token=abc");
		expect(await screen.findByRole("heading", { level: 1, name: /Reset password/i })).toBeInTheDocument();
	});

	it("renders /verify-email?token=... when signed out", async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ message: "Email confirmed.", emailVerified: true }),
		});
		renderAppAt("/verify-email?token=abc");
		expect(await screen.findByText(/Email confirmed/i)).toBeInTheDocument();
	});

	it("shows the verification banner on the signed-in layout when emailVerified is false", async () => {
		renderAppAt("/", {
			user: { id: "u1", name: "Alice" },
			account: { email: "alice@gmu.edu", hasPassword: true, emailVerified: false, googleLinked: false },
		});
		expect(await screen.findByTestId("dashboard-page")).toBeInTheDocument();
		expect(screen.getByText(/Confirm your email to secure your account/i)).toBeInTheDocument();
	});

	it("loads /api/auth/account once via AuthProvider and renders the banner in App", async () => {
		localStorage.setItem("user", JSON.stringify({ id: "u2", name: "Ben" }));
		apiFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({ email: "ben@gmu.edu", hasPassword: false, emailVerified: false, googleLinked: true }),
		});
		window.history.pushState({}, "Test", "/");
		render(
			<AuthProvider>
				<App />
			</AuthProvider>
		);
		expect(await screen.findByTestId("dashboard-page")).toBeInTheDocument();
		expect(await screen.findByText(/Confirm your email to secure your account/i)).toBeInTheDocument();
		expect(apiFetch.mock.calls.filter(([url]) => url === "/api/auth/account")).toHaveLength(1);
	});
});
