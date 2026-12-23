import { useState, useEffect, useRef, useCallback } from "react";
import { Link as RouterLink, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { clearInviteCode, pendingInviteCode } from "../utils/invite";
import {
	Paper, Typography, TextField, Button, Box, Link,
	Alert, Tabs, Tab, Stepper, Step, StepLabel, Grid, Card, CardContent,
	CircularProgress, Divider, Collapse, useTheme
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useAuth } from "../context/AuthContext";
import { useServerStatus } from "../context/ServerStatusContext";
import apiFetch from "../utils/api";
import { getApiBaseUrl } from "../utils/apiBaseUrl";
import loadGoogleIdentity from "../utils/loadGoogleIdentity";
import { isComposingKey } from "../utils/ime";
import { SKILL_LEVELS } from "../constants/skillLevels";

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

export default function Auth() {
	const [searchParams, setSearchParams] = useSearchParams();
	const isLogin = searchParams.get("mode")?.toLowerCase() !== "signup";
	const navigate = useNavigate();
	const location = useLocation();
	const { login } = useAuth();
	// The free server may still be waking: the form shows at once, the submit waits for it.
	const { ready: serverReady } = useServerStatus();
	const theme = useTheme();
	const [error, setError] = useState(null);

	const [authConfig, setAuthConfig] = useState({
		googleEnabled: false,
		googleClientId: null,
		testLoginEnabled: false,
	});
	const [googleReady, setGoogleReady] = useState(false);
	const [googleScriptFailed, setGoogleScriptFailed] = useState(false);
	const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
	const [googleTried, setGoogleTried] = useState(false);
	const googleButtonRef = useRef(null);
	const googleIdRef = useRef(null);
	const isGoogleSubmittingRef = useRef(false);

	const [testLoginOpen, setTestLoginOpen] = useState(false);
	const [testEmail, setTestEmail] = useState("");
	const [testSecret, setTestSecret] = useState("");
	const [isTestSubmitting, setIsTestSubmitting] = useState(false);

	const [formData, setFormData] = useState({
		firstName: "",
		lastName: "",
		email: "",
		password: "",
		skillLevel: "D Level",
	});

	const [isSubmitting, setIsSubmitting] = useState(false);
	const [activeStep, setActiveStep] = useState(0);
	// Set when someone used Google but has no account yet: they finish signing up with that Google
	// sign-in (no password). Signing in with Google never creates an account on its own.
	const [googleSignup, setGoogleSignup] = useState(null);
	const isSubmittingRef = useRef(false);

	// Leaving sign-up any way (tab, Back/Forward, a link) drops a half-finished Google sign-up.
	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		if (isLogin) setGoogleSignup(null);
	}, [isLogin]);

	// Asked again once a sleeping server is up: the first answer may have been its error page.
	const configLoadedRef = useRef(false);
	useEffect(() => {
		if (configLoadedRef.current) return;
		let active = true;
		apiFetch("/api/auth/config")
			.then(async (res) => {
				if (!res || !res.ok) return null;
				return res.json();
			})
			.then((data) => {
				if (!active || !data) return;
				configLoadedRef.current = true;
				setAuthConfig({
					googleEnabled: Boolean(data.googleEnabled),
					googleClientId: typeof data.googleClientId === "string" && data.googleClientId ? data.googleClientId : null,
					testLoginEnabled: Boolean(data.testLoginEnabled),
				});
			})
			.catch(() => {
				// Quietly keep Google sign-in and test panel hidden if config fails.
			});
		return () => {
			active = false;
		};
	}, [serverReady]);

	const googleConfigured = Boolean(authConfig.googleEnabled && authConfig.googleClientId);
	const showGoogleSignIn = googleConfigured && googleReady && !googleScriptFailed;

	useEffect(() => {
		if (!googleConfigured) return undefined;
		let active = true;
		loadGoogleIdentity()
			.then((gis) => {
				if (!active) return;
				const googleId = gis || window.google?.accounts?.id;
				if (!googleId) {
					setGoogleScriptFailed(true);
					return;
				}
				googleIdRef.current = googleId;
				setGoogleReady(true);
			})
			.catch(() => {
				if (!active) return;
				setGoogleScriptFailed(true);
			});
		return () => {
			active = false;
		};
	}, [googleConfigured]);

	const handleGoogleCredential = useCallback(async (response) => {
		const credential = response?.credential;
		if (!credential) {
			setError("Google sign-in failed. Please try again.");
			return;
		}
		if (isGoogleSubmittingRef.current) return;
		isGoogleSubmittingRef.current = true;
		setError(null);
		setIsGoogleSubmitting(true);

		try {
			const res = await apiFetch("/api/auth/google", {
				method: "POST",
				body: JSON.stringify({ credential }),
			});

			if (!res || !res.ok) {
				const errData = res?.json ? await res.json().catch(() => ({})) : {};
				const err = new Error(
					res?.status === 0
						? "You appear to be offline. Check your connection and try again."
						: (errData.message || "Google sign-in failed. Please try again.")
				);
				err.status = res?.status;
				err.data = errData;
				throw err;
			}

			const data = await res.json().catch(() => null);
			if (!data?.user) {
				throw new Error("Google sign-in failed. Please try again.");
			}
			// passwordCleared: this account was never confirmed, so for safety the server switched off
			// its old password when linking Google (whoever signed it up might not own the email).
			const welcomeMsg = data.isNewUser
				? `Welcome to the courts, ${data.user.name}!`
				: data.passwordCleared
					? `Welcome back, ${data.user.name}! You now sign in with Google. For safety your old password was switched off; you can set a new one in Settings.`
					: `Welcome back, ${data.user.name}!`;
			login(data.user, data.accessToken, data.refreshToken, welcomeMsg);
			navigate(getSafeReturnTo(location.state), { replace: true });
		} catch (err) {
			if (err?.status === 404 && err?.data?.code === "NO_ACCOUNT") {
				const profile = err.data.profile || {};
				setGoogleSignup({ credential, email: profile.email || "" });
				setFormData((prev) => ({
					...prev,
					email: profile.email || "",
					password: "",
					firstName: profile.firstName || "",
					lastName: profile.lastName || "",
				}));
				const nextParams = new URLSearchParams(searchParams);
				nextParams.set("mode", "signup");
				setSearchParams(nextParams, { replace: true, state: location.state });
				setActiveStep(1);
				return;
			}
			if (err?.status === 404) {
				setError("Google sign-in is not available right now.");
			} else {
				setError(err?.message || err?.data?.message || "Google sign-in failed. Please try again.");
			}
		} finally {
			isGoogleSubmittingRef.current = false;
			setIsGoogleSubmitting(false);
		}
	}, [location.state, login, navigate, searchParams, setSearchParams]);

	const googleCallbackRef = useRef(handleGoogleCredential);
	useEffect(() => {
		googleCallbackRef.current = handleGoogleCredential;
	}, [handleGoogleCredential]);

	useEffect(() => {
		if (!showGoogleSignIn || !googleButtonRef.current) return;
		const googleId = googleIdRef.current || window.google?.accounts?.id;
		if (!googleId) return;

		const container = googleButtonRef.current;
		const measuredWidth = container.clientWidth || container.offsetWidth || 376;
		const width = Math.max(200, Math.min(400, Math.floor(measuredWidth)));
		const gsiTheme = theme.palette.mode === "dark" ? "filled_black" : "outline";

		try {
			googleId.initialize({
				client_id: authConfig.googleClientId,
				callback: (response) => googleCallbackRef.current(response),
				ux_mode: "popup",
				context: "signin",
			});
			container.innerHTML = "";
			googleId.renderButton(container, {
				type: "standard",
				theme: gsiTheme,
				size: "large",
				text: "continue_with",
				shape: "rectangular",
				width,
				click_listener: () => setGoogleTried(true),
			});
		} catch {
			Promise.resolve().then(() => setGoogleScriptFailed(true));
		}
	}, [showGoogleSignIn, authConfig.googleClientId, theme.palette.mode]);

	const handleTestLoginSubmit = async (e) => {
		e.preventDefault();
		if (isTestSubmitting || isGoogleSubmitting) return;
		if (!testEmail.trim() || !testSecret) {
			setError("Test email and secret are required.");
			return;
		}
		setError(null);
		setIsTestSubmitting(true);

		try {
			const res = await apiFetch("/api/auth/test-login", {
				method: "POST",
				headers: { "X-Test-Login-Secret": testSecret },
				body: JSON.stringify({ email: testEmail.trim() }),
			});

			if (!res || !res.ok) {
				const errData = res?.json ? await res.json().catch(() => ({})) : {};
				const err = new Error(errData.message || "Test sign-in failed.");
				err.status = res?.status;
				throw err;
			}

			const data = await res.json();
			login(data.user, data.accessToken, data.refreshToken, `Welcome back, ${data.user.name}!`);
			navigate(getSafeReturnTo(location.state), { replace: true });
		} catch (err) {
			if (err?.status === 404) {
				setError(err?.data?.message || err?.message || "Test sign-in is not available.");
			} else if (err?.status === 403) {
				setError(err?.data?.message || err?.message || "Test sign-in refused.");
			} else {
				setError(err?.data?.message || err?.message || "Test sign-in failed.");
			}
		} finally {
			setIsTestSubmitting(false);
		}
	};

	const handleChange = (e) => {
		setFormData({ ...formData, [e.target.name]: e.target.value });
	};

	const handleSkillSelect = (level) => {
		setFormData({ ...formData, skillLevel: level });
	};

	const handleNext = () => {
		setError(null);
		if (activeStep === 0 && !googleSignup) {
			if (!formData.email || !formData.password) {
				setError("Email and password are required.");
				return;
			}
			const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
			if (!emailRegex.test(formData.email)) {
				setError("Please enter a valid email address.");
				return;
			}
			if (formData.password.length < 6) {
				setError("Password must be at least 6 characters long.");
				return;
			}
		} else if (activeStep === 1) {
			if (!formData.firstName.trim() || !formData.lastName.trim()) {
				setError("First Name and Last Name are required.");
				return;
			}
			if (formData.firstName.trim().length > 50 || formData.lastName.trim().length > 50) {
				setError("Names must be 50 characters or fewer.");
				return;
			}
		}
		setActiveStep((prev) => prev + 1);
	};

	const handleBack = () => {
		setError(null);
		setActiveStep((prev) => prev - 1);
	};

	
	const handleKeyDown = (e) => {
		if (e.key === 'Enter') {
			if (isComposingKey(e)) {
				if (isLogin) e.preventDefault();
				return;
			}
			e.preventDefault();
			if (isLogin) {
				handleSubmit();
			} else {
				if (activeStep === steps.length - 1) {
					handleSubmit();
				} else {
					handleNext();
				}
			}
		}
	};

	const switchToEmailSignup = () => {
		setGoogleSignup(null);
		setFormData((prev) => ({ ...prev, email: "", password: "" }));
		setActiveStep(0);
		setError(null);
	};

	const completeGoogleSignup = async () => {
		if (!formData.firstName.trim() || !formData.lastName.trim()) {
			setError("First Name and Last Name are required.");
			return;
		}
		setError(null);
		setIsSubmitting(true);
		try {
			const res = await apiFetch("/api/auth/google", {
				method: "POST",
				body: JSON.stringify({
					credential: googleSignup.credential,
					mode: "signup",
					firstName: formData.firstName.trim(),
					lastName: formData.lastName.trim(),
					skillLevel: formData.skillLevel,
					inviteCode: pendingInviteCode() || undefined,
				}),
			});
			if (!res || !res.ok) {
				const errData = res?.json ? await res.json().catch(() => ({})) : {};
				const err = new Error(
					res?.status === 0
						? "You appear to be offline. Check your connection and try again."
						: (errData.message || "Could not create your account. Please try again.")
				);
				err.status = res?.status;
				err.data = errData;
				throw err;
			}
			const data = await res.json().catch(() => null);
			if (!data?.user) {
				throw new Error("Could not create your account. Please try again.");
			}
			if (data.isNewUser) clearInviteCode();
			const welcomeMsg = data.isNewUser
				? `Welcome to the courts, ${data.user.name}!`
				: data.passwordCleared
					? `Welcome back, ${data.user.name}! You now sign in with Google. For safety your old password was switched off; you can set a new one in Settings.`
					: `Welcome back, ${data.user.name}!`;
			login(data.user, data.accessToken, data.refreshToken, welcomeMsg);
			navigate(getSafeReturnTo(location.state), { replace: true });
		} catch (err) {
			// A Google sign-in is only good for a while; if it ran out, start again from the button.
			if (err?.data?.code === "GOOGLE_CREDENTIAL_INVALID") {
				setGoogleSignup(null);
				setActiveStep(0);
				setError("Your Google sign-in timed out. Press Continue with Google again to finish signing up.");
			} else if (err instanceof TypeError) {
				setError("Could not reach the server. Check your connection and try again.");
			} else {
				setError(err?.message || err?.data?.message || "Could not create your account. Please try again.");
			}
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleSubmit = async (e) => {
		if (e) e.preventDefault();
		// Enter sends the form even while its button is disabled.
		if (!serverReady || isSubmitting || isGoogleSubmitting || isSubmittingRef.current) return;
		if (!isLogin && googleSignup) {
			isSubmittingRef.current = true;
			try {
				await completeGoogleSignup();
			} finally {
				isSubmittingRef.current = false;
			}
			return;
		}
		setError(null);
		setIsSubmitting(true);

		const endpoint = isLogin ? "/api/auth/login" : "/api/auth/register";

		try {
			const response = await fetch(
				`${getApiBaseUrl()}${endpoint}`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(isLogin ? formData : { ...formData, inviteCode: pendingInviteCode() || undefined }),
				},
			);

			const data = await response.json().catch(() => null);
			if (!response.ok) {
				// Show the message where the email can be changed.
				if (data?.code === "EMAIL_TAKEN") setActiveStep(0);
				throw new Error(
					data?.message ||
					(response.status >= 500
						? "The server is waking up or unavailable. Please try again in a moment."
						: "Something went wrong. Please try again.")
				);
			}
			if (!data?.user) {
				throw new Error("Unexpected response from the server. Please try again.");
			}

			if (!isLogin) clearInviteCode();
			const welcomeMsg = isLogin ? `Welcome back, ${data.user.name}!` : `Welcome to the courts, ${data.user.name}!`;
			login(data.user, data.accessToken, data.refreshToken, welcomeMsg);
			navigate(getSafeReturnTo(location.state), { replace: true });
		} catch (err) {
			if (err instanceof TypeError) {
				setError("Could not reach the server. Check your connection and try again.");
			} else {
				setError(err?.message || "Something went wrong. Please try again.");
			}
		} finally {
			setIsSubmitting(false);
		}
	};

	const steps = ['Account', 'Profile', 'Play Style'];

	const renderSignupStep = () => {
		switch (activeStep) {
			case 0:
				if (googleSignup) {
					return (
						<Box key="step1-google">
							<Typography variant="subtitle2" sx={{ mb: { xs: 3, md: 1 } }}>
								Signing up with Google
							</Typography>
							<Typography variant="body2" color="text.secondary" sx={{ mb: 2, overflowWrap: "anywhere" }}>
								Your account will use {googleSignup.email}. You sign in with Google, so no password is needed.
							</Typography>
							<Button type="button" variant="text" onClick={switchToEmailSignup} sx={{ minHeight: 44, px: 0 }}>
								Use email and password instead
							</Button>
						</Box>
					);
				}
				return (
					<Box key="step1">
						<Typography variant="subtitle2" sx={{ mb: { xs: 3, md: 1 } }}>
							Email and password
						</Typography>
						<Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: 1.5, md: 0 } }}>
							<TextField fullWidth label="Email Address" type="email" name="email" value={formData.email} onChange={handleChange} onKeyDown={handleKeyDown} required autoComplete="email" sx={{ mt: { xs: 0, md: 2 }, mb: { xs: 0, md: 1 } }} />
							<TextField fullWidth label="Password" type="password" name="password" value={formData.password} onChange={handleChange} onKeyDown={handleKeyDown} required autoComplete="new-password" sx={{ mt: { xs: 0, md: 2 }, mb: { xs: 0, md: 1 } }} />
						</Box>
					</Box>
				);
			case 1:
				return (
					<Box key="step2">
						<Typography variant="subtitle2" sx={{ mb: { xs: 3, md: 1 } }}>
							Your name
						</Typography>
						<Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: { xs: 1.5, sm: 2 } }}>
							<TextField fullWidth label="First Name" name="firstName" value={formData.firstName} onChange={handleChange} onKeyDown={handleKeyDown} required sx={{ mt: { xs: 0, sm: 2 }, mb: { xs: 0, sm: 1 } }} />
							<TextField fullWidth label="Last Name" name="lastName" value={formData.lastName} onChange={handleChange} onKeyDown={handleKeyDown} required sx={{ mt: { xs: 0, sm: 2 }, mb: { xs: 0, sm: 1 } }} />
						</Box>
					</Box>
				);
			case 2:
				return (
					<Box key="step3">
						<Typography variant="subtitle2" sx={{ mb: { xs: 3, md: 1 } }}>
							Skill level
						</Typography>
						<Grid container spacing={1.5}>
							{SKILL_LEVELS.map(({ value: level, title, desc }) => ({ level, title, desc })).map((item) => (
								<Grid size={{'xs': 12}} key={item.level}>
									<Card 
										onClick={() => handleSkillSelect(item.level)}
										role="button"
										tabIndex={0}
										aria-pressed={formData.skillLevel === item.level}
										aria-label={`Select skill level: ${item.level} - ${item.title}: ${item.desc}`}
										onKeyDown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												handleSkillSelect(item.level);
											}
										}}
										sx={{ 
											cursor: 'pointer', 
											boxShadow: 'none',
											borderColor: formData.skillLevel === item.level ? 'primary.main' : 'divider',
											bgcolor: formData.skillLevel === item.level ? 'action.selected' : 'background.paper',
											'&:hover': { borderColor: 'primary.main' },
										}}
									>
										<CardContent sx={{ p: 2, '&:last-child': { pb: 2 }, textAlign: 'left' }}>
											<Typography variant="subtitle1" color={formData.skillLevel === item.level ? 'primary.main' : 'text.primary'}>
												{item.level} <Typography component="span" variant="body2" color="text.secondary">({item.title})</Typography>
											</Typography>
											<Typography variant="body2" color="text.secondary">
												{item.desc}
											</Typography>
										</CardContent>
									</Card>
								</Grid>
							))}
						</Grid>
					</Box>
				);
			default:
				return null;
		}
	};

	return (
		<Box sx={{ maxWidth: 440, mx: "auto", mt: { xs: 0, md: 4 }, pb: { xs: "calc(24px + env(safe-area-inset-bottom))", md: 0 } }}>
			{/* The Home Screen app has no browser Back button. */}
			<Button component={RouterLink} to="/" color="inherit" startIcon={<ArrowBackIcon />} sx={{ minHeight: 44, mb: 1 }}>
				Back to home
			</Button>
			<Paper
				variant="outlined"
				sx={{
					p: { xs: 2.5, sm: 4 },
					overflow: 'hidden',
					"& input, & textarea": { fontSize: { xs: "1rem", md: undefined } },
				}}
			>
				<Typography variant="h1" sx={{ mb: 0.5 }}>
					{isLogin ? "Welcome Back" : "Create your account"}
				</Typography>
				<Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
					{isLogin ? "Log in to see court times, the community feed and your matches." : "It takes about a minute. You can change everything later."}
				</Typography>

				<Box sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}>
					<Tabs
						value={isLogin ? 0 : 1}
						onChange={(e, newValue) => {
							const nextIsLogin = newValue === 0;
							const nextParams = new URLSearchParams(searchParams);
							if (nextIsLogin) {
								nextParams.delete("mode");
							} else {
								nextParams.set("mode", "signup");
							}
							setSearchParams(nextParams, { replace: true, state: location.state });
							setError(null);
							setGoogleSignup(null);
							if (!nextIsLogin) setActiveStep(0); // Reset wizard on switch
						}}
						variant="fullWidth"
						textColor="primary"
						indicatorColor="primary"
						aria-label="Authentication mode"
					>
						<Tab label="Login" />
						<Tab label="Sign Up" />
					</Tabs>
				</Box>

				{error && (
					<Alert severity="error" sx={{ mb: 3, "& .MuiAlert-message": { overflowWrap: "anywhere" } }}>
						{error}
					</Alert>
				)}

				{!isLogin && googleSignup && (
					<Alert severity="info" sx={{ mb: 3, "& .MuiAlert-message": { overflowWrap: "anywhere" } }}>
						No account for {googleSignup.email} yet. Check your name and level below to create one.
					</Alert>
				)}

				{showGoogleSignIn && (
					// Stays mounted (only hidden) so Google's button is still drawn when they come back.
					<Box sx={{ mb: 2, display: !isLogin && googleSignup ? "none" : "block" }}>
						<Box
							ref={googleButtonRef}
							data-testid="google-signin-button"
							sx={{
								width: "100%",
								minHeight: 44,
								display: "flex",
								justifyContent: "center",
								alignItems: "center",
								opacity: isGoogleSubmitting ? 0.6 : 1,
								pointerEvents: isGoogleSubmitting ? "none" : "auto",
							}}
						/>
						{isGoogleSubmitting && (
							<Box
								role="status"
								aria-live="polite"
								sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 1, mt: 1 }}
							>
								<CircularProgress size={16} />
								<Typography variant="body2" color="text.secondary">
									Signing in with Google…
								</Typography>
							</Box>
						)}
						{googleTried && !isGoogleSubmitting && (
							// After an unfinished try, phones can keep Google's window open but hidden, so new
							// taps do nothing. Its window name only changes when the page loads again.
							<Box role="status" sx={{ mt: 1, textAlign: "center" }}>
								<Typography variant="body2" color="text.secondary">
									Google window closed or not opening?
								</Typography>
								<Button type="button" variant="text" onClick={() => window.location.reload()} sx={{ minHeight: 44 }}>
									Reset Google sign-in
								</Button>
							</Box>
						)}
						<Divider sx={{ mt: 2 }}>
							<Typography variant="body2" color="text.secondary">
								or
							</Typography>
						</Divider>
					</Box>
				)}

				{isLogin ? (
					<>
						<form onSubmit={handleSubmit}>
							<TextField fullWidth label="Email Address" type="email" name="email" value={formData.email} onChange={handleChange} onKeyDown={handleKeyDown} margin="normal" required autoComplete="email" />
							<TextField fullWidth label="Password" type="password" name="password" value={formData.password} onChange={handleChange} onKeyDown={handleKeyDown} margin="normal" required autoComplete="current-password" />
							<Box sx={{ display: "flex", justifyContent: "flex-end", mt: 0.5 }}>
								<Link
									component={RouterLink}
									to="/forgot-password"
									variant="body2"
									sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, px: 0.5 }}
								>
									Forgot password?
								</Link>
							</Box>
							<Button type="submit" fullWidth variant="contained" color="primary" size="large" disabled={isSubmitting || isGoogleSubmitting || isTestSubmitting || !serverReady} sx={{ mt: 1.5, minHeight: { xs: 48, sm: 44 } }}>
								{isSubmitting ? <CircularProgress size={24} color="inherit" /> : !serverReady ? <><CircularProgress size={16} color="inherit" sx={{ mr: 1 }} />Almost ready…</> : "Login"}
							</Button>
						</form>

						{authConfig.testLoginEnabled && (
							<Box sx={{ mt: 2.5, pt: 1.5, borderTop: 1, borderColor: "divider" }}>
								<Button
									type="button"
									variant="text"
									size="small"
									color="inherit"
									fullWidth
									aria-expanded={testLoginOpen}
									aria-controls="test-login-panel"
									onClick={() => setTestLoginOpen((prev) => !prev)}
									sx={{ color: "text.secondary", minHeight: { xs: 44, sm: 36 } }}
								>
									Test sign-in (staging only)
								</Button>
								<Collapse in={testLoginOpen} unmountOnExit>
									<Box
										component="form"
										id="test-login-panel"
										onSubmit={handleTestLoginSubmit}
										sx={{ mt: 1, p: 1.5, borderRadius: 1, bgcolor: "action.hover" }}
									>
										<TextField
											fullWidth
											size="small"
											label="Test email"
											type="email"
											name="testEmail"
											value={testEmail}
											onChange={(e) => setTestEmail(e.target.value)}
											margin="dense"
											required
											autoComplete="off"
										/>
										<TextField
											fullWidth
											size="small"
											label="Test secret"
											type="password"
											name="testSecret"
											value={testSecret}
											onChange={(e) => setTestSecret(e.target.value)}
											margin="dense"
											required
											autoComplete="off"
										/>
										<Button
											type="submit"
											fullWidth
											variant="outlined"
											size="small"
											disabled={isTestSubmitting || isGoogleSubmitting || !serverReady}
											sx={{ mt: 1, minHeight: { xs: 44, sm: 40 } }}
										>
											{isTestSubmitting ? <CircularProgress size={18} color="inherit" /> : "Sign in as test user"}
										</Button>
									</Box>
								</Collapse>
							</Box>
						)}
					</>
				) : (
					<Box sx={{ width: '100%' }}>
						<Stepper
							activeStep={activeStep}
							alternativeLabel
							sx={{
								mb: 3,
								"& .MuiStepLabel-label.MuiStepLabel-alternativeLabel": {
									mt: { xs: 1, md: 2 },
								},
							}}
						>
							{steps.map((label) => (
								<Step key={label}>
									<StepLabel>{label}</StepLabel>
								</Step>
							))}
						</Stepper>

						<Box sx={{ minHeight: { xs: 'auto', md: 220 }, mb: 3 }}>
							{renderSignupStep()}
						</Box>

						<Box
							sx={{
								display: 'flex',
								flexDirection: { xs: 'column', sm: 'row-reverse' },
								justifyContent: { sm: 'space-between' },
								alignItems: { xs: 'stretch', sm: 'center' },
								gap: { xs: 1.5, sm: 0 },
							}}
						>
							{activeStep === steps.length - 1 ? (
								<Button
									variant="contained"
									onClick={handleSubmit}
									disabled={isSubmitting || isGoogleSubmitting || !serverReady}
									sx={{ minHeight: { xs: 48, sm: 44 }, width: { xs: '100%', sm: 'auto' } }}
								>
									{isSubmitting ? <CircularProgress size={24} color="inherit" /> : !serverReady ? <><CircularProgress size={16} color="inherit" sx={{ mr: 1 }} />Almost ready…</> : googleSignup ? "Create account" : "Complete Setup"}
								</Button>
							) : (
								<Button
									variant="contained"
									onClick={handleNext}
									disabled={isGoogleSubmitting}
									sx={{ minHeight: { xs: 48, sm: 44 }, width: { xs: '100%', sm: 'auto' } }}
								>
									Next
								</Button>
							)}
							{activeStep > 0 && (
								<Button
									variant="text"
									disabled={isSubmitting || isGoogleSubmitting}
									onClick={handleBack}
									color="inherit"
									sx={{ minHeight: 44, width: { xs: '100%', sm: 'auto' } }}
								>
									Back
								</Button>
							)}
						</Box>
					</Box>
				)}

				<Typography variant="body2" color="text.secondary" sx={{ mt: 3, textAlign: "center", lineHeight: 1.6 }}>
					By continuing, you agree to our{" "}
					<Link
						component={RouterLink}
						to="/privacy"
						sx={{ py: 1, fontWeight: 500 }}
					>
						Privacy policy
					</Link>
					.
				</Typography>
			</Paper>
		</Box>
	);
}
