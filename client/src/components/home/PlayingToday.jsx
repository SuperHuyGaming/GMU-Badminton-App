// client/src/components/home/PlayingToday.jsx
// "Who's playing today": say you're going or already here, and see who else is.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Avatar, Box, Button, Chip, List, ListItemAvatar, ListItemButton, ListItemText, Skeleton, Stack, TextField, Typography } from "@mui/material";
import HomeCard from "./HomeCard";
import apiFetch from "../../utils/api";

const REFRESH_MS = 2 * 60 * 1000;

function People({ label, people }) {
	if (people.length === 0) return null;
	const headingId = `today-${label.toLowerCase().replace(/\s+/g, "-")}`;
	return (
		<Box>
			<Typography variant="overline" color="text.secondary" component="h3" id={headingId}>
				{label}
			</Typography>
			<List aria-labelledby={headingId} disablePadding>
				{people.map((p) => (
					<ListItemButton key={p.user._id} component={RouterLink} to={`/profile/${p.user._id}`} sx={{ minHeight: 56, borderRadius: 1, px: 1 }}>
						<ListItemAvatar sx={{ minWidth: 48 }}>
							<Avatar src={p.user.profilePic || undefined} alt="">
								{p.user.name?.[0]}
							</Avatar>
						</ListItemAvatar>
						<ListItemText
							primary={p.me ? `${p.user.name} (you)` : p.user.name}
							secondary={[p.user.skillLevel, p.eta].filter(Boolean).join(" · ")}
						/>
						{p.friend && <Chip label="Friend" size="small" variant="outlined" color="primary" />}
					</ListItemButton>
				))}
			</List>
		</Box>
	);
}

const CROWD = [
	{ level: "quiet", label: "Quiet", color: "success" },
	{ level: "normal", label: "Normal", color: "info" },
	{ level: "packed", label: "Packed", color: "warning" },
];
const ago = (minutes) => (minutes < 1 ? "just now" : `${minutes} min ago`);

// How busy the gym is, from the latest report by someone who's there (reports fade after 45 minutes).
function Crowd({ crowd, canReport, busy, onReport }) {
	const current = crowd && CROWD.find((c) => c.level === crowd.level);
	if (!current && !canReport) return null;
	return (
		<Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
			<Typography variant="body2" color="text.secondary" component="div" sx={{ flex: 1, display: "flex", alignItems: "center", gap: 1 }}>
				How busy:
				{current ? (
					<>
						<Chip label={current.label} color={current.color} size="small" />
						<span>{ago(crowd.minutesAgo)}</span>
					</>
				) : (
					<span>no report yet</span>
				)}
			</Typography>
			{canReport && (
				<Stack direction="row" spacing={1} role="group" aria-label="Say how busy it is">
					{CROWD.map((c) => (
						<Button
							key={c.level}
							size="small"
							variant={crowd?.level === c.level ? "contained" : "outlined"}
							aria-pressed={crowd?.level === c.level}
							color={c.color}
							disabled={busy}
							onClick={() => onReport(c.level)}
							sx={{ minHeight: 44, flex: { xs: 1, sm: "none" } }}
						>
							{c.label}
						</Button>
					))}
				</Stack>
			)}
		</Stack>
	);
}

export default function PlayingToday() {
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const [eta, setEta] = useState("");
	const [busy, setBusy] = useState(false);

	// Refreshes can overlap (timer, returning to the tab, after a tap): only the newest may update the card.
	const latest = useRef(0);
	const load = useCallback(() => {
		const request = ++latest.current;
		return apiFetch("/api/today")
			.then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
			.then((body) => {
				if (request !== latest.current) return;
				if (!Array.isArray(body?.going) || !Array.isArray(body?.here)) throw new Error("bad reply");
				setData(body);
				setError("");
			})
			.catch(() => {
				if (request === latest.current) setError("Couldn't load who's playing today. Pull to refresh or try again soon.");
			});
	}, []);

	useEffect(() => {
		load();
		const timer = setInterval(() => {
			if (document.visibilityState !== "hidden") load();
		}, REFRESH_MS);
		const handleVisibilityChange = () => {
			if (document.visibilityState === "visible") load();
		};
		document.addEventListener("visibilitychange", handleVisibilityChange);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	}, [load]);

	const send = async (method, body, url = "/api/today/me") => {
		setBusy(true);
		try {
			const res = await apiFetch(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
			if (!res.ok) throw new Error();
			await load();
		} catch {
			setError("That didn't save. Please try again.");
		} finally {
			setBusy(false);
		}
	};

	const me = data?.me;
	const counts = data?.counts;
	const nobody = data && counts.going + counts.here === 0;

	return (
		<HomeCard
			id="playing-today"
			title="Who's playing today"
			action={counts && !nobody ? <Typography variant="body2" color="text.secondary">{`${counts.going} going · ${counts.here} here`}</Typography> : null}
		>
			{error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}

			{!data && !error && (
				<Stack spacing={1} aria-hidden>
					<Skeleton variant="rounded" height={44} />
					<Skeleton variant="rounded" height={56} />
				</Stack>
			)}

			{data && (
				<Stack spacing={2}>
					{me ? (
						<Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
							<Typography role="status" sx={{ flex: 1 }}>
								{me.status === "here" ? "You're here. Have a good game!" : `You're going${me.eta ? ` ${me.eta}` : ""}.`}
							</Typography>
							{me.status === "going" && (
								<Button variant="contained" disabled={busy} onClick={() => send("PUT", { status: "here" })} sx={{ minHeight: 44 }}>
									I'm here now
								</Button>
							)}
							<Button variant="outlined" color="inherit" disabled={busy} onClick={() => send("DELETE")} sx={{ minHeight: 44 }}>
								Not going
							</Button>
						</Stack>
					) : (
						<Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
							<TextField
								label="Rough time (optional)"
								name="eta"
								autoComplete="off"
								placeholder="e.g. 7 PM…"
								value={eta}
								onChange={(e) => setEta(e.target.value.slice(0, 20))}
								size="small"
								slotProps={{ htmlInput: { maxLength: 20, style: { fontSize: 16 } } }}
								sx={{ minWidth: { sm: 180 } }}
							/>
							<Button variant="contained" disabled={busy} onClick={() => send("PUT", { status: "going", eta })} sx={{ minHeight: 44 }}>
								I'm going today
							</Button>
							<Button variant="outlined" disabled={busy} onClick={() => send("PUT", { status: "here" })} sx={{ minHeight: 44 }}>
								Here now
							</Button>
						</Stack>
					)}

					<Crowd crowd={data.crowd} canReport={me?.status === "here"} busy={busy} onReport={(level) => send("PUT", { level }, "/api/today/crowd")} />

					{nobody ? (
						<Typography color="text.secondary">Nobody yet. Be the first to say you're going.</Typography>
					) : (
						<>
							<People label="Here now" people={data.here} />
							<People label="Going" people={data.going} />
						</>
					)}
				</Stack>
			)}
		</HomeCard>
	);
}
