import { useEffect, useRef, useState } from "react";
import { useInRouterContext, useLocation } from "react-router-dom";
import { Box, Button, IconButton, Paper, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import MarkEmailUnreadOutlinedIcon from "@mui/icons-material/MarkEmailUnreadOutlined";
import { useAuth } from "../context/AuthContext";
import apiFetch from "../utils/api";

const getDismissKey = (userId) => `emailVerificationBannerDismissed:${userId}`;

const readSessionDismissed = (userId) => {
	if (!userId) return false;
	try {
		return sessionStorage.getItem(getDismissKey(userId)) === "true";
	} catch {
		return false;
	}
};

function EmailVerificationBannerInner({ autoFetch = true, hideOnSmallScreens = false } = {}) {
	const auth = useAuth();
	const { user, updateAccount } = auth;
	const hasContextAccount = "account" in auth;
	const userId = user?.id || user?._id || null;

	const [localAccount, setLocalAccount] = useState(null);
	const fetchedUserRef = useRef(null);
	const [dismissedForUser, setDismissedForUser] = useState(() =>
		readSessionDismissed(userId) ? userId : null
	);
	const [sending, setSending] = useState(false);
	const [statusMessage, setStatusMessage] = useState("");
	const [errorMessage, setErrorMessage] = useState("");

	// Fallback fetch when mounted without AuthProvider (e.g., isolated tests using AuthContext.Provider).
	useEffect(() => {
		if (!autoFetch || !userId || hasContextAccount || readSessionDismissed(userId)) return;
		if (fetchedUserRef.current === userId) return;
		fetchedUserRef.current = userId;

		let active = true;
		apiFetch("/api/auth/account")
			.then((res) => (res && res.ok ? res.json() : null))
			.then((data) => {
				if (active && data) {
					setLocalAccount({ userId, ...data });
				}
			})
			.catch(() => {});

		return () => {
			active = false;
		};
	}, [autoFetch, userId, hasContextAccount]);

	// React immediately if /verify-email confirms the email in the same tab.
	useEffect(() => {
		const onAccountUpdated = (event) => {
			if (event.detail && typeof event.detail.emailVerified === "boolean" && userId) {
				setLocalAccount((prev) => ({
					...(prev && prev.userId === userId ? prev : {}),
					userId,
					...event.detail,
				}));
			}
		};
		window.addEventListener("account:updated", onAccountUpdated);
		return () => window.removeEventListener("account:updated", onAccountUpdated);
	}, [userId]);

	if (!userId) return null;

	const account = hasContextAccount
		? auth.account
		: localAccount?.userId === userId
			? localAccount
			: null;

	if (!account || account.emailVerified !== false) return null;
	if (dismissedForUser === userId || readSessionDismissed(userId)) return null;

	const handleDismiss = () => {
		try {
			sessionStorage.setItem(getDismissKey(userId), "true");
		} catch {
			// Ignore storage errors
		}
		setDismissedForUser(userId);
	};

	const handleResend = async () => {
		if (sending) return;
		setSending(true);
		setStatusMessage("");
		setErrorMessage("");
		try {
			const res = await apiFetch("/api/auth/verify-email/send", {
				method: "POST",
				body: JSON.stringify({}),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				const err = new Error(
					data.message ||
						(res.status === 429
							? "Please wait before asking for another link."
							: "Could not send confirmation email.")
				);
				err.status = res.status;
				throw err;
			}
			setStatusMessage(data.message || "Confirmation email sent.");
			if (data.emailVerified === true) {
				if (typeof updateAccount === "function") {
					updateAccount({ emailVerified: true });
				}
				setLocalAccount((prev) => ({
					...(prev && prev.userId === userId ? prev : {}),
					userId,
					emailVerified: true,
				}));
			}
		} catch (err) {
			setErrorMessage(
				err.status === 429
					? err.message || "Please wait before asking for another link."
					: err.message || "Could not send confirmation email."
			);
		} finally {
			setSending(false);
		}
	};

	return (
		<Paper
			component="section"
			aria-label="Email confirmation notice"
			variant="outlined"
			sx={{
				mb: 2,
				pl: { xs: 1.5, sm: 2 },
				pr: { xs: 0.5, sm: 2 },
				py: { xs: 0.5, sm: 1 },
				bgcolor: "background.paper",
				borderColor: "divider",
				display: hideOnSmallScreens ? { xs: "none", md: "flex" } : "flex",
				flexWrap: { xs: "nowrap", sm: "wrap" },
				alignItems: "center",
				justifyContent: "space-between",
				gap: 1,
			}}
		>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, flex: { xs: 1, sm: "1 1 220px" }, minWidth: 0 }}>
				<MarkEmailUnreadOutlinedIcon fontSize="small" color="primary" aria-hidden="true" />
				<Box sx={{ minWidth: 0 }}>
					<Typography variant="body2" sx={{ fontWeight: 500, wordBreak: "break-word" }}>
						Confirm your email
					</Typography>
					{!statusMessage && !errorMessage && (
						<Typography variant="caption" color="text.secondary" component="div">
							Open the link we sent you, so we know the address is yours.
						</Typography>
					)}
					{statusMessage && (
						<Typography variant="caption" color="success.main" role="status" component="div">
							{statusMessage}
						</Typography>
					)}
					{errorMessage && (
						<Typography variant="caption" color="error.main" role="alert" component="div">
							{errorMessage}
						</Typography>
					)}
				</Box>
			</Box>

			<Box sx={{ display: "flex", alignItems: "center", gap: { xs: 0, sm: 1 }, flexShrink: 0 }}>
				<Button
					size="small"
					variant="outlined"
					onClick={handleResend}
					disabled={sending}
					sx={{ minHeight: 44, px: 1.5, border: { xs: 0, sm: 1 }, whiteSpace: "nowrap" }}
				>
					{sending ? "Sending…" : "Resend link"}
				</Button>
				<IconButton
					onClick={handleDismiss}
					aria-label="Dismiss email confirmation banner"
					sx={{ minWidth: 44, minHeight: 44 }}
				>
					<CloseIcon fontSize="small" />
				</IconButton>
			</Box>
		</Paper>
	);
}

function RouteAwareEmailVerificationBanner({ autoFetch, hideOnSmallScreens }) {
	const { pathname } = useLocation();
	const onMessages = pathname === "/messages" || pathname.startsWith("/messages/");
	return (
		<EmailVerificationBannerInner
			autoFetch={autoFetch}
			hideOnSmallScreens={hideOnSmallScreens || onMessages}
		/>
	);
}

export default function EmailVerificationBanner({ autoFetch = true, hideOnSmallScreens = false } = {}) {
	const inRouter = useInRouterContext();
	if (inRouter) {
		return (
			<RouteAwareEmailVerificationBanner
				autoFetch={autoFetch}
				hideOnSmallScreens={hideOnSmallScreens}
			/>
		);
	}
	return (
		<EmailVerificationBannerInner
			autoFetch={autoFetch}
			hideOnSmallScreens={hideOnSmallScreens}
		/>
	);
}
