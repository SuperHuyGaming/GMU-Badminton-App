// client/src/components/admin/VisitorStats.jsx
import { useState, useEffect, useCallback } from "react";
import { Alert, Box, Button, Card, Paper, Skeleton, Typography } from "@mui/material";
import InsightsOutlinedIcon from "@mui/icons-material/InsightsOutlined";
import apiFetch from "../../utils/api";

const REFRESH_MS = 30000;

const STAT_ITEMS = [
	{ key: "online", label: "Online now" },
	{ key: "today", label: "Today" },
	{ key: "last7Days", label: "Last 7 days" },
	{ key: "total", label: "All time" },
];

function formatSinceDate(value) {
	if (!value) return "";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

export default function VisitorStats() {
	const [stats, setStats] = useState(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const loadStats = useCallback(async ({ showLoading = false } = {}) => {
		if (showLoading) setLoading(true);
		try {
			const res = await apiFetch("/api/admin/visits");
			if (!res || !res.ok) {
				throw new Error("Could not load visitor stats.");
			}
			const data = await res.json();
			if (!data || typeof data !== "object" || typeof data.total !== "number") {
				throw new Error("Could not load visitor stats.");
			}
			setStats({
				online: Number(data.online) || 0,
				today: Number(data.today) || 0,
				last7Days: Number(data.last7Days) || 0,
				total: Number(data.total) || 0,
				since: data.since || null,
			});
			setError("");
		} catch (err) {
			setError(err?.message || "Could not load visitor stats.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		let cancelled = false;
		let timer = null;

		const safeLoad = () => {
			if (!cancelled) {
				loadStats();
			}
		};

		const stopInterval = () => {
			if (timer !== null) {
				clearInterval(timer);
				timer = null;
			}
		};

		const startInterval = () => {
			stopInterval();
			if (document.visibilityState === "visible") {
				timer = setInterval(() => {
					if (!cancelled && document.visibilityState === "visible") {
						safeLoad();
					}
				}, REFRESH_MS);
			}
		};

		const handleVisibilityChange = () => {
			if (cancelled) return;
			if (document.visibilityState === "visible") {
				safeLoad();
				startInterval();
			} else {
				stopInterval();
			}
		};

		safeLoad();
		startInterval();
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			cancelled = true;
			stopInterval();
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	}, [loadStats]);

	const sinceFormatted = stats ? formatSinceDate(stats.since) : "";
	const description = stats
		? sinceFormatted
			? `Counting since ${sinceFormatted}. Bots and admins are not counted.`
			: "No visits recorded yet. Bots and admins are not counted."
		: "Bots and admins are not counted.";

	return (
		<Card component="section" aria-labelledby="visitor-stats-heading" sx={{ overflow: "hidden" }}>
			<Box
				sx={{
					p: 2,
					borderBottom: 1,
					borderColor: "divider",
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 1.5,
				}}
			>
				<Box sx={{ minWidth: 0, flex: "1 1 240px" }}>
					<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
						<InsightsOutlinedIcon fontSize="small" color="action" />
						<Typography id="visitor-stats-heading" variant="h6" color="text.primary">
							Visitors
						</Typography>
					</Box>
					<Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
						{description}
					</Typography>
				</Box>
			</Box>

			<Box sx={{ p: 2 }}>
				{error && (
					<Alert
						severity="error"
						role="alert"
						sx={{ mb: stats ? 2 : 0 }}
						action={
							<Button
								color="inherit"
								size="small"
								onClick={() => loadStats({ showLoading: !stats })}
								sx={{ minHeight: 40 }}
							>
								Retry
							</Button>
						}
					>
						{error}
					</Alert>
				)}

				{loading && !stats ? (
					<Box
						aria-busy="true"
						aria-label="Loading visitor stats"
						sx={{
							display: "grid",
							gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
							gap: 1.5,
						}}
					>
						{STAT_ITEMS.map((item) => (
							<Paper key={item.key} variant="outlined" sx={{ p: 2 }}>
								<Skeleton variant="text" width="60%" height={20} />
								<Skeleton variant="text" width="45%" height={36} sx={{ mt: 0.5 }} />
							</Paper>
						))}
					</Box>
				) : (
					stats && (
						<Box
							sx={{
								display: "grid",
								gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
								gap: 1.5,
							}}
						>
							{STAT_ITEMS.map((item) => (
								<Paper key={item.key} variant="outlined" sx={{ p: 2 }}>
									<Typography variant="body2" color="text.secondary">
										{item.label}
									</Typography>
									<Typography
										variant="h4"
										color="text.primary"
										sx={{ mt: 0.5, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
									>
										{stats[item.key].toLocaleString()}
									</Typography>
								</Paper>
							))}
						</Box>
					)
				)}
			</Box>
		</Card>
	);
}
