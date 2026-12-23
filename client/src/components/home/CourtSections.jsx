import { useState } from "react";
import { Box, Button, Link, Typography } from "@mui/material";
import HomeCard from "./HomeCard";
import { byDay, clock, dayName, isBadminton, nowAndNext, sessionName } from "./courtTimes";
import { SCHEDULE_URL } from "../../data/gymSchedule";

const DAYS_SHOWN = 3;

export function CourtNow({ schedule, now }) {
	const { active, next } = nowAndNext(schedule.timeSlots || [], now);
	const color = !active ? "text.disabled" : active.status === "CLUB_ONLY" ? "warning.main" : "success.main";

	return (
		<HomeCard id="court-now-heading" title="Court status">
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Box component="span" aria-hidden="true" sx={{ width: 10, height: 10, flexShrink: 0, borderRadius: "50%", bgcolor: color }} />
				<Typography variant="h5" component="p">
					{active ? `${sessionName(active)} until ${clock(active.endTime)} ET` : "Nothing on right now"}
				</Typography>
			</Box>
			<Typography sx={{ mt: 0.5 }}>
				{next
					? `Next: ${sessionName(next)}, ${dayName(next.startTime, now).replace(/^To/, "to")} at ${clock(next.startTime)} ET`
					: active
					? "No badminton session in the next 7 days"
					: "Nothing scheduled in the next 7 days"}
			</Typography>
			<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
				{schedule.facilityName || "RAC Linn Gym Court B"}
			</Typography>
			{schedule.notices?.length > 0 && (
				<Box sx={{ mt: 2, pt: 1.5, borderTop: 1, borderColor: "divider" }}>
					{schedule.notices.map((text) => (
						<Typography key={text} variant="body2" sx={{ "& + &": { mt: 0.5 } }}>
							{text}
						</Typography>
					))}
				</Box>
			)}
		</HomeCard>
	);
}

export function CourtHours({ schedule, now }) {
	const [all, setAll] = useState(false);
	const days = byDay(schedule.timeSlots || [], now);
	const more = days.length - DAYS_SHOWN;

	return (
		<HomeCard id="court-hours-heading" title="Court hours, next 7 days">
			{days.length === 0 && <Typography color="text.secondary">No hours to show.</Typography>}
			<Box component="dl" sx={{ m: 0 }}>
				{(all ? days : days.slice(0, DAYS_SHOWN)).map(({ day, slots }) => (
					<Box key={day} sx={{ display: "grid", gridTemplateColumns: { xs: "96px minmax(0, 1fr)", sm: "128px minmax(0, 1fr)" }, gap: 1, py: 1.5, borderTop: 1, borderColor: "divider" }}>
						<Typography component="dt" variant="body2" fontWeight={600}>
							{day}
						</Typography>
						<Box component="dd" sx={{ m: 0 }}>
							{slots.map((slot) => (
								<Box key={slot.startTime} sx={{ display: "flex", flexWrap: "wrap", columnGap: 1.5, "& + &": { mt: 0.75 } }}>
									<Typography variant="body2" sx={{ minWidth: 150, fontVariantNumeric: "tabular-nums" }}>
										{clock(slot.startTime)} – {clock(slot.endTime)}
									</Typography>
									<Typography
										variant="body2"
										sx={isBadminton(slot) ? { fontWeight: 600, color: slot.status === "CLUB_ONLY" ? "text.primary" : "primary.main" } : { color: "text.secondary" }}
									>
										{slot.eventName}
									</Typography>
								</Box>
							))}
						</Box>
					</Box>
				))}
			</Box>
			{more > 0 && (
				<Button onClick={() => setAll(!all)} aria-expanded={all} sx={{ minHeight: { xs: 44, md: 36 }, px: 1, ml: -1 }}>
					{all ? "Show fewer days" : `Show ${more} more ${more === 1 ? "day" : "days"}`}
				</Button>
			)}
			<Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
				{schedule.outdated ? "The new schedule isn't here yet. " : "Times are ET and can change. "}
				<Link href={SCHEDULE_URL} target="_blank" rel="noopener noreferrer">
					Check Mason Recreation
				</Link>
			</Typography>
		</HomeCard>
	);
}
