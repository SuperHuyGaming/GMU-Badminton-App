// client/src/components/profile/DeleteAccountSection.jsx
// "Delete account" in Settings > Data & Privacy. The member types their account email (and their
// password if the account has one) to confirm. This section sits inside the profile form, so it
// uses plain buttons, never a nested <form>.
import { useEffect, useState } from "react";
import {
	Alert,
	Box,
	Button,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	TextField,
	Typography,
} from "@mui/material";
import { useAuth } from "../../context/AuthContext";
import apiFetch from "../../utils/api";
import { clearUserSessionData } from "../../utils/sessionCleanup";

// Phone keyboards and paste can add invisible characters around the email.
const cleanEmail = (v) => String(v || "").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim().toLowerCase();
const DELETE_TIMEOUT_MS = 60000;

export default function DeleteAccountSection() {
	const { logout } = useAuth();
	const [account, setAccount] = useState(null);
	const [open, setOpen] = useState(false);
	const [typedEmail, setTypedEmail] = useState("");
	const [password, setPassword] = useState("");
	const [deleting, setDeleting] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		let active = true;
		(async () => {
			try {
				const res = await apiFetch("/api/auth/account");
				const data = await res.json().catch(() => ({}));
				if (active && res.ok && data.email) setAccount({ email: data.email, hasPassword: Boolean(data.hasPassword) });
			} catch {
				// The section stays hidden if account details can't load.
			}
		})();
		return () => {
			active = false;
		};
	}, []);

	if (!account) return null;

	// The delete button stays tappable: a greyed-out button gives no clue what is missing.
	const missing = () => {
		if (!cleanEmail(typedEmail)) return "Type your email to confirm.";
		if (cleanEmail(typedEmail) !== cleanEmail(account.email)) {
			return `That email doesn't match. Type ${account.email} exactly.`;
		}
		if (account.hasPassword && !password) return "Type your password to confirm.";
		return "";
	};

	const close = () => {
		if (deleting) return;
		setOpen(false);
		setTypedEmail("");
		setPassword("");
		setError("");
	};

	const handleDelete = async () => {
		if (deleting) return;
		const problem = missing();
		if (problem) {
			setError(problem);
			return;
		}
		setDeleting(true);
		setError("");
		try {
			const body = { confirmEmail: cleanEmail(typedEmail) };
			if (account.hasPassword) body.password = password;
			const res = await apiFetch("/api/auth/account", {
				method: "DELETE",
				body: JSON.stringify(body),
				// Never spin forever; a timeout shows the error below.
				...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(DELETE_TIMEOUT_MS) } : {}),
			});
			const data = await res.json().catch(() => ({}));
			if (res.status === 0) throw new Error("Could not reach the server. Check your connection and try again.");
			if (!res.ok) throw new Error(data.message || "Could not delete your account. Please try again.");
		} catch (err) {
			setError(err.message || "Could not delete your account. Please try again.");
			setDeleting(false);
			return;
		}
		// The account is gone; sign out of this device even if the sign-out call itself fails.
		try {
			await logout({ accountDeleted: true });
		} catch {
			clearUserSessionData();
			localStorage.removeItem("accessToken");
			localStorage.removeItem("refreshToken");
			localStorage.removeItem("user");
			window.location.href = "/";
		}
	};

	return (
		<Box sx={{ p: 3, border: "1px solid", borderColor: "error.light", borderRadius: 3 }}>
			<Typography variant="h6" fontWeight="bold" gutterBottom>
				Delete account
			</Typography>
			<Typography variant="body2" color="text.primary" sx={{ mb: 2 }}>
				Permanently delete your account and everything you made here. This cannot be undone.
			</Typography>
			<Button type="button" variant="outlined" color="error" onClick={() => setOpen(true)} sx={{ borderRadius: 2, fontWeight: "bold", minHeight: 44 }}>
				Delete my account
			</Button>

			<Dialog open={open} onClose={close} aria-labelledby="delete-account-title" aria-describedby="delete-account-desc">
				<DialogTitle id="delete-account-title" sx={{ color: "error.main" }}>
					Delete your account?
				</DialogTitle>
				<DialogContent>
					<Typography id="delete-account-desc" variant="body2" sx={{ mb: 2 }}>
						This permanently deletes your profile, posts, comments, marketplace listings and friend connections.
						Messages you sent stay with the people you sent them to. Match results and tournament records
						stay for the other players. This cannot be undone.
					</Typography>
					<Typography variant="body2" sx={{ mb: 1, overflowWrap: "anywhere" }}>
						To confirm, type <strong>{account.email}</strong>
					</Typography>
					<TextField
						fullWidth
						margin="dense"
						label="Your email"
						type="email"
						value={typedEmail}
						onChange={(e) => {
							setTypedEmail(e.target.value);
							setError("");
						}}
						onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
						autoComplete="off"
						slotProps={{ htmlInput: { inputMode: "email", autoCapitalize: "none", autoCorrect: "off", spellCheck: false } }}
						disabled={deleting}
					/>
					{account.hasPassword && (
						<TextField
							fullWidth
							margin="dense"
							label="Password"
							type="password"
							value={password}
							onChange={(e) => {
								setPassword(e.target.value);
								setError("");
							}}
							onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
							autoComplete="current-password"
							disabled={deleting}
						/>
					)}
				</DialogContent>
				{/* Outside the scrolling area, so a phone keyboard can't hide it. */}
				{error && (
					<Alert severity="error" role="alert" sx={{ mx: 3, mt: 1, flexShrink: 0, overflowWrap: "anywhere" }}>
						{error}
					</Alert>
				)}
				<DialogActions>
					<Button type="button" onClick={close} color="inherit" disabled={deleting} sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button type="button" onClick={handleDelete} variant="contained" color="error" disabled={deleting} sx={{ minHeight: 44 }}>
						{deleting ? <CircularProgress size={20} color="inherit" aria-label="Deleting" /> : "Delete permanently"}
					</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}
