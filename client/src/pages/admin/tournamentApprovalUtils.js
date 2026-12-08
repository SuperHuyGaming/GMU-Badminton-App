export function formatDateOnly(dateVal, emptyLabel = "No date yet") {
	if (!dateVal) return emptyLabel;
	try {
		const d = new Date(dateVal);
		if (Number.isNaN(d.getTime())) return emptyLabel;
		return d.toLocaleDateString(undefined, {
			year: "numeric",
			month: "short",
			day: "numeric",
			timeZone: "UTC",
		});
	} catch {
		return emptyLabel;
	}
}

export function formatDateForInput(dateVal) {
	if (!dateVal) return "";
	try {
		const d = new Date(dateVal);
		return Number.isNaN(d.getTime()) ? "" : d.toISOString().split("T")[0];
	} catch {
		return "";
	}
}

export function dateInputToIso(value) {
	if (!value) return undefined;
	try {
		const d = new Date(value);
		return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
	} catch {
		return undefined;
	}
}

export function getUtcCalendarDay(dateVal) {
	if (!dateVal) return null;
	const trimmed = String(dateVal).trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
	try {
		const d = new Date(dateVal);
		if (Number.isNaN(d.getTime())) return null;
		const year = d.getUTCFullYear();
		const month = String(d.getUTCMonth() + 1).padStart(2, "0");
		const day = String(d.getUTCDate()).padStart(2, "0");
		return `${year}-${month}-${day}`;
	} catch {
		return null;
	}
}

export function getLocalToday(now = new Date()) {
	const year = now.getFullYear();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function getProposalDateStatus(dateVal, now = new Date()) {
	const utcDay = getUtcCalendarDay(dateVal);
	if (!utcDay) return "missing";
	if (utcDay < getLocalToday(now)) return "past";
	return "upcoming";
}

export function sortProposals(proposals, now = new Date()) {
	if (!Array.isArray(proposals)) return [];
	const upcoming = [];
	const missing = [];
	const past = [];

	for (const proposal of proposals) {
		const status = getProposalDateStatus(proposal?.date, now);
		if (status === "upcoming") {
			upcoming.push(proposal);
		} else if (status === "missing") {
			missing.push(proposal);
		} else {
			past.push(proposal);
		}
	}

	return [...upcoming, ...missing, ...past];
}

export function extractDomain(url) {
	if (!url) return "Unknown";
	try {
		return new URL(url).hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
}

export function formatSourceType(sourceType) {
	const raw = String(sourceType || "").trim();
	if (!raw) return "Other site";
	const upper = raw.toUpperCase();
	if (upper === "GOOGLE_SEARCH") return "Google search";
	if (upper === "TOURNAMENT_SOFTWARE" || upper === "TOURNAMENTSOFTWARE") return "TournamentSoftware";
	if (upper === "FACEBOOK") return "Facebook";
	if (upper === "OTHER") return "Other site";

	const spaced = raw.replace(/_/g, " ").trim().toLowerCase();
	return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "Other site";
}

export function getDiscoveryStatusMeta(status) {
	const normalized = String(status || "").toUpperCase();
	if (normalized === "PENDING_AI_REVIEW" || normalized === "PENDING") {
		return { label: "Waiting to be checked", color: "warning" };
	}
	if (normalized === "APPROVED_BY_AI" || normalized === "APPROVED") {
		return { label: "Sent for review", color: "success" };
	}
	if (normalized === "REJECTED_BY_AI" || normalized === "REJECTED") {
		return { label: "Skipped automatically", color: "error" };
	}
	if (normalized === "DUPLICATE_MERGED") {
		return { label: "Merged duplicate", color: "default" };
	}
	if (normalized === "PROCESSED") {
		return { label: "Already checked", color: "default" };
	}
	return { label: status || "Unknown", color: "default" };
}

export function getConfidenceMeta(score) {
	const value = Number.isFinite(Number(score)) ? Number(score) : 0;
	if (value >= 80) {
		return { score: value, label: "Likely right", color: "success", isLow: false };
	}
	if (value >= 60) {
		return { score: value, label: "Double-check", color: "warning", isLow: true };
	}
	return { score: value, label: "Low certainty", color: "error", isLow: true };
}

export async function parseApiResponse(res, fallbackMessage) {
	if (!res || !res.ok) {
		if (res?.status === 0) {
			throw new Error("Could not reach the server. Please try again.");
		}
		const body = await res?.json?.().catch(() => ({}));
		throw new Error(body?.message || fallbackMessage);
	}
	return (await res.json?.().catch(() => ({}))) ?? {};
}

export function getErrorMessage(err, fallbackMessage) {
	return err?.data?.message || err?.message || fallbackMessage;
}

export function buildBulkApproveConfirm(selectedProposals, now = new Date()) {
	const list = Array.isArray(selectedProposals) ? selectedProposals : [];
	const total = list.length;
	let pastCount = 0;
	let missingCount = 0;

	for (const proposal of list) {
		const dateStatus = getProposalDateStatus(proposal?.date, now);
		if (dateStatus === "past") pastCount += 1;
		else if (dateStatus === "missing") missingCount += 1;
	}

	const hasWarnings = pastCount > 0 || missingCount > 0;
	if (!hasWarnings) {
		return {
			title: "Approve selected tournaments?",
			body: `Publish ${total} ${total === 1 ? "tournament" : "tournaments"} to the public tournament list?`,
			confirmLabel: `Approve ${total}`,
			confirmColor: "primary",
			hasWarnings: false,
		};
	}

	const warningParts = [];
	if (pastCount > 0) {
		warningParts.push(`${pastCount} ${pastCount === 1 ? "tournament is" : "tournaments are"} already over`);
	}
	if (missingCount > 0) {
		warningParts.push(`${missingCount} ${missingCount === 1 ? "tournament has" : "tournaments have"} no date yet`);
	}

	return {
		title: "Approve selected tournaments with date warnings?",
		body: `Of the ${total} selected ${total === 1 ? "tournament" : "tournaments"}, ${warningParts.join(" and ")}. Are you sure you want to publish them anyway?`,
		confirmLabel: `Approve ${total} anyway`,
		confirmColor: "warning",
		hasWarnings: true,
	};
}
