// client/src/App.jsx
import React, { useEffect, createContext, useMemo, useState, Suspense } from "react";
import { Toaster } from 'react-hot-toast';
import { useAuth } from "./context/AuthContext";
import Navbar from "./components/Navbar";
import {
	useTabPreload,
	loadDashboard,
	loadForum,
	loadCommunityDirectory,
	loadTournaments,
	loadMessages,
} from "./hooks/useTabPreload";
const Auth = React.lazy(() => import("./pages/Auth"));
const Profile = React.lazy(() => import("./pages/Profile"));
const Dashboard = React.lazy(loadDashboard);
const Forum = React.lazy(loadForum);
const Admin = React.lazy(() => import("./pages/Admin"));
const Messages = React.lazy(loadMessages);
const Landing = React.lazy(() => import("./pages/Landing"));
const Tournaments = React.lazy(loadTournaments);
const CommunityDirectory = React.lazy(loadCommunityDirectory);
const SearchResults = React.lazy(() => import("./pages/SearchResults"));
const Privacy = React.lazy(() => import("./pages/Privacy"));
const Join = React.lazy(() => import("./pages/Join"));
const ForgotPassword = React.lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = React.lazy(() => import("./pages/ResetPassword"));
const VerifyEmail = React.lazy(() => import("./pages/VerifyEmail"));
const Feedback = React.lazy(() => import("./pages/Feedback"));
const NotFound = React.lazy(() => import("./pages/NotFound"));
const OnboardingWizard = React.lazy(() => import("./components/OnboardingWizard"));
import EmailVerificationBanner from "./components/EmailVerificationBanner";
import PushNotificationPrompt from "./components/PushNotificationPrompt";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import FloatingChatDock from "./components/FloatingChatDock";
import ServerWarmup from "./components/ServerWarmup";
import VisitTracker from "./components/VisitTracker";
import { FeedbackProvider } from "./context/FeedbackContext";
import FeedbackModal from "./components/FeedbackModal";
import { FEEDBACK_PATH } from "./utils/feedbackLink";
import ErrorBoundary from "./components/ErrorBoundary";
import socket from "./utils/socket";
import analytics, { initAnalytics } from './utils/analytics';

// Loads PostHog in the background after first paint, only when VITE_POSTHOG_KEY is set.
initAnalytics();

import {
	BrowserRouter,
	Routes,
	Route,
	// eslint-disable-next-line no-unused-vars
	Link as RouterLink,
	Navigate,
	useLocation,
} from "react-router-dom";
import { createAppTheme, layout } from "./theme";
import SideNav from "./components/layout/SideNav";
import SkipLink from "./components/layout/SkipLink";
import ScrollToTop from "./components/layout/ScrollToTop";
import {
	ThemeProvider,
	CssBaseline,
	// eslint-disable-next-line no-unused-vars
	Snackbar,
	// eslint-disable-next-line no-unused-vars
	Alert,
	CircularProgress,
	Box,
} from "@mui/material";
import { motion } from "framer-motion";

// eslint-disable-next-line react-refresh/only-export-components
export const ColorModeContext = createContext({ toggleColorMode: () => {} });

const AdminRoute = ({ children }) => {
	const { user } = useAuth();
	if (!user || user.role !== "admin") return <Navigate to="/" replace />;
	return children;
};

export const ForumRedirect = () => {
	const location = useLocation();
	return <Navigate to={`/community${location.search}${location.hash}`} replace />;
};

const isMessagesRoute = (pathname = "") => pathname === "/messages" || pathname.startsWith("/messages/");

// The floating Messenger duplicates the /messages page and sat on top of its Send button on
// phones, so it is not mounted there.
export const RouteAwareChatDock = () => {
	const { user } = useAuth();
	const { pathname } = useLocation();
	if (!user || isMessagesRoute(pathname)) return null;
	return <FloatingChatDock />;
};

// A fresh boundary per route, so leaving a page that crashed clears the error screen.
const RouteErrorBoundary = ({ children }) => {
	const { pathname } = useLocation();
	return <ErrorBoundary key={pathname}>{children}</ErrorBoundary>;
};

// The report form opens in its own tab, so it shows without the site's menus, chat or prompts.
export const HideOnFeedbackPage = ({ children }) => {
	const { pathname } = useLocation();
	return pathname.replace(/\/+$/, "") === FEEDBACK_PATH ? null : children;
};

// On /messages below md, the inbox and conversation fill the viewport edge-to-edge with no
// outer page padding or top email verification banner.
export const RouteAwareEmailBanner = () => {
	const { user } = useAuth();
	const { pathname } = useLocation();
	// The admin pages are for work; the notice is on every other page.
	if (!user || /^\/admin(\/|$)/.test(pathname)) return null;
	return <EmailVerificationBanner autoFetch={false} hideOnSmallScreens={isMessagesRoute(pathname)} />;
};

function RouteAwareMain({ user, children }) {
	const { pathname } = useLocation();
	const onMessages = isMessagesRoute(pathname);
	return (
		<Box
			component="main"
			id="main-content"
			sx={{
				flex: 1,
				minWidth: 0,
				px: onMessages ? { xs: 0, md: 3 } : { xs: 2, sm: 3 },
				pt: onMessages ? { xs: 0, md: 3 } : { xs: 2, md: 3 },
				pb: onMessages
					? { xs: 0, md: 6 }
					: { xs: user ? `calc(${layout.bottomNavHeight + 24}px + env(safe-area-inset-bottom))` : 3, md: 6 },
			}}
		>
			{children}
		</Box>
	);
}

const getSafeReturnTo = (state) => {
	const from = state?.from;
	const candidate = typeof from === "string"
		? from
		: (from && typeof from.pathname === "string"
			? `${from.pathname}${from.search || ""}${from.hash || ""}`
			: "");
	if (
		candidate &&
		candidate.startsWith("/") &&
		!candidate.startsWith("//") &&
		!candidate.startsWith("/auth") &&
		!candidate.startsWith("/signup") &&
		!candidate.startsWith("/register")
	) {
		return candidate;
	}
	return "/";
};

const AnimatedRoutes = () => {
	const location = useLocation();
	const { user } = useAuth();
	const currentUserId = user?.id || user?._id || null;

	const [completedOnboardingUserId, setCompletedOnboardingUserId] = useState(null);

    useEffect(() => {
        // Track SPA pageviews for analytics and heatmaps
        analytics.capture('$pageview', {
            $current_url: window.location.href,
        });
    }, [location]);

	return (
		<>
			<ScrollToTop />
			<Suspense fallback={
				<Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
					<CircularProgress size={28} aria-label="Loading page" />
				</Box>
			}>
				{/* Profile set-up wizard: only for accounts the server marks as not onboarded yet (new
				    sign-ups). Older accounts have no flag and never see it, on any device or address. */}
				{user?.onboardingComplete === false && completedOnboardingUserId !== currentUserId && (
					<OnboardingWizard onComplete={() => setCompletedOnboardingUserId(currentUserId)} />
				)}
				<Routes location={location} key={location.pathname}>
					<Route path="/auth" element={!user ? <Auth /> : <Navigate to={getSafeReturnTo(location.state)} replace />} />
					<Route
						path="/signup"
						element={!user ? <Navigate to="/auth?mode=signup" state={location.state} replace /> : <Navigate to={getSafeReturnTo(location.state)} replace />}
					/>
					<Route
						path="/register"
						element={!user ? <Navigate to="/auth?mode=signup" state={location.state} replace /> : <Navigate to={getSafeReturnTo(location.state)} replace />}
					/>
					<Route path={FEEDBACK_PATH} element={<Feedback />} />
					<Route path="/join/:code" element={<Join />} />
					<Route
						path="/privacy"
						element={
							<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
								<Privacy />
							</motion.div>
						}
					/>
					<Route
						path="/forgot-password"
						element={
							<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
								<ForgotPassword />
							</motion.div>
						}
					/>
					<Route
						path="/reset-password"
						element={
							<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
								<ResetPassword />
							</motion.div>
						}
					/>
					<Route
						path="/verify-email"
						element={
							<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
								<VerifyEmail />
							</motion.div>
						}
					/>
					<Route
						path="/"
						element={
							user ? (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Dashboard />
								</motion.div>
							) : (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Landing />
								</motion.div>
							)
						}
					/>
					{/* The shareable showcase link (résumé, LinkedIn): the same page for everyone, signed in or not. */}
					<Route
						path="/about"
						element={
							<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
								<Landing />
							</motion.div>
						}
					/>
					<Route
						path="/forum" element={<ForumRedirect />}
					/>
					<Route
						path="/community"

						element={
							user ? (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Forum />
								</motion.div>
							) : (
								<Navigate to="/auth" state={{ from: location }} replace />
							)
						}
					/>
					<Route
						path="/post/:postId"
						element={
							user ? (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Forum />
								</motion.div>
							) : (
								<Navigate to="/auth" state={{ from: location }} replace />
							)
						}
					/>
					<Route
						path="/profile/:id?"
						element={
							user ? (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Profile />
								</motion.div>
							) : (
								<Navigate to="/auth" state={{ from: location }} replace />
							)
						}
					/>
					<Route
						path="/messages"
						element={
							user ? (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Messages />
								</motion.div>
							) : (
								<Navigate to="/auth" state={{ from: location }} replace />
							)
						}
					/>
					<Route
						path="/admin"
						element={
							<AdminRoute>
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Admin />
								</motion.div>
							</AdminRoute>
						}
					/>
					<Route
						path="/admin/:section"
						element={
							<AdminRoute>
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Admin />
								</motion.div>
							</AdminRoute>
						}
					/>
					<Route
						path="/admin/:section/:recordId"
						element={
							<AdminRoute>
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<Admin />
								</motion.div>
							</AdminRoute>
						}
					/>
					<Route path="/players" element={<Navigate to="/matchmaking" replace />} />
					<Route
						path="/matchmaking"
						element={
							user ? (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<CommunityDirectory />
								</motion.div>
							) : (
								<Navigate to="/auth" state={{ from: location }} replace />
							)
						}
					/>
					<Route
						path="/tournaments"
						element={
							<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
								<Tournaments />
							</motion.div>
						}
					/>
					<Route
						path="/search"
						element={
							user ? (
								<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
									<SearchResults />
								</motion.div>
							) : (
								<Navigate to="/auth" state={{ from: location }} replace />
							)
						}
					/>
					{/* Catch all */}
					<Route path="*" element={
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
                            <NotFound />
                        </motion.div>
                    } />
				</Routes>
			</Suspense>
		</>
	);
};
// eslint-disable-next-line react-refresh/only-export-components
export { createAppTheme };

// Caps page width: the Community feed, a single post and the admin area get a wider frame so big screens are not mostly empty.
function PageFrame({ children }) {
	const { pathname } = useLocation();
	const wide = pathname.startsWith("/community") || pathname.startsWith("/admin") || pathname.startsWith("/post/");
	return <Box sx={{ maxWidth: wide ? layout.wideWidth : layout.pageWidth, mx: 'auto', width: '100%' }}>{children}</Box>;
}

function TabPreloader() {
	useTabPreload();
	return null;
}

function App() {
	// eslint-disable-next-line no-unused-vars
	const { user, toastMessage, setToastMessage } = useAuth();
	const [mode, setMode] = useState(localStorage.getItem("themeMode") || "light");
	// Unread counts reported by the Navbar (which owns the notifications hook) for the desktop side nav.
	const [navBadges, setNavBadges] = useState({});

	const colorMode = useMemo(() => ({
		toggleColorMode: () => {
			setMode((prevMode) => {
				const nextMode = prevMode === "light" ? "dark" : "light";
				localStorage.setItem("themeMode", nextMode);
				return nextMode;
			});
		},
	}), []);

	useEffect(() => {
		if (user) {
			analytics.identify(user.id || user._id, {
				name: user.name,
				skillLevel: user.skillLevel
			});
		} else {
			analytics.reset();
		}
	}, [user]);

	const theme = useMemo(() => createAppTheme(mode), [mode]);

	useEffect(() => {
		const handleOffline = () => setToastMessage("You are offline. Check your network.");
		window.addEventListener("offline", handleOffline);
		
		const handleBadgeUnlocked = (badge) => {
			setToastMessage(`Achievement unlocked: ${badge.name}`);
		};
		socket.on("badgeUnlocked", handleBadgeUnlocked);

		return () => {
			window.removeEventListener("offline", handleOffline);
			socket.off("badgeUnlocked", handleBadgeUnlocked);
		};
	}, [setToastMessage]);

	return (
		<ColorModeContext.Provider value={colorMode}>
			<ThemeProvider theme={theme}>
				<CssBaseline />
				
			<ServerWarmup>
				<TabPreloader />
				<BrowserRouter>
					<VisitTracker />
					<FeedbackProvider key={user?.id || user?._id || "guest"}>
						<SkipLink />
						<FeedbackModal />
					<HideOnFeedbackPage>
						<Navbar onBadgesChange={setNavBadges} />
					</HideOnFeedbackPage>

					<Toaster 
						position="top-center" 
						reverseOrder={false}
						containerAriaProps={{
							'aria-live': 'polite',
							role: 'status'
						}}
						toastOptions={{
							ariaProps: {
								role: 'status',
								'aria-live': 'polite'
							}
						}}
					/>

					<Box sx={{ display: 'flex', flex: 1, alignItems: 'stretch', minWidth: 0 }}>
						{user && <HideOnFeedbackPage><SideNav badges={navBadges} /></HideOnFeedbackPage>}
						{/* The page's single <main> landmark; pages render inside it. */}
						<RouteAwareMain user={user}>
							<PageFrame>
								<HideOnFeedbackPage><RouteAwareEmailBanner /></HideOnFeedbackPage>
								<RouteErrorBoundary>
									<AnimatedRoutes />
								</RouteErrorBoundary>
							</PageFrame>
							<HideOnFeedbackPage>
								{user && <PushNotificationPrompt />}
								<PWAInstallPrompt />
								<RouteAwareChatDock />
							</HideOnFeedbackPage>
						</RouteAwareMain>
					</Box>
					</FeedbackProvider>
				</BrowserRouter>
			</ServerWarmup>
			</ThemeProvider>
		</ColorModeContext.Provider>
	);
}

export default App;
