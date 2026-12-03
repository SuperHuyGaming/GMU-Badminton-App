import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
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
vi.mock("./components/PendingMatchesPrompt", () => ({ default: () => null }));
vi.mock("./components/PushNotificationPrompt", () => ({ default: () => null }));
vi.mock("./components/PWAInstallPrompt", () => ({ default: () => null }));
vi.mock("./components/FeedbackModal", () => ({ default: () => null }));
vi.mock("./components/FeedbackFAB", () => ({ default: () => null }));
vi.mock("./components/ReportMatchModal", () => ({ default: () => null }));
vi.mock("./components/OnboardingWizard", () => ({ default: () => null }));

vi.mock("./pages/Dashboard", () => ({
	default: () => <div data-testid="dashboard-page">Dashboard View</div>,
}));

const renderAppAt = (path, user = null) => {
	window.history.pushState({}, "Test", path);
	return render(
		<AuthContext.Provider
			value={{
				user,
				token: user ? "tok" : null,
				login: vi.fn(),
				logout: vi.fn(),
				toastMessage: null,
				setToastMessage: vi.fn(),
			}}
		>
			<App />
		</AuthContext.Provider>
	);
};

describe("Sign-up and register routes (issue #254)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		localStorage.setItem("onboardingComplete", "true");
	});

	it("redirects /signup to /auth?mode=signup with the Sign Up tab open when logged out", async () => {
		renderAppAt("/signup");

		const signUpTab = await screen.findByRole("tab", { name: "Sign Up" });
		expect(signUpTab).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("heading", { name: /Create your account/i })).toBeInTheDocument();
		expect(window.location.pathname).toBe("/auth");
		expect(window.location.search).toBe("?mode=signup");
	});

	it("redirects /register to /auth?mode=signup with the Sign Up tab open when logged out", async () => {
		renderAppAt("/register");

		const signUpTab = await screen.findByRole("tab", { name: "Sign Up" });
		expect(signUpTab).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("heading", { name: /Create your account/i })).toBeInTheDocument();
		expect(window.location.pathname).toBe("/auth");
		expect(window.location.search).toBe("?mode=signup");
	});

	it("keeps /auth defaulting to the Login tab when logged out", async () => {
		renderAppAt("/auth");

		const loginTab = await screen.findByRole("tab", { name: "Login" });
		expect(loginTab).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("heading", { name: /Welcome Back/i })).toBeInTheDocument();
		expect(window.location.pathname).toBe("/auth");
		expect(window.location.search).toBe("");
	});

	it("redirects logged-in users from /signup and /register to /", async () => {
		const mockUser = { id: "u1", name: "Alice", skillLevel: "C Level" };
		const { unmount } = renderAppAt("/signup", mockUser);

		await waitFor(() => {
			expect(screen.getByTestId("dashboard-page")).toBeInTheDocument();
		});
		expect(window.location.pathname).toBe("/");

		unmount();

		renderAppAt("/register", mockUser);
		await waitFor(() => {
			expect(screen.getByTestId("dashboard-page")).toBeInTheDocument();
		});
		expect(window.location.pathname).toBe("/");
	});
});
