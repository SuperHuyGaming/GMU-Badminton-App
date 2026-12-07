import { useState, useEffect } from "react";
import {
	Snackbar,
	Paper,
	Button,
	Typography,
	Box,
	IconButton,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { aboveBottomNav } from '../theme';

export default function PWAInstallPrompt() {
	const [deferredPrompt, setDeferredPrompt] = useState(null);
	const [open, setOpen] = useState(false);

	useEffect(() => {
		const handleBeforeInstallPrompt = (e) => {
			// Prevent the mini-infobar from appearing on mobile
			e.preventDefault();
			// Stash the event so it can be triggered later.
			setDeferredPrompt(e);
			// Check if already dismissed
			const isDismissed = localStorage.getItem("pwa_install_dismissed");
			if (!isDismissed) {
				setOpen(true);
			}
		};

		window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);

		return () => {
			window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
		};
	}, []);

	const handleInstallClick = async () => {
		if (!deferredPrompt) return;
		setOpen(false);
		// Show the install prompt
		deferredPrompt.prompt();
		// Wait for the user to respond to the prompt
		const { outcome } = await deferredPrompt.userChoice;
		if (outcome === "accepted") {
			console.log("User accepted the install prompt");
		} else {
			console.log("User dismissed the install prompt");
		}
		// We've used the prompt, and can't use it again, throw it away
		setDeferredPrompt(null);
	};

	const handleDismiss = () => {
		localStorage.setItem("pwa_install_dismissed", "true");
		setOpen(false);
	};

	if (!open) return null;

	return (
		<Snackbar
			open={open}
			anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
			sx={{
				bottom: { xs: aboveBottomNav(24), md: 24 },
				zIndex: 1200,
				width: { xs: "calc(100% - 32px)", sm: 420 },
				maxWidth: "100%",
			}}
		>
			<Paper
				role="region"
				aria-labelledby="pwa-install-title"
				sx={{
					width: "100%",
					p: 2,
					boxShadow: 6,
					border: 1,
					borderColor: "divider",
					bgcolor: "background.paper",
				}}
			>
				<Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
					<Box sx={{ minWidth: 0 }}>
						<Typography id="pwa-install-title" variant="subtitle2" color="text.primary">
							Install Mason Badminton Connect
						</Typography>
						<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
							Add to your home screen for faster access and offline viewing.
						</Typography>
					</Box>
					<IconButton
						size="small"
						aria-label="Dismiss install prompt"
						onClick={handleDismiss}
						sx={{ color: "text.secondary", mt: -0.5, mr: -0.5, minWidth: { xs: 44, sm: 40 }, minHeight: { xs: 44, sm: 40 } }}
					>
						<CloseIcon fontSize="small" />
					</IconButton>
				</Box>
				<Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1, mt: 1.5 }}>
					<Button
						variant="text"
						color="inherit"
						size="small"
						onClick={handleDismiss}
						sx={{ minHeight: { xs: 44, sm: 40 } }}
					>
						Not now
					</Button>
					<Button
						variant="contained"
						color="primary"
						size="small"
						onClick={handleInstallClick}
						sx={{ minHeight: { xs: 44, sm: 40 } }}
					>
						Install
					</Button>
				</Box>
			</Paper>
		</Snackbar>
	);
}
