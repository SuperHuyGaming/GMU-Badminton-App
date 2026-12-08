const sameDay = (a, b) => a.toDateString() === b.toDateString();

// "Today", "Tomorrow" or "Thu, Dec 10".
export const dayName = (ms, now) => {
	const day = new Date(ms);
	const tomorrow = new Date(now);
	tomorrow.setDate(tomorrow.getDate() + 1);
	if (sameDay(day, new Date(now))) return "Today";
	if (sameDay(day, tomorrow)) return "Tomorrow";
	return day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};

export const clock = (ms) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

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
