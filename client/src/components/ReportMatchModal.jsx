import { useState, useEffect } from "react";
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Button,
	Typography,
	Box,
	IconButton,
	Alert,
	Stack,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import RemoveIcon from "@mui/icons-material/Remove";
import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import CloseIcon from "@mui/icons-material/Close";
import apiFetch from "../utils/api";

const ScoreAdjuster = ({ label, score, setScore, isWinner, handleIncrement, handleDecrement }) => (
	<Box
		sx={{
			display: "flex",
			flexDirection: "column",
			alignItems: "center",
			p: 2,
			bgcolor: isWinner ? "action.selected" : "background.paper",
			borderRadius: 1.5,
			border: isWinner ? 2 : 1,
			borderColor: isWinner ? "primary.main" : "divider",
			flex: 1,
			minWidth: 0,
		}}
	>
		<Typography
			variant="subtitle2"
			sx={{ mb: 1.5, display: "flex", alignItems: "center", gap: 0.75, minHeight: 24 }}
		>
			{label}
			{isWinner && <EmojiEventsOutlinedIcon fontSize="small" color="primary" aria-hidden="true" />}
		</Typography>
		<Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
			<IconButton
				onClick={() => handleDecrement(setScore, score)}
				aria-label={`Decrease ${label}`}
				sx={{
					border: 1,
					borderColor: "divider",
					bgcolor: "background.paper",
					minWidth: 40,
					minHeight: 40,
					"&:hover": { bgcolor: "action.hover" },
				}}
			>
				<RemoveIcon fontSize="small" />
			</IconButton>
			<Typography
				variant="h2"
				component="span"
				sx={{
					minWidth: 48,
					textAlign: "center",
					color: isWinner ? "primary.main" : "text.primary",
				}}
			>
				{score}
			</Typography>
			<IconButton
				onClick={() => handleIncrement(setScore, score)}
				aria-label={`Increase ${label}`}
				sx={{
					border: 1,
					borderColor: "divider",
					bgcolor: "background.paper",
					minWidth: 40,
					minHeight: 40,
					"&:hover": { bgcolor: "action.hover" },
				}}
			>
				<AddIcon fontSize="small" />
			</IconButton>
		</Box>
	</Box>
);

export default function ReportMatchModal({ open, onClose, opponentId }) {
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
	const [team1Score, setTeam1Score] = useState(21);
	const [team2Score, setTeam2Score] = useState(19);
	const [loading, setLoading] = useState(false);
	const [opponent, setOpponent] = useState(null);

	useEffect(() => {
		if (open && opponentId) {
			apiFetch(`/api/profile/${opponentId}`)
				.then((res) => res.json())
				.then((data) => setOpponent(data))
				.catch((err) => console.error("Error fetching opponent", err));

			// Reset scores on open
			// eslint-disable-next-line react-hooks/set-state-in-effect
			setTeam1Score(21);
			setTeam2Score(19);
		}
	}, [open, opponentId]);

	// Badminton Scoring Validation Rule
	const validateScore = (score1, score2) => {
		const winner = Math.max(score1, score2);
		const loser = Math.min(score1, score2);

		if (winner < 21) return "The winner must reach at least 21 points.";
		if (winner === 21 && loser >= 20) return "A game ending at 21 points must be won by at least 2 points (e.g. 21-19, not 21-20).";
		if (winner > 21 && winner < 30 && winner - loser !== 2) return `A game extending past 21 points must be won by exactly 2 points (e.g. ${winner}-${winner - 2}).`;
		if (winner > 30) return "A badminton game cannot exceed 30 points.";
		if (winner === 30 && loser < 28) return "A game ending at 30 points must have a closer score (e.g., 30-28 or 30-29).";
		if (score1 === score2) return "A match cannot end in a tie.";
		return null;
	};

	const validationError = validateScore(team1Score, team2Score);

	const handleSubmit = async () => {
		if (validationError) return;
		setLoading(true);
		try {
			const payload = {
				type: "singles",
				team1: [],
				team2: [opponentId],
				team1Score,
				team2Score,
			};

			const userStr = localStorage.getItem("user");
			if (userStr) {
				const user = JSON.parse(userStr);
				payload.team1 = [user.id || user._id];
			}

			const idempotencyKey = `${payload.team1[0]}-${opponentId}-${Date.now()}`;

			await apiFetch("/api/matches", {
				method: "POST",
				headers: {
					"Idempotency-Key": idempotencyKey,
				},
				body: JSON.stringify(payload),
			});
			onClose();
			alert("Match score reported. Waiting for your opponent to confirm.");
		} catch (error) {
			console.error("Failed to report match", error);
			alert("Failed to report match: " + error.message);
		} finally {
			setLoading(false);
		}
	};

	const handleIncrement = (setter, current) => {
		if (current < 30) setter(current + 1);
	};

	const handleDecrement = (setter, current) => {
		if (current > 0) setter(current - 1);
	};

	return (
		<Dialog
			open={open}
			onClose={onClose}
			disableRestoreFocus
			aria-labelledby="report-match-dialog-title"
			fullWidth
			maxWidth="sm"
			fullScreen={fullScreen}
		>
			<DialogTitle
				id="report-match-dialog-title"
				sx={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 1,
				}}
			>
				<span>Report Match Score</span>
				<IconButton
					aria-label="Close"
					onClick={onClose}
					edge="end"
					sx={{ color: "text.secondary" }}
				>
					<CloseIcon fontSize="small" />
				</IconButton>
			</DialogTitle>
			<DialogContent>
				<Stack spacing={2}>
					<Typography variant="body2" color="text.secondary">
						Enter the final score against <strong>{opponent?.name || "Player"}</strong>. They will need to confirm it.
					</Typography>

					<Box
						sx={{
							display: "flex",
							flexDirection: { xs: "column", sm: "row" },
							justifyContent: "center",
							alignItems: "stretch",
							gap: 2,
							py: 1,
						}}
					>
						<ScoreAdjuster
							label="Your Score"
							score={team1Score}
							setScore={setTeam1Score}
							isWinner={team1Score > team2Score && !validationError}
							handleIncrement={handleIncrement}
							handleDecrement={handleDecrement}
						/>
						<Typography
							variant="subtitle2"
							color="text.secondary"
							sx={{ alignSelf: "center", textAlign: "center" }}
						>
							VS
						</Typography>
						<ScoreAdjuster
							label="Opponent"
							score={team2Score}
							setScore={setTeam2Score}
							isWinner={team2Score > team1Score && !validationError}
							handleIncrement={handleIncrement}
							handleDecrement={handleDecrement}
						/>
					</Box>

					{validationError && (
						<Alert severity="warning">
							{validationError}
						</Alert>
					)}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} color="inherit">
					Cancel
				</Button>
				<Button
					variant="contained"
					color="primary"
					onClick={handleSubmit}
					disabled={loading || !!validationError}
				>
					{loading ? "Submitting..." : "Submit Score"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
