import { useState } from "react";
import { Link as RouterLink, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import {
	Paper, Typography, TextField, Button, Box, Link,
	Alert, Tabs, Tab, Stepper, Step, StepLabel, Grid, Card, CardContent,
	CircularProgress
} from "@mui/material";
import { useAuth } from "../context/AuthContext";
import { useServerStatus } from "../context/ServerStatusContext";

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
	const [error, setError] = useState(null);

	const [formData, setFormData] = useState({
		firstName: "",
		lastName: "",
		email: "",
		password: "",
		skillLevel: "D Level",
	});

	const [isSubmitting, setIsSubmitting] = useState(false);
	const [activeStep, setActiveStep] = useState(0);

	const handleChange = (e) => {
		setFormData({ ...formData, [e.target.name]: e.target.value });
	};

	const handleSkillSelect = (level) => {
		setFormData({ ...formData, skillLevel: level });
	};

	const handleNext = () => {
		setError(null);
		if (activeStep === 0) {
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
			if (!formData.firstName || !formData.lastName) {
				setError("First Name and Last Name are required.");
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

	const handleSubmit = async (e) => {
		if (e) e.preventDefault();
		if (isSubmitting) return;
		setError(null);
		setIsSubmitting(true);

		const endpoint = isLogin ? "/api/auth/login" : "/api/auth/register";

		try {
			const response = await fetch(
				`${(import.meta.env.VITE_API_URL || "").replace(/\/+$/, "")}${endpoint}`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(formData),
				},
			);

			const data = await response.json();
			if (!response.ok)
				throw new Error(data.message || "Something went wrong.");

			const welcomeMsg = isLogin ? `Welcome back, ${data.user.name}!` : `Welcome to the courts, ${data.user.name}!`;
			login(data.user, data.accessToken, data.refreshToken, welcomeMsg);
			navigate(getSafeReturnTo(location.state), { replace: true });
		} catch (err) {
			setError(err.message);
		} finally {
			setIsSubmitting(false);
		}
	};

	const steps = ['Account', 'Profile', 'Play Style'];

	const renderSignupStep = () => {
		switch (activeStep) {
			case 0:
				return (
					<Box key="step1">
						<Typography variant="subtitle2" sx={{ mb: 1 }}>
							Email and password
						</Typography>
						<TextField fullWidth label="Email Address" type="email" name="email" value={formData.email} onChange={handleChange} onKeyDown={handleKeyDown} margin="normal" required autoComplete="email" />
						<TextField fullWidth label="Password" type="password" name="password" value={formData.password} onChange={handleChange} onKeyDown={handleKeyDown} margin="normal" required autoComplete="new-password" />
					</Box>
				);
			case 1:
				return (
					<Box key="step2">
						<Typography variant="subtitle2" sx={{ mb: 1 }}>
							Your name
						</Typography>
						<Box sx={{ display: 'flex', gap: 2 }}>
							<TextField fullWidth label="First Name" name="firstName" value={formData.firstName} onChange={handleChange} onKeyDown={handleKeyDown} margin="normal" required />
							<TextField fullWidth label="Last Name" name="lastName" value={formData.lastName} onChange={handleChange} onKeyDown={handleKeyDown} margin="normal" required />
						</Box>
					</Box>
				);
			case 2:
				return (
					<Box key="step3">
						<Typography variant="subtitle2" sx={{ mb: 1 }}>
							Skill level
						</Typography>
						<Grid container spacing={1.5}>
							{[
								{ level: 'D Level', title: 'Beginner', desc: 'Just starting out or playing casually.' },
								{ level: 'C Level', title: 'Intermediate', desc: 'Plays regularly, knows basic positioning.' },
								{ level: 'B Level', title: 'Advanced', desc: 'Competitive player, strong fundamentals.' }
							].map((item) => (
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
		<Box sx={{ maxWidth: 440, mx: "auto", mt: { xs: 1, md: 6 } }}>
			<Paper variant="outlined" sx={{ p: { xs: 3, sm: 4 }, overflow: 'hidden' }}>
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
					<Alert severity="error" sx={{ mb: 2 }}>
						{error}
					</Alert>
				)}

				{isLogin ? (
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
						<Button type="submit" fullWidth variant="contained" color="primary" size="large" disabled={isSubmitting || !serverReady} sx={{ mt: 1.5, minHeight: 44 }}>
							{isSubmitting ? <CircularProgress size={24} color="inherit" /> : !serverReady ? <><CircularProgress size={16} color="inherit" sx={{ mr: 1 }} />Almost ready…</> : "Login"}
						</Button>
					</form>
				) : (
					<Box sx={{ width: '100%' }}>
						<Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 3 }}>
							{steps.map((label) => (
								<Step key={label}>
									<StepLabel>{label}</StepLabel>
								</Step>
							))}
						</Stepper>

						<Box sx={{ minHeight: 220, mb: 3 }}>
							{renderSignupStep()}
						</Box>

						<Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
							<Button disabled={activeStep === 0 || isSubmitting} onClick={handleBack} color="inherit" sx={{ minHeight: 44 }}>
								Back
							</Button>
							{activeStep === steps.length - 1 ? (
								<Button variant="contained" onClick={handleSubmit} disabled={isSubmitting || !serverReady} sx={{ minHeight: 44 }}>
									{isSubmitting ? <CircularProgress size={24} color="inherit" /> : !serverReady ? <><CircularProgress size={16} color="inherit" sx={{ mr: 1 }} />Almost ready…</> : "Complete Setup"}
								</Button>
							) : (
								<Button variant="contained" onClick={handleNext} sx={{ minHeight: 44 }}>
									Next
								</Button>
							)}
						</Box>
					</Box>
				)}

				<Typography variant="body2" color="text.secondary" sx={{ mt: 2.5, textAlign: "center" }}>
					By continuing you agree to how we handle data:{" "}
					<Link
						component={RouterLink}
						to="/privacy"
						sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, px: 0.5 }}
					>
						Privacy
					</Link>
				</Typography>
			</Paper>
		</Box>
	);
}
