import { useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { useStripTokenFromUrl } from "../hooks/useStripTokenFromUrl";
import {
	Alert,
	Box,
	Button,
	CircularProgress,
	Link,
	Paper,
	TextField,
	Typography,
} from "@mui/material";
import apiFetch from "../utils/api";

const INVALID_LINK_MESSAGE = "This link is invalid or has expired.";

export default function ResetPassword() {
	const [searchParams] = useSearchParams();
	const token = searchParams.get("token")?.trim() || "";
	useStripTokenFromUrl();

	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");
	const [linkInvalid, setLinkInvalid] = useState(!token);
	const [successMessage, setSuccessMessage] = useState("");

	const handleSubmit = async (e) => {
		e.preventDefault();
		if (submitting) return;
		setError("");

		if (password.length < 6) {
			setError("Password must be at least 6 characters.");
			return;
		}
		// bcrypt on the server reads only the first 72 bytes.
		if (new TextEncoder().encode(password).length > 72) {
			setError("Password must be at most 72 characters.");
			return;
		}
		if (password !== confirmPassword) {
			setError("Passwords do not match.");
			return;
		}

		setSubmitting(true);
		try {
			const res = await apiFetch("/api/auth/reset-password", {
				method: "POST",
				body: JSON.stringify({ token, password }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				const err = new Error(data.message || INVALID_LINK_MESSAGE);
				err.status = res.status;
				throw err;
			}
			setSuccessMessage(data.message || "Password updated. Please sign in.");
			// If this browser was signed in to the same account, that session just ended: find out now, so that
			// "Sign in" opens the sign-in page.
			if (localStorage.getItem("user")) apiFetch("/api/auth/account").catch(() => {});
		} catch (err) {
			// Only a refused LINK ends the form; a refused password keeps it (the link was not used up).
			if (/invalid or has expired/i.test(err.message || "")) {
				setLinkInvalid(true);
			} else {
				setError(err.message || "Something went wrong. Please try again.");
			}
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Box sx={{ maxWidth: 440, mx: "auto", mt: { xs: 1, md: 6 }, pb: { xs: "calc(24px + env(safe-area-inset-bottom))", md: 0 } }}>
			<Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 4 }, overflow: "hidden" }}>
				<Typography variant="h1" sx={{ mb: 0.5 }}>
					Reset password
				</Typography>

				{linkInvalid ? (
					<Box sx={{ mt: 2 }}>
						<Alert severity="error" role="alert" sx={{ mb: 2.5 }}>
							{INVALID_LINK_MESSAGE}
						</Alert>
						<Button
							component={RouterLink}
							to="/forgot-password"
							variant="contained"
							fullWidth
							size="large"
							sx={{ minHeight: { xs: 48, sm: 44 } }}
						>
							Request a new reset link
						</Button>
					</Box>
				) : successMessage ? (
					<Box sx={{ mt: 2 }}>
						<Alert severity="success" role="status" sx={{ mb: 2.5 }}>
							{successMessage}
						</Alert>
						<Button
							component={RouterLink}
							to="/auth"
							variant="contained"
							fullWidth
							size="large"
							sx={{ minHeight: { xs: 48, sm: 44 } }}
						>
							Sign in
						</Button>
					</Box>
				) : (
					<>
						<Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
							Choose a new password with at least 6 characters.
						</Typography>

						{error && (
							<Alert severity="error" role="alert" sx={{ mb: 2 }}>
								{error}
							</Alert>
						)}

						<form onSubmit={handleSubmit} noValidate>
							<TextField
								fullWidth
								label="New password"
								type="password"
								name="password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								margin="normal"
								required
								autoComplete="new-password"
							/>
							<TextField
								fullWidth
								label="Confirm password"
								type="password"
								name="confirmPassword"
								value={confirmPassword}
								onChange={(e) => setConfirmPassword(e.target.value)}
								margin="normal"
								required
								autoComplete="new-password"
							/>
							<Button
								type="submit"
								fullWidth
								variant="contained"
								color="primary"
								size="large"
								disabled={submitting}
								sx={{ mt: 2.5, minHeight: { xs: 48, sm: 44 } }}
							>
								{submitting ? <CircularProgress size={24} color="inherit" /> : "Update password"}
							</Button>
						</form>

						<Box sx={{ mt: 2.5, textAlign: "center" }}>
							<Link
								component={RouterLink}
								to="/auth"
								variant="body2"
								sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, px: 1 }}
							>
								Back to sign in
							</Link>
						</Box>
					</>
				)}
			</Paper>
		</Box>
	);
}
