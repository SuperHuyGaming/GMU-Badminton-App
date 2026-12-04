import { render, screen } from "@testing-library/react";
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
vi.mock("./components/PushNotificationPrompt", () => ({ default: () => null }));
vi.mock("./components/PWAInstallPrompt", () => ({ default: () => null }));
vi.mock("./components/FeedbackModal", () => ({ default: () => null }));
vi.mock("./components/FeedbackFAB", () => ({ default: () => null }));
vi.mock("./components/OnboardingWizard", () => ({ default: () => null }));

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

describe("Removed leaderboard route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		localStorage.setItem("onboardingComplete", "true");
	});

	it("renders the not-found page when visiting /leaderboard", async () => {
		renderAppAt("/leaderboard", { id: "u1", name: "Alice", skillLevel: "C Level" });

		expect(await screen.findByRole("heading", { name: /Page not found/i })).toBeInTheDocument();
	});
});
