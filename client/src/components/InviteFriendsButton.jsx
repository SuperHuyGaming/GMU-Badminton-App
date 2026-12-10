// client/src/components/InviteFriendsButton.jsx
// "Invite friends": your personal link and QR code. Whoever joins through it becomes your friend.
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import PersonAddAlt1OutlinedIcon from "@mui/icons-material/PersonAddAlt1Outlined";
import apiFetch from "../utils/api";
import { inviteLink } from "../utils/invite";

export default function InviteFriendsButton({ buttonProps }) {
	const [open, setOpen] = useState(false);
	const [link, setLink] = useState("");
	const [error, setError] = useState("");
	const [copied, setCopied] = useState(false);
	const [confirmReset, setConfirmReset] = useState(false);

	const openDialog = () => {
		setOpen(true);
		setCopied(false);
		if (link) return;
		setError("");
		apiFetch("/api/invites/mine")
			.then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
			.then((body) => setLink(inviteLink(body.code)))
			.catch(() => setError("Couldn't make your invite link. Please try again."));
	};

	const copy = () =>
		navigator.clipboard
			?.writeText(link)
			.then(() => setCopied(true))
			.catch(() => setError("Couldn't copy. Press and hold the link to copy it."));

	// A fresh link; the old one stops working (e.g. it ended up somewhere public).
	const newLink = () => {
		setError("");
		setCopied(false);
		setConfirmReset(false);
		apiFetch("/api/invites/mine/reset", { method: "POST" })
			.then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
			.then((body) => setLink(inviteLink(body.code)))
			.catch(() => setError("Couldn't make a new link. Please try again."));
	};

	const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
	const share = () => navigator.share({ title: "GMU Badminton", text: "Come play badminton with me at GMU:", url: link }).catch(() => {});

	return (
		<>
			<Button variant="outlined" startIcon={<PersonAddAlt1OutlinedIcon />} onClick={openDialog} sx={{ minHeight: 44 }} {...buttonProps}>
				Invite friends
			</Button>
			<Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>Invite friends</DialogTitle>
				<DialogContent>
					<Typography color="text.secondary" sx={{ mb: 2 }}>
						Anyone who joins through your link becomes your friend (email sign-ups once they confirm their email). Friends can scan the code from your phone.
					</Typography>
					{error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
					{!link && !error && (
						<Box sx={{ display: "grid", placeItems: "center", py: 4 }}>
							<CircularProgress aria-label="Making your link" />
						</Box>
					)}
					{link && (
						<Stack spacing={2} sx={{ alignItems: "center" }}>
							<Box sx={{ p: 1.5, bgcolor: "#fff", borderRadius: 2, lineHeight: 0 }}>
								<QRCodeSVG value={link} size={200} level="M" role="img" aria-label="QR code for your invite link" />
							</Box>
							<TextField
								label="Your invite link"
								value={link}
								fullWidth
								size="small"
								onFocus={(e) => e.target.select()}
								slotProps={{ htmlInput: { readOnly: true, style: { fontSize: 16 } } }}
							/>
							{confirmReset ? (
								<Alert severity="warning" sx={{ width: "100%", "& .MuiAlert-message": { width: "100%" } }}>
									Your old link will stop working.
									<Stack direction="row" spacing={1} sx={{ mt: 1, justifyContent: "flex-end" }}>
										<Button color="inherit" size="small" onClick={() => setConfirmReset(false)} sx={{ minHeight: 44, whiteSpace: "nowrap" }}>
											Keep it
										</Button>
										<Button color="warning" variant="outlined" size="small" onClick={newLink} sx={{ minHeight: 44, whiteSpace: "nowrap" }}>
											Make new link
										</Button>
									</Stack>
								</Alert>
							) : (
								<Button size="small" color="inherit" onClick={() => setConfirmReset(true)} sx={{ minHeight: 44, color: "text.secondary", textAlign: "center" }}>
									Shared it somewhere public? Get a new link
								</Button>
							)}
						</Stack>
					)}
				</DialogContent>
				<DialogActions sx={{ px: 3, pb: 2, flexWrap: "wrap", gap: 1 }}>
					<Button onClick={() => setOpen(false)} color="inherit" sx={{ minHeight: 44 }}>
						Close
					</Button>
					{canShare && link && (
						<Button onClick={share} variant="outlined" sx={{ minHeight: 44 }}>
							Share
						</Button>
					)}
					<Button onClick={copy} variant="contained" disabled={!link} sx={{ minHeight: 44 }} aria-live="polite">
						{copied ? "Copied" : "Copy link"}
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
}
