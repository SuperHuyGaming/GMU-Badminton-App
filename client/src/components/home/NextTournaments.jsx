import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, ButtonBase, Typography } from "@mui/material";
import HomeCard from "./HomeCard";
import apiFetch from "../../utils/api";

// A tournament day is saved as midnight UTC, so it is read in UTC, or the US sees the day before.
const day = (date) => {
	const d = new Date(date);
	const options = { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" };
	if (d.getUTCFullYear() !== new Date().getFullYear()) options.year = "numeric";
	return d.toLocaleDateString("en-US", options);
};

// That day ends in Fairfax up to 29 hours after the saved midnight.
const notOver = (t) => new Date(t.endDate || t.startDate).getTime() > Date.now() - 29 * 60 * 60 * 1000;

// The next tournaments. Nothing at all when there are none, or they can't load: it's an extra.
export default function NextTournaments() {
	const [tournaments, setTournaments] = useState([]);

	useEffect(() => {
		let current = true;
		(async () => {
			try {
				const res = await apiFetch("/api/tournaments");
				const body = res.ok ? await res.json() : {};
				const next = (body.tournaments || [])
					.filter((t) => t.startDate && !["archived", "canceled"].includes(t.status) && notOver(t))
					.sort((a, b) => new Date(a.startDate) - new Date(b.startDate))
					.slice(0, 2);
				if (current) setTournaments(next);
			} catch (err) {
				console.error("Could not load tournaments", err);
			}
		})();
		return () => {
			current = false;
		};
	}, []);

	if (tournaments.length === 0) return null;
	return (
		<HomeCard
			id="next-tournaments-heading"
			title="Next tournaments"
			action={<Button component={RouterLink} to="/tournaments" sx={{ minHeight: { xs: 44, md: 36 } }}>See all</Button>}
		>
			{tournaments.map((t) => (
				<ButtonBase
					key={t._id}
					component={RouterLink}
					to="/tournaments"
					sx={{ display: "block", width: "100%", textAlign: "left", py: 1.5, minHeight: 56, borderTop: 1, borderColor: "divider", "&:hover .name": { textDecoration: "underline" } }}
				>
					<Typography className="name" fontWeight={600}>{t.tournamentName || "Tournament"}</Typography>
					<Typography variant="body2" color="text.secondary">{[day(t.startDate), t.eventLocation].filter(Boolean).join(" · ")}</Typography>
				</ButtonBase>
			))}
		</HomeCard>
	);
}
