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
import { useServerStatus } from "../context/ServerStatusContext";
import apiFetch from "../utils/api";

const INVALID_LINK_MESSAGE = "This link is invalid or has expired.";
const NO_ANSWER_MESSAGE = "We couldn't confirm your email just now. Please try again.";

export default function VerifyEmail() {
	const [searchParams] = useSearchParams();
	const token = searchParams.get("token")?.trim() || "";
	useStripTokenFromUrl();
	const { user, refreshAccount, updateUser } = useAuth();
	const { ready: serverReady } = useServerStatus();

	const [status, setStatus] = useState(token ? "loading" : "error");
	const [message, setMessage] = useState(token ? "" : INVALID_LINK_MESSAGE);
	const [attempt, setAttempt] = useState(1);
	const [canRetry, setCanRetry] = useState(false);

	const sentAttemptRef = useRef(null);
	const authRef = useRef({ user, refreshAccount, updateUser });
	useEffect(() => {
		authRef.current = { user, refreshAccount, updateUser };
	}, [user, refreshAccount, updateUser]);

	useEffect(() => {
		if (!token || !serverReady) return;
		if (sentAttemptRef.current === attempt) return;
		sentAttemptRef.current = attempt;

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
				// The address no longer has the token, so reloading can't help: only a refused link ends here.
				setCanRetry(err.status !== 400);
				setMessage(err.status === 400 ? INVALID_LINK_MESSAGE : err.status === 429 ? err.message : NO_ANSWER_MESSAGE);
			}
		})();

		return () => {
			active = false;
		};
	}, [token, serverReady, attempt]);

	const tryAgain = () => {
		setStatus("loading");
		setCanRetry(false);
		setAttempt((n) => n + 1);
	};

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
						{canRetry && (
							<Button onClick={tryAgain} variant="contained" fullWidth size="large" sx={{ mb: 1.5, minHeight: { xs: 48, sm: 44 } }}>
								Try again
							</Button>
						)}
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
