import { useEffect, useRef, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { useStripTokenFromUrl } from "../hooks/useStripTokenFromUrl";
import {
	Alert,
	Box,
	Button,
	CircularProgress,
	Paper,
	Typography,
} from "@mui/material";
import { useAuth } from "../context/AuthContext";
import apiFetch from "../utils/api";

const INVALID_LINK_MESSAGE = "This link is invalid or has expired.";

export default function VerifyEmail() {
	const [searchParams] = useSearchParams();
	const token = searchParams.get("token")?.trim() || "";
	useStripTokenFromUrl();
	const { user, refreshAccount, updateUser } = useAuth();

	const [status, setStatus] = useState(token ? "loading" : "error");
	const [message, setMessage] = useState(token ? "" : INVALID_LINK_MESSAGE);

	const submittedTokenRef = useRef(null);
	const authRef = useRef({ user, refreshAccount, updateUser });
	useEffect(() => {
		authRef.current = { user, refreshAccount, updateUser };
	}, [user, refreshAccount, updateUser]);

	useEffect(() => {
		if (!token) return;
		if (submittedTokenRef.current === token) return;
		submittedTokenRef.current = token;

		let active = true;
		(async () => {
			try {
				const res = await apiFetch("/api/auth/verify-email", {
					method: "POST",
					body: JSON.stringify({ token }),
				});
				const data = await res.json().catch(() => ({}));
				if (!res.ok) {
					const err = new Error(data.message || INVALID_LINK_MESSAGE);
					err.status = res.status;
					throw err;
				}
				if (!active) return;
				setStatus("success");
				setMessage(data.message || "Email confirmed.");

				const { user: currentUser, refreshAccount: refresh, updateUser: update } = authRef.current;
				if (currentUser) {
					if (typeof update === "function") {
						update({ ...currentUser, emailVerified: true });
					}
					if (typeof refresh === "function") {
						refresh().catch(() => {});
					}
					window.dispatchEvent(new CustomEvent("account:updated", { detail: { emailVerified: true } }));
				}
			} catch (err) {
				if (!active) return;
				setStatus("error");
				setMessage(err.status === 400 ? INVALID_LINK_MESSAGE : (err.message || INVALID_LINK_MESSAGE));
			}
		})();

		return () => {
			active = false;
		};
	}, [token]);

	return (
		<Box sx={{ maxWidth: 440, mx: "auto", mt: { xs: 1, md: 6 }, pb: { xs: "calc(24px + env(safe-area-inset-bottom))", md: 0 } }}>
			<Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 4 }, overflow: "hidden" }}>
				<Typography variant="h1" sx={{ mb: 2 }}>
					Confirm email
				</Typography>

				{status === "loading" && (
					<Box sx={{ display: "flex", alignItems: "center", gap: 2, py: 2 }} role="status">
						<CircularProgress size={24} aria-label="Confirming email" />
						<Typography variant="body1">Confirming your email…</Typography>
					</Box>
				)}

				{status === "success" && (
					<Box>
						<Alert severity="success" role="status" sx={{ mb: 2.5 }}>
							{message || "Email confirmed."}
						</Alert>
						<Button
							component={RouterLink}
							to={user ? "/" : "/auth"}
							variant="contained"
							fullWidth
							size="large"
							sx={{ minHeight: { xs: 48, sm: 44 } }}
						>
							{user ? "Go to home" : "Sign in"}
						</Button>
					</Box>
				)}

				{status === "error" && (
					<Box>
						<Alert severity="error" role="alert" sx={{ mb: 2.5 }}>
							{message || INVALID_LINK_MESSAGE}
						</Alert>
						<Button
							component={RouterLink}
							to={user ? "/" : "/auth"}
							variant="outlined"
							fullWidth
							size="large"
							sx={{ minHeight: { xs: 48, sm: 44 } }}
						>
							{user ? "Go to home" : "Back to sign in"}
						</Button>
					</Box>
				)}
			</Paper>
		</Box>
	);
}
