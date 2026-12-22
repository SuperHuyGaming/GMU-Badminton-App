import { useEffect, useState } from "react";
import {
	Alert,
	Box,
	Button,
	CircularProgress,
	TextField,
	Typography,
} from "@mui/material";
import { useAuth } from "../../context/AuthContext";
import apiFetch from "../../utils/api";
import { thisBrowserPushEndpoint } from "../../utils/pushUtils";

export default function PasswordSettingsSection() {
	const { updateAccount } = useAuth();
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [hasPassword, setHasPassword] = useState(false);

	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");
	const [successMessage, setSuccessMessage] = useState("");

	useEffect(() => {
		let active = true;
		(async () => {
			setLoading(true);
			setLoadError("");
			try {
				const res = await apiFetch("/api/auth/account");
				const data = await res.json().catch(() => ({}));
				if (!res.ok) {
					throw new Error(data.message || "Could not load account details.");
				}
				if (!active) return;
				setHasPassword(Boolean(data.hasPassword));
			} catch (err) {
				if (!active) return;
				setLoadError(err.message || "Could not load account details.");
			} finally {
				if (active) setLoading(false);
			}
		})();
		return () => {
			active = false;
		};
	}, []);

	const handleSubmit = async (e) => {
		e.preventDefault();
		if (submitting) return;
		setError("");
		setSuccessMessage("");

		if (hasPassword && !currentPassword) {
			setError("Current password is required.");
			return;
		}
		if (newPassword.length < 6) {
			setError("Password must be at least 6 characters.");
			return;
		}
		// The server stores passwords with bcrypt, which reads only the first 72 bytes.
		if (new TextEncoder().encode(newPassword).length > 72) {
			setError("Password must be at most 72 characters.");
			return;
		}
		if (newPassword !== confirmPassword) {
			setError("Passwords do not match.");
			return;
		}

		setSubmitting(true);
		try {
			const endpoint = hasPassword ? "/api/auth/change-password" : "/api/auth/set-password";
			// Other devices are signed out and stop getting notifications; this browser keeps its own.
			const pushEndpoint = await thisBrowserPushEndpoint();
			const payload = hasPassword
				? { currentPassword, newPassword, pushEndpoint }
				: { password: newPassword, pushEndpoint };

			const res = await apiFetch(endpoint, {
				method: "POST",
				body: JSON.stringify(payload),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				const err = new Error(data.message || "Could not update password.");
				err.status = res.status;
				throw err;
			}

			// The server signed out every other device and sent this one a fresh session; keep it,
			// or this device would be signed out at its next token refresh.
			if (data.accessToken && data.refreshToken) {
				localStorage.setItem("accessToken", data.accessToken);
				localStorage.setItem("refreshToken", data.refreshToken);
			}

			setSuccessMessage(
				data.message || (hasPassword ? "Password changed." : "Password set.")
			);
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");

			if (!hasPassword) {
				setHasPassword(true);
				if (typeof updateAccount === "function") {
					updateAccount({ hasPassword: true });
				}
			}
		} catch (err) {
			setError(err.message || "Something went wrong. Please try again.");
		} finally {
			setSubmitting(false);
		}
	};

	if (loading) {
		return (
			<Box sx={{ display: "flex", alignItems: "center", gap: 2, py: 3 }} role="status">
				<CircularProgress size={24} aria-label="Loading account settings" />
				<Typography variant="body2" color="text.secondary">
					Loading password settings…
				</Typography>
			</Box>
		);
	}

	if (loadError) {
		return (
			<Alert severity="error" role="alert">
				{loadError}
			</Alert>
		);
	}

	return (
		<Box sx={{ flexGrow: 1, pt: 1, px: { xs: 0, sm: 1 } }}>
			<Typography variant="h5" fontWeight="800" mb={1.5}>
				{hasPassword ? "Change password" : "Set a password"}
			</Typography>
			<Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
				{hasPassword
					? "Enter your current password and choose a new password (at least 6 characters)."
					: "Add a password so you can sign in with your email address as well."}
			</Typography>

			{error && (
				<Alert severity="error" role="alert" sx={{ mb: 2.5 }}>
					{error}
				</Alert>
			)}

			{successMessage && (
				<Alert severity="success" role="status" sx={{ mb: 2.5 }}>
					{successMessage}
				</Alert>
			)}

			<Box
				component="form"
				onSubmit={handleSubmit}
				noValidate
				sx={{ display: "flex", flexDirection: "column", gap: 2.5, maxWidth: 440 }}
			>
				{hasPassword && (
					<TextField
						fullWidth
						label="Current password"
						type="password"
						name="currentPassword"
						value={currentPassword}
						onChange={(e) => setCurrentPassword(e.target.value)}
						required
						autoComplete="current-password"
						slotProps={{ input: { sx: { borderRadius: 2 } } }}
					/>
				)}
				<TextField
					fullWidth
					label={hasPassword ? "New password" : "Password"}
					type="password"
					name="newPassword"
					value={newPassword}
					onChange={(e) => setNewPassword(e.target.value)}
					required
					autoComplete="new-password"
					slotProps={{ input: { sx: { borderRadius: 2 } } }}
				/>
				<TextField
					fullWidth
					label={hasPassword ? "Confirm new password" : "Confirm password"}
					type="password"
					name="confirmPassword"
					value={confirmPassword}
					onChange={(e) => setConfirmPassword(e.target.value)}
					required
					autoComplete="new-password"
					slotProps={{ input: { sx: { borderRadius: 2 } } }}
				/>
				<Box sx={{ display: "flex", justifyContent: "flex-start", pt: 0.5 }}>
					<Button
						type="submit"
						variant="contained"
						color="primary"
						size="large"
						disabled={submitting}
						sx={{ minHeight: { xs: 48, sm: 44 }, width: { xs: "100%", sm: "auto" }, px: 3, borderRadius: 2 }}
					>
						{submitting ? (
							<CircularProgress size={22} color="inherit" />
						) : hasPassword ? (
							"Change password"
						) : (
							"Set password"
						)}
					</Button>
				</Box>
			</Box>
		</Box>
	);
}
