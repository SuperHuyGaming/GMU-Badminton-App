// server/services/scraper.js
// The Weekly Forecast
function getWeeklySchedule() {
	const schedule = [];
	const days = [
		"Sunday",
		"Monday",
		"Tuesday",
		"Wednesday",
		"Thursday",
		"Friday",
		"Saturday",
	];
	const now = new Date();

	for (let i = 0; i < 7; i++) {
		const futureDate = new Date();
		futureDate.setDate(now.getDate() + i);
		const dayName = days[futureDate.getDay()];

		let status = "Open Play (Subject to Availability)";
		let location = "Linn Gym Court A/B";

		if (dayName === "Tuesday" || dayName === "Wednesday") {
			status = "Dedicated Play: 3:30 PM – 7:30 PM";
			location = "Linn Gym Court B";
		}

		schedule.push({
			date: futureDate.toLocaleDateString("en-US", {
				month: "short",
				day: "numeric",
			}),
			day: dayName,
			status: status,
			location: location,
		});
	}
	return schedule;
}

module.exports = { getWeeklySchedule };
