// client/src/pages/Dashboard.jsx
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button } from "@mui/material";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import PageHeader from "../components/layout/PageHeader";
import ClubUpdates from "../components/home/ClubUpdates";
import NextTournaments from "../components/home/NextTournaments";
import PlayingToday from "../components/home/PlayingToday";
import LatestPosts from "../components/home/LatestPosts";
import { CourtHours, CourtNow } from "../components/home/CourtSections";
import { FAIRFAX_TIME_ZONE } from "../components/home/courtTimes";
import { getGymSchedule } from "../utils/gymSchedule";
import { useAuth } from "../context/AuthContext";

// The time, kept right while the page is open, and when a phone comes back to it.
function useNow() {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const tick = () => setNow(Date.now());
		const timer = setInterval(tick, 60000);
		document.addEventListener("visibilitychange", tick);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", tick);
		};
	}, []);
	return now;
}

const courtServiceUrl = () => {
	const url = import.meta.env.VITE_TOURNAMENT_API_URL;
	if (url) return url.startsWith("http") ? url : `https://${url}`;
	const { hostname } = window.location;
	const local = hostname === "localhost" || hostname === "127.0.0.1" || hostname.startsWith("192.168.") || hostname.startsWith("10.");
	return local ? `http://${hostname}:8081` : null;
};

// The court service's schedule when there is one; otherwise the published one.
function useSchedule(now) {
	const [live, setLive] = useState(null);
	useEffect(() => {
		const url = courtServiceUrl();
		if (!url || import.meta.env.MODE === "test") return;
		fetch(`${url}/api/v1/courts/status`)
			.then((res) => (res.ok ? res.json() : null))
			.then(setLive)
			.catch((err) => console.error("Failed to fetch RAC schedule", err));
	}, []);
	// The service sends one day: once that is over, or it can't be read, the published schedule is used.
	const left = live?.timeSlots?.filter((s) => s.endTime > now) || [];
	return left.length > 0 ? { ...live, timeSlots: left } : getGymSchedule(now);
}

// `viewAs` is a member an admin is looking at: the page as that member sees it.
export default function Dashboard({ viewAs }) {
	const { user: authUser } = useAuth();
	const user = viewAs ? { ...viewAs, role: "user" } : authUser || JSON.parse(localStorage.getItem("user")) || {};
	const now = useNow();
	const schedule = useSchedule(now);
	const firstName = user.name?.trim().split(/\s+/)[0];

	return (
		<Box>
			<PageHeader
				title={firstName ? `Hi, ${firstName}` : "Home"}
				subtitle={new Date(now).toLocaleDateString("en-US", { timeZone: FAIRFAX_TIME_ZONE, weekday: "long", month: "long", day: "numeric" })}
				actions={
					<Button component={RouterLink} to="/matchmaking" variant="contained" startIcon={<GroupOutlinedIcon />} sx={{ display: { xs: "none", md: "inline-flex" } }}>
						Find players
					</Button>
				}
			/>

			<Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 360px" }, gridTemplateRows: { lg: "auto auto auto 1fr" }, gap: { xs: 2, sm: 3 }, alignItems: "start" }}>
				{/* About the signed-in member's own plans, so not shown when an admin views as someone. */}
				{!viewAs && <PlayingToday />}
				<CourtNow schedule={schedule} now={now} />
				{/* After court status on a phone; the right-hand column on a computer. */}
				<Box sx={{ display: "grid", gap: "inherit", minWidth: 0, gridColumn: { lg: 2 }, gridRow: { lg: "1 / 5" } }}>
					<ClubUpdates canPost={user.role === "admin"} />
					<NextTournaments />
				</Box>
				<CourtHours schedule={schedule} now={now} />
				<LatestPosts />
			</Box>
		</Box>
	);
}
