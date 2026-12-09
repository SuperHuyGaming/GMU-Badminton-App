// client/src/components/OnboardingWizard.jsx
import { useState } from "react";
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Box,
	Typography,
	TextField,
	MenuItem,
	Button,
	Avatar,
	LinearProgress,
	Stack,
	Alert,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import apiFetch from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { SKILL_LEVELS, isSkillLevel } from "../constants/skillLevels";

const steps = ["Overview", "Your Info", "Play Style", "Review"];


const playStyles = ["Singles", "Doubles", "Mixed Doubles", "Any"];

export default function OnboardingWizard({ onComplete }) {
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
	const { user, updateUser, setToastMessage } = useAuth();
	const [activeStep, setActiveStep] = useState(0);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState("");
	const [nameTouched, setNameTouched] = useState(false);

	// Start from the user's current profile (e.g. the skill level picked at sign-up) instead of
	// hard-coded defaults, and remember it so only fields the user changes are saved.
	const [initialData] = useState(() => ({
		name: user?.name || "",
		skillLevel: isSkillLevel(user?.skillLevel) ? user.skillLevel : "",
		preferredPlay: playStyles.includes(user?.preferredPlay) ? user.preferredPlay : "Any",
		racket: user?.racket || "",
		bio: user?.bio || "",
	}));
	const [formData, setFormData] = useState(initialData);

	const handleChange = (e) => {
		if (e.target.name === "name") setNameTouched(true);
		setFormData({ ...formData, [e.target.name]: e.target.value });
	};

	const handleNext = () => {
		setSaveError("");
		setActiveStep((prev) => prev + 1);
	};

	const handleBack = () => {
		setSaveError("");
		setActiveStep((prev) => prev - 1);
	};

	const handleFinish = async () => {
		setSaving(true);
		setSaveError("");
		// Only send what the user actually changed so untouched fields (skill level, name, ...)
		// keep their saved values.
		const changes = Object.fromEntries(
			Object.entries(formData).filter(([key, value]) => value !== initialData[key])
		);
		// A blanked-out display name is never a valid change.
		if (typeof changes.name === "string" && !changes.name.trim()) delete changes.name;
		try {
			const res = await apiFetch("/api/profile", {
				method: "PUT",
				body: JSON.stringify({ ...changes, onboardingComplete: true }),
			});
			if (res.ok) {
				const updatedUser = await res.json();
				updateUser({ ...user, ...updatedUser, onboardingComplete: true });
				localStorage.setItem("onboardingComplete", "true");
				setToastMessage("Profile setup complete.");
				onComplete?.();
			} else {
				setSaveError("Could not save your profile. Please try again.");
			}
		} catch (err) {
			console.error("Onboarding save failed:", err);
			setSaveError("Could not save your profile. Please try again.");
		} finally {
			setSaving(false);
		}
	};

	const nameError = nameTouched && !formData.name.trim();

	const renderStepContent = (step) => {
		switch (step) {
			case 0:
				return (
					<Stack spacing={1.5} sx={{ py: 1 }}>
						<Typography variant="body2" color="text.secondary">
							Set up your player profile in three quick steps so other club members can find and challenge you.
						</Typography>
						<Box
							sx={{
								p: 2,
								borderRadius: 1.5,
								border: 1,
								borderColor: "divider",
								bgcolor: "action.hover",
							}}
						>
							<Stack spacing={1}>
								<Typography variant="body2" color="text.primary">
									1. Add your display name and a short bio
								</Typography>
								<Typography variant="body2" color="text.primary">
									2. Choose your skill level, preferred play style, and racket
								</Typography>
								<Typography variant="body2" color="text.primary">
									3. Review your profile and join the community
								</Typography>
							</Stack>
						</Box>
					</Stack>
				);
			case 1:
				return (
					<Stack spacing={2} sx={{ pt: 0.5 }}>
						<Typography variant="subtitle1">
							Tell us about yourself
						</Typography>
						<TextField
							label="Display Name"
							name="name"
							value={formData.name}
							onChange={handleChange}
							onBlur={() => setNameTouched(true)}
							size="small"
							fullWidth
							required
							error={nameError}
							helperText={nameError ? "Display name is required." : ""}
							aria-label="Display Name"
						/>
						<TextField
							label="Short Bio"
							name="bio"
							value={formData.bio}
							onChange={handleChange}
							size="small"
							fullWidth
							multiline
							rows={3}
							placeholder="e.g. CS major, doubles player"
							aria-label="Short Bio"
						/>
					</Stack>
				);
			case 2:
				return (
					<Stack spacing={2} sx={{ pt: 0.5 }}>
						<Typography variant="subtitle1">
							Your Play Style
						</Typography>
						<TextField
							select
							label="Skill Level"
							name="skillLevel"
							value={formData.skillLevel}
							onChange={handleChange}
							size="small"
							fullWidth
							aria-label="Skill Level"
							slotProps={{
								select: {
									renderValue: (value) => {
										const level = SKILL_LEVELS.find((s) => s.value === value);
										return level ? `${level.value} (${level.title})` : "";
									},
								},
							}}
						>
							{/* The closed picker shows "C Level (Intermediate)"; the open list adds the description. */}
							{SKILL_LEVELS.map((level) => (
								<MenuItem key={level.value} value={level.value}>
									{level.value} ({level.title}): {level.desc}
								</MenuItem>
							))}
						</TextField>
						<TextField
							select
							label="Preferred Play"
							name="preferredPlay"
							value={formData.preferredPlay}
							onChange={handleChange}
							size="small"
							fullWidth
							aria-label="Preferred Play"
						>
							{playStyles.map((style) => (
								<MenuItem key={style} value={style}>
									{style}
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Your Racket"
							name="racket"
							value={formData.racket}
							onChange={handleChange}
							size="small"
							fullWidth
							placeholder="e.g. Yonex Astrox 88D Pro"
							aria-label="Your Racket"
						/>
					</Stack>
				);
			case 3:
				return (
					<Stack spacing={2} sx={{ pt: 0.5 }}>
						<Typography variant="body2" color="text.secondary">
							Review your player profile before continuing.
						</Typography>
						<Box
							sx={{
								display: "flex",
								alignItems: "center",
								gap: 2,
								p: 2,
								borderRadius: 1.5,
								border: 1,
								borderColor: "divider",
								bgcolor: "action.hover",
							}}
						>
							<Avatar
								sx={{
									width: 56,
									height: 56,
									bgcolor: "primary.main",
									color: "primary.contrastText",
									flexShrink: 0,
								}}
							>
								{formData.name?.[0]?.toUpperCase() || "?"}
							</Avatar>
							<Box sx={{ minWidth: 0 }}>
								<Typography variant="subtitle1" noWrap>
									{formData.name || "Player"}
								</Typography>
								<Typography variant="body2" color="text.secondary">
									Skill: {formData.skillLevel || "Not set"} · Plays: {formData.preferredPlay}
								</Typography>
								{formData.racket && (
									<Typography variant="body2" color="text.secondary">
										Racket: {formData.racket}
									</Typography>
								)}
							</Box>
						</Box>
					</Stack>
				);
			default:
				return null;
		}
	};

	const progress = ((activeStep + 1) / steps.length) * 100;

	return (
		<Dialog
			open
			fullWidth
			maxWidth="sm"
			fullScreen={fullScreen}
			aria-labelledby="onboarding-dialog-title"
		>
			<DialogTitle id="onboarding-dialog-title" sx={{ pt: { xs: "calc(20px + env(safe-area-inset-top))", sm: 2.5 } }}>
				Set up your profile
			</DialogTitle>

			<DialogContent>
				<Stack spacing={2}>
					<Box>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.75 }}>
							<Typography variant="caption" color="text.secondary">
								Step {activeStep + 1} of {steps.length}
							</Typography>
							<Typography variant="caption" color="text.secondary">
								{steps[activeStep]}
							</Typography>
						</Box>
						<LinearProgress
							variant="determinate"
							value={progress}
							sx={{ height: 6, borderRadius: 1 }}
						/>
					</Box>

					{saveError && <Alert severity="error">{saveError}</Alert>}

					{renderStepContent(activeStep)}
				</Stack>
			</DialogContent>

			<DialogActions
				sx={{
					flexDirection: { xs: "column", sm: "row-reverse" },
					alignItems: { xs: "stretch", sm: "center" },
					justifyContent: { sm: "flex-start" },
					gap: { xs: 1.5, sm: 1 },
					pb: { xs: "calc(16px + env(safe-area-inset-bottom))", sm: 2.5 },
					"& > :not(style) ~ :not(style)": { ml: { xs: 0, sm: undefined } },
				}}
			>
				{activeStep < steps.length - 1 ? (
					<Button
						variant="contained"
						onClick={handleNext}
						disabled={activeStep === 1 && !formData.name.trim()}
						sx={{ minHeight: { xs: 48, sm: undefined }, width: { xs: "100%", sm: "auto" } }}
					>
						Next
					</Button>
				) : (
					<Button
						variant="contained"
						onClick={handleFinish}
						disabled={saving}
						sx={{ minHeight: { xs: 48, sm: undefined }, width: { xs: "100%", sm: "auto" } }}
					>
						{saving ? "Saving..." : "Let's Go"}
					</Button>
				)}
				{activeStep > 0 && (
					<Button
						onClick={handleBack}
						color="inherit"
						disabled={saving}
						sx={{ minHeight: { xs: 44, sm: undefined }, width: { xs: "100%", sm: "auto" } }}
					>
						Back
					</Button>
				)}
			</DialogActions>
		</Dialog>
	);
}
