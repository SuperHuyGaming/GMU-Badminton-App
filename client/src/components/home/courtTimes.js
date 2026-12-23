export const FAIRFAX_TIME_ZONE = "America/New_York";

const fairfaxDayKey = (ms) => {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: FAIRFAX_TIME_ZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date(ms));
	const p = Object.fromEntries(parts.map((part) => [part.type, part.value]));
	return `${p.year}-${p.month}-${p.day}`;
};

const nextDayKey = (dayKey) => {
	const d = new Date(`${dayKey}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
};

// "Today", "Tomorrow" or "Thu, Dec 10" in Fairfax time.
export const dayName = (ms, now) => {
	const dayKey = fairfaxDayKey(ms);
	const todayKey = fairfaxDayKey(now);
	if (dayKey === todayKey) return "Today";
	if (dayKey === nextDayKey(todayKey)) return "Tomorrow";
	return new Date(ms).toLocaleDateString("en-US", {
		timeZone: FAIRFAX_TIME_ZONE,
		weekday: "short",
		month: "short",
		day: "numeric",
	});
};

export const clock = (ms) =>
	new Date(ms).toLocaleTimeString("en-US", {
		timeZone: FAIRFAX_TIME_ZONE,
		hour: "numeric",
		minute: "2-digit",
	});

// Sessions in order, as [{ day: "Today", slots: [...] }].
export const byDay = (slots, now) => {
	const days = [];
	for (const slot of slots) {
		const day = dayName(slot.startTime, now);
		if (days[days.length - 1]?.day !== day) days.push({ day, slots: [] });
		days[days.length - 1].slots.push(slot);
	}
	return days;
};

export const isBadminton = (slot) => slot.status === "DEDICATED" || slot.status === "CLUB_ONLY";

// What a session is called in the court status.
export const sessionName = (slot) =>
	slot.status === "DEDICATED" ? "Drop-in badminton" : slot.status === "CLUB_ONLY" ? "Club practice" : slot.eventName;

// What is on now, and the next badminton session. With no badminton this week, the next open hours
// count instead, unless the court is already open.
export const nowAndNext = (allSlots, now) => {
	const slots = allSlots.filter((s) => s.status !== "UNAVAILABLE");
	const on = slots.filter((s) => now >= s.startTime && now < s.endTime);
	const active = on.find(isBadminton) || on[0];
	const later = slots.filter((s) => s.startTime > now);
	return { active, next: later.find(isBadminton) || (active ? undefined : later[0]) };
};
