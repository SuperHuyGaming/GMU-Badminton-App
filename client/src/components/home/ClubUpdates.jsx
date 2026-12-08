import { useCallback, useEffect, useState } from "react";
import {
	Alert,
	Box,
	Button,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Divider,
	IconButton,
	Skeleton,
	Stack,
	TextField,
	Typography,
} from "@mui/material";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import HomeCard from "./HomeCard";
import apiFetch from "../../utils/api";
import socket from "../../utils/socket";

const SHOWN = 3;
const OFFLINE = "Could not reach the server. Please try again.";

const when = (date) =>
	new Date(date).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		...(new Date(date).getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
	});

// apiFetch throws when the server says no, and answers status 0 when it can't be reached.
const send = async (url, options) => {
	const res = await apiFetch(url, options);
	if (!res.ok) throw new Error(res.status === 0 ? OFFLINE : (await res.json()).message);
	return res.json();
};

const withUpdate = (update) => (list) => (list.some((u) => u._id === update._id) ? list : [update, ...list]);

export default function ClubUpdates({ canPost }) {
	const [updates, setUpdates] = useState([]);
	const [status, setStatus] = useState("loading");
	const [all, setAll] = useState(false);
	const [writing, setWriting] = useState(false);
	const [text, setText] = useState("");
	const [deleting, setDeleting] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	const load = useCallback(
		() =>
			send("/api/announcements")
				.then((list) => {
					// Keeps what arrived while this was loading.
					setUpdates((prev) => [...prev.filter((u) => !list.some((l) => l._id === u._id)), ...list]);
					setStatus("ready");
				})
				.catch(() => setStatus("failed")),
		[],
	);

	useEffect(() => {
		load();
		const added = (update) => setUpdates(withUpdate(update));
		const removed = (id) => setUpdates((list) => list.filter((u) => u._id !== id));
		socket.on("announcementCreated", added);
		socket.on("announcementDeleted", removed);
		return () => {
			socket.off("announcementCreated", added);
			socket.off("announcementDeleted", removed);
		};
	}, [load]);

	const run = async (work) => {
		setBusy(true);
		setError("");
		try {
			await work();
		} catch (err) {
			setError(err.message || OFFLINE);
		} finally {
			setBusy(false);
		}
	};

	const post = () =>
		run(async () => {
			const update = await send("/api/announcements", { method: "POST", body: JSON.stringify({ content: text }) });
			setUpdates(withUpdate(update));
			if (status === "failed") load();
			setText("");
			setWriting(false);
		});

	const remove = () =>
		run(async () => {
			await send(`/api/announcements/${deleting}`, { method: "DELETE" });
			setUpdates((list) => list.filter((u) => u._id !== deleting));
			setDeleting(null);
		});

	const startWriting = () => {
		setError("");
		setWriting(true);
	};

	const askDelete = (id) => {
		setError("");
		setDeleting(id);
	};

	const stopDeleting = () => {
		setError("");
		setDeleting(null);
	};

	const retry = () => {
		setStatus("loading");
		load();
	};

	return (
		<HomeCard
			id="club-updates-heading"
			title="Club updates"
			action={
				canPost && !writing ? (
					<Button onClick={startWriting} sx={{ minHeight: { xs: 44, md: 36 } }}>
						Post update
					</Button>
				) : null
			}
		>
			{writing && (
				<Box sx={{ mb: 2 }}>
					<TextField
						fullWidth
						multiline
						minRows={2}
						label="Club update"
						placeholder="Court closures, tournament notices, practice changes"
						value={text}
						onChange={(e) => setText(e.target.value)}
						sx={{ mb: 1 }}
					/>
					{error && !deleting && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
					<Box sx={{ display: "flex", gap: 1 }}>
						<Button variant="contained" onClick={post} disabled={busy || !text.trim()} sx={{ minHeight: { xs: 44, md: 36 } }}>
							{busy ? "Posting…" : "Post to everyone"}
						</Button>
						<Button color="inherit" onClick={() => setWriting(false)} disabled={busy} sx={{ minHeight: { xs: 44, md: 36 } }}>
							Cancel
						</Button>
					</Box>
				</Box>
			)}

			{status === "loading" ? (
				<Box>
					<Skeleton width="40%" />
					<Skeleton />
					<Skeleton width="80%" />
				</Box>
			) : status === "failed" ? (
				<Alert severity="error" action={<Button color="inherit" onClick={retry}>Try again</Button>}>
					Club updates couldn't load.
				</Alert>
			) : updates.length === 0 ? (
				<Typography color="text.secondary">No updates yet. News from club officers shows up here.</Typography>
			) : (
				<>
					<Stack divider={<Divider flexItem />} spacing={2}>
						{(all ? updates : updates.slice(0, SHOWN)).map((u) => (
							<Box key={u._id} sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
								<Box sx={{ flex: 1, minWidth: 0 }}>
									<Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{u.content}</Typography>
									<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
										{[u.authorName || "Club officer", u.timestamp && when(u.timestamp)].filter(Boolean).join(" · ")}
									</Typography>
								</Box>
								{canPost && (
									<IconButton onClick={() => askDelete(u._id)} aria-label="Delete update" sx={{ color: "text.secondary", width: { xs: 44, md: 36 }, height: { xs: 44, md: 36 } }}>
										<DeleteOutlineOutlinedIcon fontSize="small" />
									</IconButton>
								)}
							</Box>
						))}
					</Stack>
					{updates.length > SHOWN && (
						<Button onClick={() => setAll(!all)} aria-expanded={all} sx={{ minHeight: { xs: 44, md: 36 }, px: 1, ml: -1, mt: 1 }}>
							{all ? "Show fewer" : "Show older updates"}
						</Button>
					)}
				</>
			)}

			<Dialog open={Boolean(deleting)} onClose={() => !busy && stopDeleting()} maxWidth="xs" fullWidth>
				<DialogTitle>Delete this update?</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary">
						This removes it for everyone. It can't be undone.
					</Typography>
					{error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
				</DialogContent>
				<DialogActions>
					<Button onClick={stopDeleting} color="inherit" disabled={busy} sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button onClick={remove} variant="contained" color="error" disabled={busy} sx={{ minHeight: 44 }}>
						Delete
					</Button>
				</DialogActions>
			</Dialog>
		</HomeCard>
	);
}
