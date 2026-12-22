// client/src/pages/Join.jsx
// The page an invite link opens: who invited you, then one button to sign up.
import { useEffect, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import { Avatar, Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import apiFetch from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { clearInviteCode, saveInviteCode } from "../utils/invite";

export default function Join() {
	const { code } = useParams();
	const { user } = useAuth();
	// undefined = loading, null = not valid, false = couldn't check (offline, busy server)
	const [inviter, setInviter] = useState(undefined);

	useEffect(() => {
		let live = true;
		apiFetch(`/api/invites/${encodeURIComponent(code)}`)
			.then((res) => res.json())
			// apiFetch throws on a failed request, with the status on the error.
			.catch((err) => (err?.status === 404 ? null : false))
			.then((body) => {
				if (!live) return;
				const valid = body?.firstName !== undefined;
				// Only a real "not found" drops the invite. If we couldn't check, keep it: the server
				// checks the code again at sign-up.
				if (body === null) clearInviteCode();
				else if (!user) saveInviteCode(code);
				setInviter(valid ? body : body === null ? null : false);
			});
		return () => {
			live = false;
		};
	}, [code, user]);

	return (
		<Box sx={{ minHeight: "70vh", display: "grid", placeItems: "center", px: 2, py: 4 }}>
			<Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 }, maxWidth: 440, width: "100%", textAlign: "center", borderRadius: 3 }}>
				{inviter === undefined ? (
					<CircularProgress aria-label="Loading invite" />
				) : (
					<Stack spacing={2} sx={{ alignItems: "center" }}>
						{inviter && (
							<Avatar src={inviter.profilePic || undefined} alt="" sx={{ width: 72, height: 72, fontSize: 32 }}>
								{inviter.firstName?.[0]}
							</Avatar>
						)}
						<Typography variant="h5" component="h1" fontWeight={700}>
							{inviter ? `${inviter.firstName} invited you to GMU Badminton` : "Welcome to GMU Badminton"}
						</Typography>
						<Typography color="text.secondary">
							{inviter
								? "See who's playing at the gym today, find people at your level, and you'll be friends with them as soon as you join."
								: inviter === null
									? "This invite link isn't valid anymore, but you can still join and find people to play with."
									: "See who's playing at the gym today and find people at your level."}
						</Typography>
						{user ? (
							<>
								<Typography>You're already a member, so you're all set.</Typography>
								<Button component={RouterLink} to="/" variant="contained" size="large" sx={{ minHeight: 48 }}>
									Go to Home
								</Button>
							</>
						) : (
							<>
								<Button component={RouterLink} to="/auth?mode=signup" variant="contained" size="large" fullWidth sx={{ minHeight: 48 }}>
									Join GMU Badminton
								</Button>
								<Button component={RouterLink} to="/auth" color="inherit" sx={{ minHeight: 44 }}>
									I already have an account
								</Button>
							</>
						)}
					</Stack>
				)}
			</Paper>
		</Box>
	);
}
