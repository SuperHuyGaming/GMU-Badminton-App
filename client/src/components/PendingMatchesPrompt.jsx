import { useState, useEffect, useCallback, useMemo } from "react";
import { Box, Paper, Typography, Button, CircularProgress } from "@mui/material";
import apiFetch from "../utils/api";
import { useAuth } from "../context/AuthContext";

export default function PendingMatchesPrompt() {
	const { user } = useAuth();
	const currentUserId = useMemo(() => user?._id || user?.id, [user?._id, user?.id]);
	const [pendingMatches, setPendingMatches] = useState([]);
	const [loadingId, setLoadingId] = useState(null);

	const fetchPendingMatches = useCallback(async () => {
		const token = localStorage.getItem("accessToken") || localStorage.getItem("token");
		if (!currentUserId || !token) {
			setPendingMatches([]);
			return;
		}
		try {
			const res = await apiFetch("/api/matches/pending");
			if (res?.status === 401) {
				setPendingMatches([]);
				return;
			}
			if (!res || !res.ok) return;
			const matches = await res.json();
			if (!Array.isArray(matches)) return;
			// Only show matches where the current user is NOT the submitter
			// i.e. the current user needs to confirm it
			const requiresConfirmation = matches.filter((m) => {
				const submitterId = m?.submittedBy?._id || m?.submittedBy;
				return submitterId && String(submitterId) !== String(currentUserId);
			});
			setPendingMatches(requiresConfirmation);
		} catch (error) {
			console.debug("Failed to fetch pending matches", error);
		}
	}, [currentUserId]);

	useEffect(() => {
		const token = localStorage.getItem("accessToken") || localStorage.getItem("token");
		if (!currentUserId || !token) {
			// eslint-disable-next-line react-hooks/set-state-in-effect
			setPendingMatches([]);
			return;
		}
		fetchPendingMatches();
		// Poll every 30 seconds
		const interval = setInterval(fetchPendingMatches, 30000);
		return () => clearInterval(interval);
	}, [currentUserId, fetchPendingMatches]);

	const handleConfirm = async (matchId) => {
		setLoadingId(matchId);
		try {
			await apiFetch(`/api/matches/${matchId}/confirm`, { method: "PUT" });
			setPendingMatches((prev) => prev.filter((m) => m._id !== matchId));
		} catch (error) {
			console.error(error);
			alert(error.message || "Failed to confirm match");
		} finally {
			setLoadingId(null);
		}
	};

	const handleDispute = async (matchId) => {
		setLoadingId(matchId);
		try {
			await apiFetch(`/api/matches/${matchId}/dispute`, { method: "PUT" });
			setPendingMatches((prev) => prev.filter((m) => m._id !== matchId));
		} catch (error) {
			console.error(error);
			alert(error.message || "Failed to dispute match");
		} finally {
			setLoadingId(null);
		}
	};

	if (!pendingMatches || pendingMatches.length === 0) return null;

	return (
		<Paper
			variant="outlined"
			role="alert"
			aria-label="Pending match score verifications"
			sx={{ mb: 3, p: 2, borderColor: "warning.main" }}
		>
			<Typography variant="subtitle2" component="h2" color="text.primary">
				Match Score Verification{pendingMatches.length > 1 ? ` (${pendingMatches.length})` : ""}
			</Typography>
			<Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
				{pendingMatches.map((match, i) => {
					const submitter = match.submittedBy?.name || "A player";
					const isBusy = loadingId !== null;
					const isThisMatchLoading = loadingId === match._id;
					return (
						<Box
							component="li"
							key={match._id}
							sx={{
								display: "flex",
								flexWrap: "wrap",
								alignItems: "center",
								justifyContent: "space-between",
								gap: 1.5,
								pt: 1.5,
								mt: i === 0 ? 0.5 : 1.5,
								borderTop: i === 0 ? 0 : 1,
								borderColor: "divider",
							}}
						>
							<Typography variant="body2" color="text.secondary" sx={{ flex: "1 1 260px" }}>
								{submitter} reported a {match.type} match score against you ({match.team1Score} - {match.team2Score}). Please verify this result.
							</Typography>
							<Box sx={{ display: "flex", gap: 1 }}>
								<Button color="inherit" size="small" variant="outlined" onClick={() => handleDispute(match._id)} disabled={isBusy} sx={{ minHeight: 40 }}>
									Dispute
								</Button>
								<Button size="small" variant="contained" onClick={() => handleConfirm(match._id)} disabled={isBusy} sx={{ minHeight: 40 }}>
									{isThisMatchLoading ? <CircularProgress size={16} color="inherit" /> : "Accept"}
								</Button>
							</Box>
						</Box>
					);
				})}
			</Box>
		</Paper>
	);
}
