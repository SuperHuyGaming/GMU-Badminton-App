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

const norm = (v) => String(v || "").trim().toLowerCase();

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

	const emailMatches = norm(typedEmail) !== "" && norm(typedEmail) === norm(account.email);
	const canDelete = emailMatches && (!account.hasPassword || password.length > 0) && !deleting;

	const close = () => {
		if (deleting) return;
		setOpen(false);
		setTypedEmail("");
		setPassword("");
		setError("");
	};

	const handleDelete = async () => {
		if (!canDelete) return;
		setDeleting(true);
		setError("");
		try {
			const body = { confirmEmail: typedEmail.trim() };
			if (account.hasPassword) body.password = password;
			const res = await apiFetch("/api/auth/account", { method: "DELETE", body: JSON.stringify(body) });
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.message || "Could not delete your account. Please try again.");
		} catch (err) {
			setError(err.message || "Could not delete your account. Please try again.");
			setDeleting(false);
			return;
		}
		// The account is gone; sign out of this device even if the sign-out call itself fails.
		try {
			await logout();
		} catch {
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
			<Typography variant="body2" color="text.primary" paragraph>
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
						This permanently deletes your profile and your posts, comments and messages, your marketplace
						listings and your friend connections. Match results and tournament records stay for the other
						players. This cannot be undone.
					</Typography>
					{error && (
						<Alert severity="error" role="alert" sx={{ mb: 2 }}>
							{error}
						</Alert>
					)}
					<TextField
						fullWidth
						margin="dense"
						label={`Type your email (${account.email}) to confirm`}
						value={typedEmail}
						onChange={(e) => setTypedEmail(e.target.value)}
						onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
						autoComplete="off"
						disabled={deleting}
					/>
					{account.hasPassword && (
						<TextField
							fullWidth
							margin="dense"
							label="Password"
							type="password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
							autoComplete="current-password"
							disabled={deleting}
						/>
					)}
				</DialogContent>
				<DialogActions>
					<Button type="button" onClick={close} color="inherit" disabled={deleting} sx={{ minHeight: 40 }}>
						Cancel
					</Button>
					<Button type="button" onClick={handleDelete} variant="contained" color="error" disabled={!canDelete} sx={{ minHeight: 40 }}>
						{deleting ? <CircularProgress size={20} color="inherit" aria-label="Deleting" /> : "Delete permanently"}
					</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}
