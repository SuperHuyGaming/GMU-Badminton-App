// RAC Linn Gym Court B schedule. This is the only file to edit when hours change.
// Sources: https://recreation.gmu.edu/facilities-hours/ and its "Linn Gym (Court B)" calendar.
// Last checked 2026-12-07. Dates are YYYY-MM-DD and times HH:MM, Fairfax time. Both ends are inclusive dates.
// Weekday numbers: 0 = Sunday ... 6 = Saturday.

export const SCHEDULE_URL = "https://recreation.gmu.edu/facilities-hours/";

// Nothing is shown after this date, so members never see an outdated schedule.
export const VALID_THROUGH = "2027-05-08";

// Badminton sessions that repeat weekly.
export const weeklySessions = [
	{ from: "2027-01-19", to: "2027-05-05", day: 2, start: "15:00", end: "19:00", status: "DEDICATED", name: "Drop-in badminton" },
	{ from: "2027-01-19", to: "2027-05-05", day: 3, start: "15:00", end: "19:00", status: "DEDICATED", name: "Drop-in badminton" },
	{ from: "2027-01-21", to: "2027-04-29", day: 4, start: "17:00", end: "19:00", status: "CLUB_ONLY", name: "Club practice", except: ["2027-03-11"] },
	{ from: "2027-01-23", to: "2027-04-24", day: 6, start: "18:00", end: "20:00", status: "CLUB_ONLY", name: "Club practice", except: ["2027-03-13", "2027-03-20"] },
];

// Single dates: the last badminton sessions of fall, then winter break, when the court is open
// to anyone whenever the RAC is open and no outside group has booked it (gaps of an hour or more).
const open = (date, start, end) => ({ date, start, end, status: "OPEN_REC", name: "Open recreation" });
export const oneTimeSessions = [
	{ date: "2026-12-07", start: "17:00", end: "19:00", status: "CLUB_ONLY", name: "Last club practice of fall" },
	{ date: "2026-12-08", start: "16:30", end: "18:00", status: "DEDICATED", name: "Drop-in badminton" },
	open("2026-12-08", "07:00", "11:30"),
	open("2026-12-08", "20:00", "23:00"),
	open("2026-12-09", "07:00", "17:30"),
	open("2026-12-09", "19:00", "20:00"),
	open("2026-12-09", "22:00", "23:00"),
	{ date: "2026-12-10", start: "19:00", end: "21:00", status: "DEDICATED", name: "Drop-in badminton" },
	open("2026-12-10", "07:00", "19:00"),
	open("2026-12-10", "21:00", "23:00"),
	open("2026-12-11", "07:00", "17:45"),
	open("2026-12-11", "19:15", "21:00"),
	open("2026-12-13", "16:00", "18:00"),
	open("2026-12-14", "07:00", "22:00"),
	open("2026-12-15", "07:00", "20:00"),
	open("2026-12-16", "07:00", "20:00"),
	open("2026-12-17", "15:00", "16:00"),
	open("2026-12-18", "15:00", "20:00"),
	open("2026-12-19", "13:00", "14:30"),
	open("2027-01-04", "15:00", "16:00"),
	open("2027-01-05", "15:00", "20:00"),
	open("2027-01-06", "15:00", "20:00"),
	open("2027-01-07", "15:00", "16:00"),
	open("2027-01-08", "15:00", "16:00"),
	open("2027-01-11", "15:00", "20:00"),
	open("2027-01-12", "15:00", "20:00"),
	open("2027-01-13", "15:00", "20:00"),
	open("2027-01-14", "15:00", "20:00"),
	open("2027-01-15", "15:00", "16:00"),
];

// Shown above the sessions while the date is in range.
export const notices = [
	{ from: "2026-12-07", to: "2026-12-08", text: "RAC closed Tuesday, Dec 8 from 11:30 AM to 4:30 PM." },
	{ from: "2026-12-08", to: "2027-01-16", text: "Club practice is over for fall and returns Thursday, Jan 21. Drop-in badminton returns Tuesday, Jan 19." },
	{ from: "2026-12-14", to: "2027-01-03", text: "RAC closed Dec 20 to Jan 3." },
	{ from: "2027-01-04", to: "2027-01-16", text: "RAC hours: Mon-Fri 3-8 PM, Sat 1-5 PM, closed Sunday." },
];
