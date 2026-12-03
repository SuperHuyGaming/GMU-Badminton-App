// Signed-out home: what the club app does and the two ways in (join, or browse public tournaments).
import { Box, Typography, Button, Paper, List, ListItem, ListItemAvatar, ListItemText, Divider } from "@mui/material";
import EventAvailableOutlinedIcon from "@mui/icons-material/EventAvailableOutlined";
import LeaderboardOutlinedIcon from "@mui/icons-material/LeaderboardOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import BadgeOutlinedIcon from "@mui/icons-material/BadgeOutlined";
import { useNavigate } from "react-router-dom";
import { useVisits } from "../hooks/useVisits";

const FEATURES = [
	{ title: "Live RAC Status", desc: "See when the Linn Gym courts are open for drop-in before you head over.", Icon: EventAvailableOutlinedIcon },
	{ title: "Elo Leaderboards", desc: "Report matches to get a singles and doubles rating and see where you stand.", Icon: LeaderboardOutlinedIcon },
	{ title: "Active Forum", desc: "Find doubles partners, trade gear and plan sessions with other members.", Icon: ForumOutlinedIcon },
	{ title: "Player Profiles", desc: "Your level, racket and play style, so partners know what to expect.", Icon: BadgeOutlinedIcon },
];

export default function Landing() {
	const navigate = useNavigate();
	const visits = useVisits("badminton", "gmubadmintonschedule.bentruong.dev");

	return (
		<Box
			sx={{
				display: "grid",
				gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1.1fr) minmax(0, 1fr)" },
				gap: { xs: 4, md: 8 },
				alignItems: "center",
				py: { xs: 2, md: 8 },
			}}
		>
			<Box>
				<Typography variant="overline" color="primary.main" component="p" sx={{ mb: 1 }}>
					George Mason University badminton
				</Typography>
				<Typography variant="h1" sx={{ fontSize: { xs: "2rem", md: "2.5rem" }, lineHeight: 1.15, mb: 2 }}>
					Mason Badminton Connect
				</Typography>
				<Typography variant="body1" color="text.secondary" sx={{ mb: 3, maxWidth: 520, fontSize: "1.0625rem" }}>
					A student-run community platform for George Mason University badminton players. Connect, rank up, and hit the courts.
				</Typography>
				<Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
					<Button variant="contained" size="large" onClick={() => navigate("/auth")}>
						Join the Club
					</Button>
					<Button variant="outlined" size="large" onClick={() => navigate("/tournaments")}>
						Browse tournaments
					</Button>
				</Box>
				{visits && (
					<Typography variant="body2" color="text.secondary" sx={{ mt: 2.5, display: "flex", alignItems: "center", gap: 1 }}>
						<Box component="span" sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "success.main" }} />
						{visits.live} online now · {visits.total.toLocaleString()} visitors
					</Typography>
				)}
			</Box>

			<Paper variant="outlined" component="section" aria-label="What you can do">
				<List disablePadding>
					{FEATURES.map(({ title, desc, Icon }, i) => (
						<Box key={title}>
							{i > 0 && <Divider component="li" />}
							<ListItem alignItems="flex-start" sx={{ px: 2.5, py: 2 }}>
								<ListItemAvatar sx={{ minWidth: 56 }}>
									<Box
										sx={{
											width: 40,
											height: 40,
											borderRadius: 1,
											display: "grid",
											placeItems: "center",
											bgcolor: "action.selected",
											color: "primary.main",
										}}
									>
										<Icon fontSize="small" />
									</Box>
								</ListItemAvatar>
								<ListItemText
									primary={title}
									secondary={desc}
									slotProps={{
										primary: { variant: "subtitle1", component: "h2" },
										secondary: { variant: "body2", sx: { mt: 0.25 } },
									}}
								/>
							</ListItem>
						</Box>
					))}
				</List>
			</Paper>
		</Box>
	);
}
