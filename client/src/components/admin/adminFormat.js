const valid = (value) => {
	const date = new Date(value);
	return value && !Number.isNaN(date.getTime()) ? date : null;
};

export const shortDate = (value) => valid(value)?.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) || "";

export const dateAndTime = (value) =>
	valid(value)?.toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) || "";

// Midnight at the start of a date picked in the browser ("2026-12-08"), or `plusDays` after it.
export const dayStart = (day, plusDays = 0) => {
	const [y, m, d] = String(day || "").split("-").map(Number);
	const date = new Date(y, m - 1, d + plusDays);
	return day && !Number.isNaN(date.getTime()) ? date.toISOString() : "";
};

// Who wrote to whom.
export const people = (message) => `${message.sender?.name ?? "Deleted user"} → ${message.receiver?.name ?? "Deleted user"}`;

export const nameOf = (person) => person.name?.trim() || "No name";
