import { VALID_THROUGH, notices, oneTimeSessions, weeklySessions } from "../data/gymSchedule";

const pad = (n) => String(n).padStart(2, "0");

const fairfaxParts = (ms) => {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "America/New_York", hourCycle: "h23",
		year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
	}).formatToParts(new Date(ms));
	return Object.fromEntries(parts.map((p) => [p.type, p.value]));
};

// Milliseconds for a date and time in Fairfax, whatever time zone the device is in.
export const fairfaxTime = (date, time) => {
	const wanted = Date.parse(`${date}T${time}:00Z`);
	const diffAt = (ms) => {
		const p = fairfaxParts(ms);
		return wanted - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
	};
	const guess = wanted + diffAt(wanted);
	return guess + diffAt(guess);
};

const addDays = (date, days) => {
	const d = new Date(`${date}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

// Sessions for today and the next six days that have not ended yet, plus notices for today.
export function getGymSchedule(now = Date.now()) {
	const p = fairfaxParts(now);
	const today = `${p.year}-${p.month}-${p.day}`;
	const timeSlots = [];

	for (let i = 0; i < 7; i += 1) {
		const date = addDays(today, i);
		if (date > VALID_THROUGH) break;
		const day = new Date(`${date}T12:00:00Z`).getUTCDay();
		const sessions = [
			...weeklySessions.filter((s) => s.day === day && date >= s.from && date <= s.to && !s.except?.includes(date)),
			...oneTimeSessions.filter((s) => s.date === date),
		];
		for (const s of sessions) {
			timeSlots.push({
				startTime: fairfaxTime(date, s.start),
				endTime: fairfaxTime(date, s.end),
				status: s.status,
				eventName: s.name,
			});
		}
	}

	return {
		facilityName: "RAC Linn Gym Court B",
		outdated: today > VALID_THROUGH,
		notices: notices.filter((n) => today >= n.from && today <= n.to).map((n) => n.text),
		timeSlots: timeSlots.filter((s) => s.endTime > now).sort((a, b) => a.startTime - b.startTime),
	};
}
