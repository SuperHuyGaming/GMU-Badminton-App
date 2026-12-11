// client/src/components/messages/NewGroupDialog.jsx
// Start a group: an optional name and at least two friends.
// TODO(agy, #369 picker): replace the plain checkbox list with the full friend picker
// (search by name, selected chips, "up to 30 people" message, phone full-screen layout).
import { useState } from "react";
import {
	Alert,
	Avatar,
	Button,
	Checkbox,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	List,
	ListItem,
	ListItemAvatar,
	ListItemButton,
	ListItemText,
	TextField,
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import apiFetch from "../../utils/api";
import { getOptimizedAvatar } from "../../utils/image";

const MAX_OTHERS = 29;

export default function NewGroupDialog({ open, friends = [], onClose, onCreated }) {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("sm"));
	const [name, setName] = useState("");
	const [picked, setPicked] = useState([]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_OTHERS ? [...p, id] : p));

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
		<Dialog open={open} onClose={onClose} fullScreen={phone} fullWidth maxWidth="xs" aria-labelledby="new-group-title">
			<DialogTitle id="new-group-title">New group</DialogTitle>
			<DialogContent dividers>
				<TextField
					label="Group name (optional)"
					name="groupName"
					autoComplete="off"
					value={name}
					onChange={(e) => setName(e.target.value.slice(0, 50))}
					fullWidth
					size="small"
					slotProps={{ htmlInput: { maxLength: 50, style: { fontSize: 16 } } }}
					sx={{ mb: 2 }}
				/>
				{friends.length < 2 ? (
					<Typography color="text.secondary">A group needs at least two friends. Add friends from Players first.</Typography>
				) : (
					<>
						<Typography variant="overline" color="text.secondary" component="h3">
							{`Friends · ${picked.length} picked`}
						</Typography>
						<List dense disablePadding>
							{friends.map((f) => {
								const id = String(f._id);
								const labelId = `new-group-${id}`;
								return (
									<ListItem key={id} disablePadding>
										<ListItemButton onClick={() => toggle(id)} sx={{ minHeight: 48 }}>
											<ListItemAvatar sx={{ minWidth: 44 }}>
												<Avatar alt="" src={getOptimizedAvatar(f.profilePic || "", 64) || undefined} sx={{ width: 32, height: 32 }}>
													{f.name?.[0]}
												</Avatar>
											</ListItemAvatar>
											<ListItemText id={labelId} primary={f.name} />
											<Checkbox edge="end" checked={picked.includes(id)} tabIndex={-1} slotProps={{ input: { "aria-labelledby": labelId } }} />
										</ListItemButton>
									</ListItem>
								);
							})}
						</List>
					</>
				)}
				{error && (
					<Alert severity="warning" sx={{ mt: 2 }}>
						{error}
					</Alert>
				)}
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} color="inherit" sx={{ minHeight: 44 }}>
					Cancel
				</Button>
				<Button variant="contained" onClick={create} disabled={busy || picked.length < 2} sx={{ minHeight: 44 }}>
					Create group
				</Button>
			</DialogActions>
		</Dialog>
	);
}
