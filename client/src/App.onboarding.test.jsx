// "Set up your profile" kept appearing for existing users: whether to show it was decided only by
// this browser's localStorage, so a new device, a cleared browser or a new address (the move to
// gmubadmintonschedule.bentruong.dev) asked every existing user to onboard again.
import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import App from "./App";
import { AuthContext } from "./context/AuthContext";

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
vi.mock("./components/PendingMatchesPrompt", () => ({ default: () => null }));
vi.mock("./components/PushNotificationPrompt", () => ({ default: () => null }));
vi.mock("./components/PWAInstallPrompt", () => ({ default: () => null }));
vi.mock("./components/FeedbackModal", () => ({ default: () => null }));
vi.mock("./components/ReportMatchModal", () => ({ default: () => null }));
vi.mock("./components/OnboardingWizard", () => ({
	default: () => <div role="dialog" aria-label="Set up your profile" />,
}));
vi.mock("./pages/Dashboard", () => ({
	default: () => <div data-testid="dashboard-page">Dashboard View</div>,
}));

const renderHomeAs = (user) => {
	window.history.pushState({}, "Test", "/");
	return render(
		<AuthContext.Provider
			value={{ user, token: "tok", login: vi.fn(), logout: vi.fn(), toastMessage: null, setToastMessage: vi.fn() }}
		>
			<App />
		</AuthContext.Provider>
	);
};

describe("profile set-up wizard", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// A browser that has never been used with this address (new device, new domain, cleared data).
		localStorage.clear();
	});

	it("does not ask an existing user to set up their profile again on a new browser or address", async () => {
		// Accounts created before onboarding was tracked have no onboardingComplete field.
		renderHomeAs({ id: "u-existing", name: "Existing Player", skillLevel: "B Level" });

		await screen.findByTestId("dashboard-page");
		expect(screen.queryByRole("dialog", { name: "Set up your profile" })).not.toBeInTheDocument();
	});

	it("does not ask a user whose account says onboarding is done, whatever this browser remembers", async () => {
		renderHomeAs({ id: "u-done", name: "Done Player", onboardingComplete: true });

		await screen.findByTestId("dashboard-page");
		expect(screen.queryByRole("dialog", { name: "Set up your profile" })).not.toBeInTheDocument();
	});

	it("still asks a brand-new account to set up their profile", async () => {
		renderHomeAs({ id: "u-new", name: "New Player", onboardingComplete: false });

		await waitFor(() => expect(screen.getByRole("dialog", { name: "Set up your profile" })).toBeInTheDocument());
	});

	it("still asks a new account to set up their profile even when a previous user finished onboarding on this browser", async () => {
		localStorage.setItem("onboardingComplete", "true");
		renderHomeAs({ id: "u-next", name: "Next Player", onboardingComplete: false });

		await waitFor(() => expect(screen.getByRole("dialog", { name: "Set up your profile" })).toBeInTheDocument());
	});
});
