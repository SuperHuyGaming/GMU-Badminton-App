// client/src/components/messages/NewGroupDialog.jsx
// Start a group: an optional name and at least two friends.
import { useState } from "react";
import {
	Alert,
	Box,
	Button,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	IconButton,
	Skeleton,
	TextField,
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CloseIcon from "@mui/icons-material/Close";
import BackToClose from "../BackToClose";
import FriendPicker from "./FriendPicker";
import apiFetch from "../../utils/api";

const MAX_OTHERS = 29;

export default function NewGroupDialog({ open, friends = [], friendsLoaded = true, friendsError = "", onRetryFriends, onClose, onCreated }) {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));
	const [name, setName] = useState("");
	const [picked, setPicked] = useState([]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [prevOpen, setPrevOpen] = useState(open);
	const [session, setSession] = useState(0);

	if (open !== prevOpen) {
		setPrevOpen(open);
		if (!open) {
			setName("");
			setPicked([]);
			setError("");
			setSession((s) => s + 1);
		}
	}

	const handleClose = () => {
		if (busy) return;
		setName("");
		setPicked([]);
		setError("");
		setSession((s) => s + 1);
		onClose?.();
	};

	const create = async () => {
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch("/api/groups", { method: "POST", body: JSON.stringify({ name: name.trim(), memberIds: picked }) });
			const body = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(body?.message || "Couldn't create the group. Please try again.");
			setName("");
			setPicked([]);
			onCreated?.(body);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<BackToClose active={Boolean(open)} onClose={handleClose} name="new-group" />
			<Dialog open={open} onClose={handleClose} fullScreen={phone} fullWidth maxWidth="xs" aria-labelledby="new-group-title">
				<DialogTitle
					id="new-group-title"
					sx={{
						display: "flex",
						alignItems: "center",
						gap: 1,
						...(phone && { pt: "calc(12px + env(safe-area-inset-top, 0px))", px: 1.5 }),
					}}
				>
					{phone && (
						<IconButton aria-label="Close" onClick={handleClose} disabled={busy} sx={{ width: 44, height: 44 }}>
							<ArrowBackIcon />
						</IconButton>
					)}
					<Box component="span" sx={{ flex: 1 }}>
						New group
					</Box>
					{!phone && (
						<IconButton aria-label="Close" onClick={handleClose} disabled={busy} sx={{ width: 44, height: 44 }}>
							<CloseIcon fontSize="small" />
						</IconButton>
					)}
				</DialogTitle>
				<DialogContent dividers>
					<TextField
						label="Group name (optional)"
						name="groupName"
						autoComplete="off"
						value={name}
						onChange={(e) => setName(e.target.value.slice(0, 50))}
						disabled={busy}
						fullWidth
						size="small"
						slotProps={{ htmlInput: { maxLength: 50, style: { fontSize: 16 } } }}
						sx={{ mb: 2 }}
					/>
					{friendsError ? (
						<Alert
							severity="error"
							action={
								onRetryFriends ? (
									<Button color="inherit" size="small" onClick={onRetryFriends} sx={{ minHeight: 44 }}>
										Try again
									</Button>
								) : undefined
							}
						>
							{typeof friendsError === "string" ? friendsError : "Couldn't load your friends."}
						</Alert>
					) : !friendsLoaded ? (
						<Box role="status" aria-label="Loading friends" sx={{ py: 1 }}>
							{[0, 1, 2].map((i) => (
								<Skeleton key={i} variant="rounded" height={44} sx={{ mb: 1 }} />
							))}
						</Box>
					) : friends.length < 2 ? (
						<Typography color="text.secondary">A group needs at least two friends. Add friends from Players first.</Typography>
					) : (
						<>
							<Typography variant="overline" color="text.secondary" component="h3" sx={{ display: "block", mb: 1 }}>
								{`Friends · ${picked.length} picked`}
							</Typography>
							<FriendPicker key={session} friends={friends} selected={picked} onChange={setPicked} max={MAX_OTHERS} disabled={busy} />
						</>
					)}
					{error && (
						<Alert severity="warning" sx={{ mt: 2 }}>
							{error}
						</Alert>
					)}
				</DialogContent>
				<DialogActions
					sx={{
						px: 2,
						py: 1.5,
						...(phone && { pb: "calc(12px + env(safe-area-inset-bottom, 0px))" }),
					}}
				>
					<Button onClick={handleClose} disabled={busy} color="inherit" sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button variant="contained" onClick={create} disabled={busy || picked.length < 2} sx={{ minHeight: 44 }}>
						Create group
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
}
