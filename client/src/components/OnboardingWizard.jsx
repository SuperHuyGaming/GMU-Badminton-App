// client/src/components/OnboardingWizard.jsx
// One short screen after sign-up: skill level and school. Skippable; only changes are saved.
import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import apiFetch from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { SKILL_LEVELS, isSkillLevel } from "../constants/skillLevels";
import { SCHOOLS, isSchool } from "../constants/schools";

export default function OnboardingWizard({ onComplete }) {
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
	const { user, updateUser, setToastMessage } = useAuth();
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState("");

	// Start from what the member chose at sign-up, and remember it so only changes are sent.
	const [initialData] = useState(() => ({
		skillLevel: isSkillLevel(user?.skillLevel) ? user.skillLevel : "",
		// Sign-in replies leave the school out; new accounts are stored with GMU.
		homeUniversity: isSchool(user?.homeUniversity) ? user.homeUniversity : "George Mason University",
	}));
	const [formData, setFormData] = useState(initialData);
	const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

	const finish = async (changes) => {
		setSaving(true);
		setSaveError("");
		try {
			const res = await apiFetch("/api/profile", { method: "PUT", body: JSON.stringify({ ...changes, onboardingComplete: true }) });
			if (!res.ok) throw new Error(String(res.status));
			const updatedUser = await res.json();
			updateUser({ ...user, ...updatedUser, onboardingComplete: true });
			localStorage.setItem("onboardingComplete", "true");
			setToastMessage("You're all set. Welcome!");
			onComplete?.();
		} catch (err) {
			console.error("Onboarding save failed:", err);
			setSaveError("Could not save. Please try again.");
		} finally {
			setSaving(false);
		}
	};

	const save = () => finish(Object.fromEntries(Object.entries(formData).filter(([key, value]) => value && value !== initialData[key])));

	return (
		<Dialog open fullWidth maxWidth="xs" fullScreen={fullScreen} aria-labelledby="onboarding-dialog-title">
			<DialogTitle id="onboarding-dialog-title" sx={{ pt: { xs: "calc(20px + env(safe-area-inset-top))", sm: 2.5 } }}>
				Welcome! One quick thing
			</DialogTitle>
			<DialogContent>
				<Stack spacing={2.5} sx={{ pt: 0.5 }}>
					<Typography variant="body2" color="text.secondary">
						This helps people find players at their level. You can change it any time in your profile.
					</Typography>
					{saveError && <Alert severity="error">{saveError}</Alert>}
					<TextField
						select
						label="Skill level"
						name="skillLevel"
						value={formData.skillLevel}
						onChange={handleChange}
						fullWidth
						slotProps={{
							select: {
								renderValue: (value) => {
									const level = SKILL_LEVELS.find((s) => s.value === value);
									return level ? `${level.value} (${level.title})` : "";
								},
							},
						}}
					>
						{SKILL_LEVELS.map((level) => (
							<MenuItem key={level.value} value={level.value} sx={{ whiteSpace: "normal", minHeight: 48 }}>
								{level.value} ({level.title}): {level.desc}
							</MenuItem>
						))}
					</TextField>
					<TextField select label="School" name="homeUniversity" value={formData.homeUniversity} onChange={handleChange} fullWidth>
						{SCHOOLS.map((s) => (
							<MenuItem key={s.value} value={s.value} sx={{ whiteSpace: "normal", minHeight: 48 }}>
								{s.label}
							</MenuItem>
						))}
					</TextField>
				</Stack>
			</DialogContent>
			<DialogActions
				sx={{
					flexDirection: { xs: "column", sm: "row-reverse" },
					alignItems: { xs: "stretch", sm: "center" },
					justifyContent: { sm: "flex-start" },
					gap: { xs: 1.5, sm: 1 },
					px: 3,
					pb: { xs: "calc(16px + env(safe-area-inset-bottom))", sm: 2.5 },
					"& > :not(style) ~ :not(style)": { ml: { xs: 0, sm: undefined } },
				}}
			>
				<Button variant="contained" onClick={save} disabled={saving} sx={{ minHeight: 48 }}>
					{saving ? "Saving..." : "Save"}
				</Button>
				<Button onClick={() => finish({})} color="inherit" disabled={saving} sx={{ minHeight: 44 }}>
					Skip for now
				</Button>
			</DialogActions>
		</Dialog>
	);
}
