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

export default function Dashboard() {
	const navigate = useNavigate();
	const { user: authUser } = useAuth();
	const currentUser = authUser || JSON.parse(localStorage.getItem("user")) || {};

	const [schedule, setSchedule] = useState(null);
	const [announcements, setAnnouncements] = useState([]);
	const [loading, setLoading] = useState(true);

	const [newUpdateText, setNewUpdateText] = useState("");
	const [isPosting, setIsPosting] = useState(false);
	const [deleteUpdateId, setDeleteUpdateId] = useState(null);

	// Load Initial Dashboard Data
	useEffect(() => {
		const fetchDashboardData = async () => {
			try {
				const announcementsRes = await apiFetch(`/api/announcements`);

				if (announcementsRes.ok) {
					setAnnouncements(await announcementsRes.json());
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
	}, []);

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
						<Button variant="contained" startIcon={<GroupOutlinedIcon />} onClick={() => navigate("/matchmaking")} sx={{ minHeight: { xs: 44, md: undefined }, flex: { xs: "1 1 auto", sm: "0 0 auto" } }}>
							Find Players
						</Button>
						<Button variant="outlined" startIcon={<EmojiEventsOutlinedIcon />} onClick={() => navigate("/tournaments")} sx={{ minHeight: { xs: 44, md: undefined }, flex: { xs: "1 1 auto", sm: "0 0 auto" } }}>
							Tournaments
						</Button>
					</>
				}
			/>

			<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) 340px" }, gap: 3, alignItems: "start" }}>
				{/* Court status */}
				<Card
					component="section"
					aria-labelledby="court-status-heading"
					sx={{
						minWidth: 0,
						mx: { xs: -2, sm: 0 },
						borderRadius: { xs: 0, sm: undefined },
						borderLeft: { xs: 0, sm: undefined },
						borderRight: { xs: 0, sm: undefined },
					}}
				>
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

				{/* Club updates */}
				<Card
					component="section"
					aria-labelledby="club-updates-heading"
					sx={{
						position: { lg: "sticky" },
						top: { lg: 80 },
						mx: { xs: -2, sm: 0 },
						borderRadius: { xs: 0, sm: undefined },
						borderLeft: { xs: 0, sm: undefined },
						borderRight: { xs: 0, sm: undefined },
					}}
				>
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
								<Button variant="contained" size="small" onClick={handlePostUpdate} disabled={isPosting || !newUpdateText.trim()} sx={{ minHeight: { xs: 44, md: undefined }, width: { xs: "100%", sm: "auto" } }}>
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
							<Stack divider={<Divider flexItem />} spacing={2} sx={{ maxHeight: { xs: "none", md: 560 }, overflowY: { xs: "visible", md: "auto" }, pr: { xs: 0, md: 0.5 } }}>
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
												<IconButton size="small" onClick={() => setDeleteUpdateId(a._id)} aria-label="Delete announcement" sx={{ color: "text.secondary", minWidth: { xs: 44, md: undefined }, minHeight: { xs: 44, md: undefined }, "&:hover": { color: "error.main" } }}>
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
		</Box>
	);
}
