import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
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

export default function ForgotPassword() {
	const [email, setEmail] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [successMessage, setSuccessMessage] = useState("");
	const [error, setError] = useState("");

	const handleSubmit = async (e) => {
		e.preventDefault();
		if (submitting) return;
		setError("");
		setSuccessMessage("");

		const trimmed = email.trim();
		if (!trimmed) {
			setError("Please enter your email address.");
			return;
		}

		setSubmitting(true);
		try {
			const res = await apiFetch("/api/auth/forgot-password", {
				method: "POST",
				body: JSON.stringify({ email: trimmed }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				const err = new Error(
					data.message ||
						(res.status === 429
							? "Too many requests. Please wait before trying again."
							: "Unable to process your request.")
				);
				err.status = res.status;
				throw err;
			}
			setSuccessMessage(
				data.message || "If that email has an account, a reset link is on its way."
			);
		} catch (err) {
			if (err.status === 429) {
				setError(err.message || "Too many requests. Please wait before trying again.");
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
					Forgot password
				</Typography>
				<Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
					Enter the email for your account and we&apos;ll send a reset link.
				</Typography>

				{error && (
					<Alert severity="error" role="alert" sx={{ mb: 2 }}>
						{error}
					</Alert>
				)}

				{successMessage && (
					<Alert severity="success" role="status" sx={{ mb: 2 }}>
						{successMessage}
					</Alert>
				)}

				<form onSubmit={handleSubmit} noValidate>
					<TextField
						fullWidth
						label="Email Address"
						type="email"
						name="email"
						value={email}
						onChange={(e) => setEmail(e.target.value)}
						margin="normal"
						required
						autoComplete="email"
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
						{submitting ? <CircularProgress size={24} color="inherit" /> : "Send reset link"}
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
			</Paper>
		</Box>
	);
}
