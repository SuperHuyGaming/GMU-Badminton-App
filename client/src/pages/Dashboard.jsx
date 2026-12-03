// client/src/pages/Dashboard.jsx
import { useState, useEffect } from "react";
import {
	Typography,
	Box,
	Button,
	Avatar,
	Chip,
	TextField,
	IconButton,
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions as MuiDialogActions,
	LinearProgress,
	Card,
	CardContent,
	Stack,
	Divider,
	Skeleton,
} from "@mui/material";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutlineOutlined";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import PageHeader from "../components/layout/PageHeader";
import EmptyState from "../components/EmptyState";
import { useNavigate } from "react-router-dom";
import apiFetch from "../utils/api";
import socket from "../utils/socket";
import { useAuth } from "../context/AuthContext";
import ReportMatchModal from "../components/ReportMatchModal";

// Rank Tier Helper
const getEloTier = (elo = 1200) => {
	if (elo >= 1700) return { label: "Grandmaster" };
	if (elo >= 1500) return { label: "Diamond" };
	if (elo >= 1300) return { label: "Gold" };
	if (elo >= 1100) return { label: "Silver" };
	return { label: "Bronze" };
};

export default function Dashboard() {
	const navigate = useNavigate();
	const { user: authUser } = useAuth();
	const currentUser = authUser || JSON.parse(localStorage.getItem("user")) || {};

	const [schedule, setSchedule] = useState(null);
	const [announcements, setAnnouncements] = useState([]);
	const [userMatches, setUserMatches] = useState([]);
	const [pendingMatches, setPendingMatches] = useState([]);
	const [loading, setLoading] = useState(true);

	const [newUpdateText, setNewUpdateText] = useState("");
	const [isPosting, setIsPosting] = useState(false);
	const [deleteUpdateId, setDeleteUpdateId] = useState(null);
	const [reportModalOpen, setReportModalOpen] = useState(false);

	// Load Initial Dashboard Data
	useEffect(() => {
		const fetchDashboardData = async () => {
			try {
				const [announcementsRes, pendingRes] = await Promise.all([
					apiFetch(`/api/announcements`),
					apiFetch(`/api/matches/pending`).catch(() => ({ ok: false }))
				]);

				if (announcementsRes.ok) {
					setAnnouncements(await announcementsRes.json());
				}

				if (pendingRes && pendingRes.ok) {
					const pendingList = await pendingRes.json();
					const currentId = currentUser.id || currentUser._id;
					const requiresConfirmation = (pendingList || []).filter(
						(m) => m.submittedBy?._id !== currentId && m.submittedBy !== currentId
					);
					setPendingMatches(requiresConfirmation);
				}

				// Fetch user recent match history
				const currentId = currentUser.id || currentUser._id;
				if (currentId) {
					try {
						const matchRes = await apiFetch(`/api/matches/user/${currentId}`);
						if (matchRes.ok) {
							setUserMatches(await matchRes.json());
						}
					} catch (e) {
						console.warn("Could not load user match history:", e.message);
					}
				}

				// Fetch Java Court Schedule or fallback
				let apiUrl = import.meta.env.VITE_TOURNAMENT_API_URL;
				const isLocalNetwork = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.hostname.startsWith('192.168.') || window.location.hostname.startsWith('10.');
				
				if (!apiUrl) {
					apiUrl = isLocalNetwork ? `http://${window.location.hostname}:8081` : null;
				} else if (!apiUrl.startsWith("http")) {
					apiUrl = "https://" + apiUrl;
				}

				if (apiUrl && import.meta.env.MODE !== 'test') {
					try {
						const courtRes = await fetch(`${apiUrl}/api/v1/courts/status`);
						if (courtRes.ok) {
							setSchedule(await courtRes.json());
							return;
						}
					} catch (e) {
						console.error("Failed to fetch RAC schedule", e);
					}
				}

				// FALLBACK: Mock Weekly Schedule
				const now = new Date();
				const getNextDay = (dayOfWeek) => {
					const d = new Date(now);
					d.setDate(d.getDate() + ((dayOfWeek + 7 - d.getDay()) % 7));
					return d;
				};

				const fallbackSchedule = {
					facilityName: "RAC Linn Gym Court B",
					timeSlots: [
						{ startTime: getNextDay(1).setHours(17, 0, 0), endTime: getNextDay(1).setHours(19, 0, 0), status: 'CLUB_ONLY', eventName: 'Club Badminton Practice' },
						{ startTime: getNextDay(2).setHours(16, 30, 0), endTime: getNextDay(2).setHours(18, 30, 0), status: 'DEDICATED', eventName: 'Dedicated Drop In Badminton ct. B' },
						{ startTime: getNextDay(4).setHours(19, 0, 0), endTime: getNextDay(4).setHours(21, 0, 0), status: 'DEDICATED', eventName: 'Dedicated Drop in Badminton...' },
						{ startTime: getNextDay(6).setHours(18, 0, 0), endTime: getNextDay(6).setHours(20, 0, 0), status: 'CLUB_ONLY', eventName: 'Club Badminton Practice' }
					]
				};
				fallbackSchedule.timeSlots.sort((a, b) => a.startTime - b.startTime);
				setSchedule(fallbackSchedule);

			} catch (err) {
				console.error("Failed to load dashboard data", err);
			} finally {
				setLoading(false);
			}
		};

		fetchDashboardData();

		const handleNewAnnouncement = (newAnn) =>
			setAnnouncements((prev) => [newAnn, ...prev]);
		const handleDeletedAnnouncement = (deletedId) =>
			setAnnouncements((prev) => prev.filter((a) => a._id !== deletedId));

		socket.on("announcementCreated", handleNewAnnouncement);
		socket.on("announcementDeleted", handleDeletedAnnouncement);

		return () => {
			socket.off("announcementCreated", handleNewAnnouncement);
			socket.off("announcementDeleted", handleDeletedAnnouncement);
		};
	}, [currentUser.id, currentUser._id]);

	const handlePostUpdate = async () => {
		if (!newUpdateText.trim() || currentUser?.role !== "admin") return;
		setIsPosting(true);
		try {
			await apiFetch(`/api/announcements`, {
				method: "POST",
				body: JSON.stringify({
					content: newUpdateText,
					authorName: currentUser.name,
					authorId: currentUser.id || currentUser._id,
					role: currentUser.role,
				}),
			});
			setNewUpdateText("");
		} catch (err) {
			console.error("Failed to post update", err);
		} finally {
			setIsPosting(false);
		}
	};

	const confirmDeleteUpdate = async () => {
		if (!deleteUpdateId) return;
		try {
			await apiFetch(
				`/api/announcements/${deleteUpdateId}?role=${currentUser.role}`,
				{ method: "DELETE" }
			);
		} catch (err) {
			console.error("Failed to delete update", err);
		}
		setDeleteUpdateId(null);
	};

	const handleConfirmMatch = async (matchId) => {
		try {
			await apiFetch(`/api/matches/${matchId}/confirm`, { method: "PUT" });
			setPendingMatches(prev => prev.filter(m => m._id !== matchId));
		} catch (e) {
			console.error("Failed to confirm match:", e);
		}
	};

	const handleDisputeMatch = async (matchId) => {
		try {
			await apiFetch(`/api/matches/${matchId}/dispute`, { method: "PUT" });
			setPendingMatches(prev => prev.filter(m => m._id !== matchId));
		} catch (e) {
			console.error("Failed to dispute match:", e);
		}
	};

	const formatTime = (dateString) => {
		if (!dateString) return "";
		return new Date(dateString).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		});
	};

	// Determine active court status
	const [currentTime] = useState(() => Date.now());
	const activeSlot = schedule?.timeSlots?.find(s => currentTime >= s.startTime && currentTime <= s.endTime);
	const nextSlot = schedule?.timeSlots?.find(s => s.startTime > currentTime);

	const isCourtOpen = activeSlot?.status === "DEDICATED";
	const isClubPractice = activeSlot?.status === "CLUB_ONLY";
	
	const currentCourtStatusText = isCourtOpen
		? "Dedicated Drop-In Badminton (Open Play)"
		: isClubPractice
		? "Club Practice in Session (Linn Gym ct. B)"
		: nextSlot
		? `Court Available for Open Rec (Next Session: ${new Date(nextSlot.startTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`
		: "Court Schedule Concluded for Today";

	// Player Stats
	const singlesElo = currentUser?.singlesElo || 1200;
	const doublesElo = currentUser?.doublesElo || 1200;
	const singlesTier = getEloTier(singlesElo);
	const wins = currentUser?.stats?.wins || 0;
	const losses = currentUser?.stats?.losses || 0;
	const totalMatches = currentUser?.stats?.totalMatches || (wins + losses);
	const winRate = totalMatches > 0 ? Math.round((wins / totalMatches) * 100) : 0;

	const courtStatus = isCourtOpen
		? { label: "Open for play", color: "success" }
		: isClubPractice
		? { label: "Practice in session", color: "warning" }
		: { label: "Open recreation", color: "default" };
	const timeRange = (slot) =>
		`${new Date(slot.startTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} – ${new Date(slot.endTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;

	return (
		<Box>
			<PageHeader
				title="Home"
				subtitle={`${currentUser?.name || "Player"} · ${currentUser?.skillLevel || "Intermediate"} · ${currentUser?.homeUniversity || "George Mason University"}`}
				actions={
					<>
						<Button variant="contained" startIcon={<AddCircleOutlineIcon />} onClick={() => setReportModalOpen(true)}>
							Log Match
						</Button>
						<Button variant="outlined" startIcon={<GroupOutlinedIcon />} onClick={() => navigate("/matchmaking")}>
							Find Players
						</Button>
						<Button variant="outlined" startIcon={<EmojiEventsOutlinedIcon />} onClick={() => navigate("/tournaments")}>
							Tournaments
						</Button>
					</>
				}
			/>

			{pendingMatches.length > 0 && (
				<Card sx={{ mb: 3, borderColor: "warning.main" }}>
					<CardContent>
						<Typography variant="subtitle1" component="h2">
							Pending Match Verifications ({pendingMatches.length})
						</Typography>
						<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
							An opponent reported a result. Confirm it to update both ratings, or dispute it.
						</Typography>
						<Stack divider={<Divider flexItem />} spacing={1.5}>
							{pendingMatches.map((pm) => (
								<Box key={pm._id} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
									<Box>
										<Typography variant="subtitle2">
											{pm.type === "singles" ? "Singles Match" : "Doubles Match"} • {pm.team1Score} - {pm.team2Score}
										</Typography>
										<Typography variant="caption" color="text.secondary">
											Reported by {pm.submittedBy?.name || "Opponent"}
										</Typography>
									</Box>
									<Box sx={{ display: "flex", gap: 1 }}>
										<Button size="small" variant="contained" onClick={() => handleConfirmMatch(pm._id)}>
											Confirm
										</Button>
										<Button size="small" variant="outlined" color="error" onClick={() => handleDisputeMatch(pm._id)}>
											Dispute
										</Button>
									</Box>
								</Box>
							))}
						</Stack>
					</CardContent>
				</Card>
			)}

			<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) 340px" }, gap: 3, alignItems: "start" }}>
				<Stack spacing={3} sx={{ minWidth: 0 }}>
					{/* Court status */}
					<Card component="section" aria-labelledby="court-status-heading">
						<CardContent>
							<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 2, mb: 2 }}>
								<Box sx={{ minWidth: 0 }}>
									<Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
										<Box
											component="span"
											aria-hidden="true"
											sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: isCourtOpen ? "success.main" : isClubPractice ? "warning.main" : "text.disabled" }}
										/>
										<Typography variant="overline" color="text.secondary" id="court-status-heading" component="h2">
											Court status
										</Typography>
									</Box>
									<Typography variant="h5" component="p" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
										<PlaceOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} aria-hidden="true" />
										{schedule?.facilityName || "RAC Linn Gym Court B"}
									</Typography>
									<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
										{currentCourtStatusText}
									</Typography>
								</Box>
								<Chip label={courtStatus.label} color={courtStatus.color} size="small" variant={courtStatus.color === "default" ? "outlined" : "filled"} />
							</Box>

							<Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.75 }}>
								<Typography variant="caption" color="text.secondary">
									Estimated Court Availability
								</Typography>
								<Typography variant="caption" fontWeight={600}>
									{isCourtOpen ? "100% Dedicated" : isClubPractice ? "Club Reserved" : "Shared Rec"}
								</Typography>
							</Box>
							<LinearProgress
								variant="determinate"
								value={isCourtOpen ? 100 : isClubPractice ? 35 : 60}
								color={isCourtOpen ? "success" : isClubPractice ? "warning" : "primary"}
								sx={{ height: 6, borderRadius: 3, mb: 3 }}
							/>

							<Typography variant="subtitle2" component="h3" sx={{ mb: 1.5 }}>
								Badminton hours this week
							</Typography>
							<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" }, gap: 1.5 }}>
								{schedule?.timeSlots?.map((slot, index) => {
									const isSlotActive = currentTime >= slot.startTime && currentTime <= slot.endTime;
									return (
										<Box
											key={index}
											sx={{
												p: 1.5,
												borderRadius: 1,
												border: 1,
												borderColor: isSlotActive ? "primary.main" : "divider",
												bgcolor: isSlotActive ? "action.selected" : "transparent",
												minWidth: 0,
											}}
										>
											<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, mb: 0.5 }}>
												<Typography variant="caption" fontWeight={600} color={isSlotActive ? "primary.main" : "text.secondary"}>
													{new Date(slot.startTime).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
												</Typography>
												<Chip
													label={slot.status === "DEDICATED" ? "Open" : slot.status === "CLUB_ONLY" ? "Club" : "Rec"}
													size="small"
													variant="outlined"
													color={slot.status === "DEDICATED" ? "success" : slot.status === "CLUB_ONLY" ? "warning" : "default"}
													sx={{ height: 20, fontSize: "0.6875rem" }}
												/>
											</Box>
											<Typography variant="body2" fontWeight={600} noWrap>
												{slot.eventName}
											</Typography>
											<Typography variant="caption" color="text.secondary">
												{timeRange(slot)}
											</Typography>
										</Box>
									);
								})}
							</Box>
						</CardContent>
					</Card>

					{/* Rating */}
					<Card component="section" aria-labelledby="rating-heading">
						<CardContent>
							<Typography variant="h6" component="h2" id="rating-heading" sx={{ mb: 2 }}>
								Your rating
							</Typography>
							<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5, mb: 2 }}>
								{[
									{ label: "Singles Elo", value: singlesElo, meta: `${singlesTier.label} tier` },
									{ label: "Doubles Elo", value: doublesElo, meta: "Pairs and mixed" },
								].map((stat) => (
									<Box key={stat.label} sx={{ p: 2, borderRadius: 1, bgcolor: "action.hover" }}>
										<Typography variant="caption" color="text.secondary">
											{stat.label}
										</Typography>
										<Typography variant="h2" component="p" sx={{ fontVariantNumeric: "tabular-nums", my: 0.25 }}>
											{stat.value}
										</Typography>
										<Typography variant="caption" color="text.secondary">
											{stat.meta}
										</Typography>
									</Box>
								))}
							</Box>
							{totalMatches === 0 ? (
								<Typography variant="body2" color="text.secondary">
									No competitive matches recorded yet
								</Typography>
							) : (
								<>
									<Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.75, gap: 1, flexWrap: "wrap" }}>
										<Typography variant="body2" fontWeight={600}>
											Career Record: {wins}W - {losses}L ({totalMatches} matches)
										</Typography>
										<Typography variant="body2" fontWeight={600} color="primary.main">
											{winRate}% Win Rate
										</Typography>
									</Box>
									<LinearProgress variant="determinate" value={winRate} sx={{ height: 6, borderRadius: 3 }} />
								</>
							)}
						</CardContent>
					</Card>

					{/* Recent matches */}
					<Card component="section" aria-labelledby="recent-matches-heading">
						<CardContent>
							<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
								<Typography variant="h6" component="h2" id="recent-matches-heading">
									Recent Matches
								</Typography>
								<Button size="small" onClick={() => navigate("/leaderboard")}>
									View Leaderboard
								</Button>
							</Box>
							{userMatches.length === 0 ? (
								<EmptyState
									compact
									bordered={false}
									type="no-players"
									title="No matches yet"
									description="Log a match after you play to start your rating history."
									actionLabel="Log Your First Match"
									onAction={() => setReportModalOpen(true)}
								/>
							) : (
								<Stack divider={<Divider flexItem />}>
									{userMatches.slice(0, 5).map((m) => {
										const isTeam1 = (m.team1 || []).some((p) => (p._id || p) === (currentUser.id || currentUser._id));
										// Scheduled (not yet played) matches have no score/winner: show them as upcoming
										const isUpcoming = m.status === "scheduled" || !m.winner;
										const isWinner = !isUpcoming && ((isTeam1 && m.winner === "team1") || (!isTeam1 && m.winner === "team2"));
										const opponentTeam = isTeam1 ? m.team2 : m.team1;
										const opponentNames = (opponentTeam || []).map((p) => p.name || "Opponent").join(" & ");
										return (
											<Box key={m._id} sx={{ py: 1.5, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2 }}>
												<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
													<Chip
														label={isUpcoming ? "Upcoming" : isWinner ? "Won" : "Lost"}
														size="small"
														variant="outlined"
														color={isUpcoming ? "info" : isWinner ? "success" : "error"}
														sx={{ minWidth: 76 }}
													/>
													<Box sx={{ minWidth: 0 }}>
														<Typography variant="subtitle2" noWrap>
															vs {opponentNames}
														</Typography>
														<Typography variant="caption" color="text.secondary">
															{m.type === "singles" ? "Singles" : "Doubles"} • {formatTime(isUpcoming ? m.scheduledAt || m.date : m.date)}
														</Typography>
													</Box>
												</Box>
												{!isUpcoming && (
													<Typography variant="subtitle1" sx={{ fontVariantNumeric: "tabular-nums", color: isWinner ? "success.main" : "text.secondary" }}>
														{m.team1Score} - {m.team2Score}
													</Typography>
												)}
											</Box>
										);
									})}
								</Stack>
							)}
						</CardContent>
					</Card>
				</Stack>

				{/* Club updates */}
				<Card component="section" aria-labelledby="club-updates-heading" sx={{ position: { lg: "sticky" }, top: { lg: 80 } }}>
					<CardContent>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
							<Typography variant="h6" component="h2" id="club-updates-heading">
								Club updates
							</Typography>
							<Typography variant="caption" color="text.secondary">
								{announcements.length} {announcements.length === 1 ? "post" : "posts"}
							</Typography>
						</Box>

						{currentUser?.role === "admin" && (
							<Box sx={{ mb: 2 }}>
								<TextField
									fullWidth
									multiline
									minRows={2}
									label="Post a club announcement"
									placeholder="Court closures, tournament notices, practice changes"
									value={newUpdateText}
									onChange={(e) => setNewUpdateText(e.target.value)}
									size="small"
									sx={{ mb: 1 }}
								/>
								<Button variant="contained" size="small" onClick={handlePostUpdate} disabled={isPosting || !newUpdateText.trim()}>
									{isPosting ? "Posting..." : "Publish Announcement"}
								</Button>
							</Box>
						)}

						{loading ? (
							<Stack spacing={2}>
								{[0, 1, 2].map((i) => (
									<Box key={i}>
										<Skeleton width="40%" />
										<Skeleton />
										<Skeleton width="80%" />
									</Box>
								))}
							</Stack>
						) : announcements.length === 0 ? (
							<EmptyState compact bordered={false} type="no-posts" title="No club updates" description="Announcements from club officers show up here." />
						) : (
							<Stack divider={<Divider flexItem />} spacing={2} sx={{ maxHeight: 560, overflowY: "auto", pr: 0.5 }}>
								{announcements.map((a) => (
									<Box key={a._id}>
										<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.75 }}>
											<Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
												<Avatar sx={{ width: 28, height: 28, fontSize: "0.75rem" }}>{(a.authorName || "A").charAt(0).toUpperCase()}</Avatar>
												<Box sx={{ minWidth: 0 }}>
													<Typography variant="subtitle2" noWrap>
														{a.authorName || "Club Officer"}
													</Typography>
													<Typography variant="caption" color="text.secondary" component="p">
														{formatTime(a.createdAt)}
													</Typography>
												</Box>
											</Box>
											{currentUser?.role === "admin" && (
												<IconButton size="small" onClick={() => setDeleteUpdateId(a._id)} aria-label="Delete announcement" sx={{ color: "text.secondary", "&:hover": { color: "error.main" } }}>
													<DeleteOutlineOutlinedIcon fontSize="small" />
												</IconButton>
											)}
										</Box>
										<Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
											{a.content}
										</Typography>
									</Box>
								))}
							</Stack>
						)}
					</CardContent>
				</Card>
			</Box>

			<Dialog open={!!deleteUpdateId} onClose={() => setDeleteUpdateId(null)} disableRestoreFocus maxWidth="xs" fullWidth>
				<DialogTitle>Delete Announcement?</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary">
						This removes the update for everyone. It can't be undone.
					</Typography>
				</DialogContent>
				<MuiDialogActions>
					<Button onClick={() => setDeleteUpdateId(null)} color="inherit">
						Cancel
					</Button>
					<Button onClick={confirmDeleteUpdate} variant="contained" color="error">
						Delete
					</Button>
				</MuiDialogActions>
			</Dialog>

			<ReportMatchModal open={reportModalOpen} onClose={() => setReportModalOpen(false)} />
		</Box>
	);
}
