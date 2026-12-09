// Shared config for the feedback and error-report inbox.
export const PAGE_SIZE = 25;

export const KINDS = {
	feedback: ["feature", "feedback"],
	errors: ["bug"],
};

export const TYPE_CONFIG = {
	bug: { label: "Bug", color: "error" },
	feature: { label: "Feature", color: "warning" },
	feedback: { label: "Feedback", color: "info" },
};

export const SEVERITY_COLORS = {
	low: "success",
	medium: "info",
	high: "warning",
	critical: "error",
};

export const STATUS_CONFIG = {
	pending: { label: "Pending", color: "warning", countKey: "pending" },
	in_progress: { label: "In Progress", color: "info", countKey: "inProgress" },
	resolved: { label: "Resolved", color: "success", countKey: "resolved" },
	dismissed: { label: "Dismissed", color: "default", countKey: "dismissed" },
};

export const STATUS_ORDER = ["pending", "in_progress", "resolved", "dismissed"];

// Quick status actions shown in the detail view for a given status.
export const quickActionsFor = (status) => {
	if (status === "resolved" || status === "dismissed") {
		const actions = [{ status: "pending", label: "Reopen", variant: "contained", color: "primary" }];
		if (status === "dismissed") actions.push({ status: "resolved", label: "Resolve", variant: "outlined", color: "success" });
		actions.push({ status: "in_progress", label: "In progress", variant: "outlined", color: "info" });
		if (status === "resolved") actions.push({ status: "dismissed", label: "Dismiss", variant: "outlined", color: "inherit" });
		return actions;
	}

	const actions = [{ status: "resolved", label: "Resolve", variant: "contained", color: "success" }];
	if (status !== "in_progress") actions.push({ status: "in_progress", label: "In progress", variant: "outlined", color: "info" });
	actions.push({ status: "dismissed", label: "Dismiss", variant: "outlined", color: "inherit" });
	if (status === "in_progress") actions.push({ status: "pending", label: "Reopen", variant: "outlined", color: "primary" });
	return actions;
};
