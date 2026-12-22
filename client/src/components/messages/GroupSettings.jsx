// client/src/components/messages/GroupSettings.jsx
// Group settings: rename (admin), mute notifications, view and manage members, add friends, and leave.
import { useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	Alert,
	Avatar,
	Box,
	Button,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogContentText,
	DialogTitle,
	Divider,
	FormControlLabel,
	IconButton,
	Link,
	List,
	ListItem,
	ListItemAvatar,
	ListItemText,
	Menu,
	MenuItem,
	Switch,
	TextField,
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CloseIcon from "@mui/icons-material/Close";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PersonAddAlt1OutlinedIcon from "@mui/icons-material/PersonAddAlt1Outlined";
import BackToClose from "../BackToClose";
import FriendPicker from "./FriendPicker";
import apiFetch from "../../utils/api";
import { getOptimizedAvatar } from "../../utils/image";

const MAX_MEMBERS = 30;
const idOf = (x) => String(x?._id ?? x ?? "");

async function parseResponse(res, fallback) {
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(body?.message || fallback);
	return body;
}

export default function GroupSettings({
	open,
	onClose,
	group,
	selfId,
	muted = false,
	onChanged,
	onLeft,
	friends: friendsProp,
}) {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));

	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	// Tracks admin edits to the group name without syncing via useEffect.
	const [nameEdit, setNameEdit] = useState({ groupId: "", value: null });
	// Tracks optimistic/server-confirmed mute state keyed to the current group + prop value.
	const [muteOverride, setMuteOverride] = useState({ groupId: "", propMuted: false, value: null });

	// Member options menu state
	const [menuAnchor, setMenuAnchor] = useState(null);
	const [menuMember, setMenuMember] = useState(null);

	// Inner dialogs
	const [addOpen, setAddOpen] = useState(false);
	const [addPicked, setAddPicked] = useState([]);
	const [addError, setAddError] = useState("");
	const [loadedFriends, setLoadedFriends] = useState([]);
	const [loadingFriends, setLoadingFriends] = useState(false);
	const friendsReqRef = useRef(0);

	const [removeTarget, setRemoveTarget] = useState(null);
	const [leaveOpen, setLeaveOpen] = useState(false);
	const [adminTarget, setAdminTarget] = useState(null);

	const isOpen = Boolean(open && group);
	const groupId = group ? idOf(group) : "";
	const members = group?.members || [];
	const memberIds = members.map((m) => idOf(m.user));
	const adminId = group ? idOf(group.admin) : "";
	const selfIdStr = String(selfId || "");
	const isAdmin = Boolean(selfIdStr && adminId && selfIdStr === adminId);
	const slotsLeft = Math.max(0, MAX_MEMBERS - members.length);

	const currentName = group?.name || "";
	const nameValue = nameEdit.groupId === groupId && nameEdit.value !== null ? nameEdit.value : currentName;
	const nameChanged = nameValue.trim() !== currentName.trim();

	const isMuted =
		muteOverride.groupId === groupId && muteOverride.propMuted === Boolean(muted) && muteOverride.value !== null
			? muteOverride.value
			: Boolean(muted);

	const otherMembers = members.filter((m) => idOf(m.user) !== selfIdStr);
	const nextAdmin =
		isAdmin && otherMembers.length > 0
			? otherMembers.reduce((a, b) => (new Date(b.joinedAt) < new Date(a.joinedAt) ? b : a))
			: null;

	const friendsList = Array.isArray(friendsProp) ? friendsProp : loadedFriends;

	const closeMenu = () => {
		setMenuAnchor(null);
		setMenuMember(null);
	};

	const closeAddDialog = () => {
		if (busy) return;
		friendsReqRef.current += 1;
		setAddOpen(false);
		setAddPicked([]);
		setAddError("");
		setLoadingFriends(false);
	};

	const closeRemoveDialog = () => {
		if (busy) return;
		setRemoveTarget(null);
	};

	const closeLeaveDialog = () => {
		if (busy) return;
		setLeaveOpen(false);
	};

	const handleClose = () => {
		if (busy) return;
		closeMenu();
		setAddOpen(false);
		setRemoveTarget(null);
		setLeaveOpen(false);
		setAdminTarget(null);
		setError("");
		setNameEdit({ groupId: "", value: null });
		onClose?.();
	};

	// Each pop-up below has its own history entry, so the phone's Back closes the top one first;
	// this one only runs once they're all closed.
	const handleBack = () => {
		if (busy) return;
		handleClose();
	};

	const saveName = async (e) => {
		e?.preventDefault();
		if (!groupId || !isAdmin || !nameChanged || busy) return;
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/groups/${groupId}/name`, {
				method: "PUT",
				body: JSON.stringify({ name: nameValue.trim() }),
			});
			const updated = await parseResponse(res, "Couldn't update the group name.");
			setNameEdit({ groupId: "", value: null });
			onChanged?.(updated);
		} catch (err) {
			setError(err.message || "Couldn't update the group name.");
		} finally {
			setBusy(false);
		}
	};

	const toggleMute = async (_e, nextMuted) => {
		if (!groupId || busy) return;
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/groups/${groupId}/mute`, {
				method: "PUT",
				body: JSON.stringify({ muted: nextMuted }),
			});
			const body = await parseResponse(res, "Couldn't update notification settings.");
			setMuteOverride({
				groupId,
				propMuted: Boolean(muted),
				value: typeof body?.muted === "boolean" ? body.muted : nextMuted,
			});
		} catch (err) {
			setError(err.message || "Couldn't update notification settings.");
		} finally {
			setBusy(false);
		}
	};

	const openAddDialog = async () => {
		if (busy) return;
		setAddOpen(true);
		setAddPicked([]);
		setAddError("");
		if (Array.isArray(friendsProp) || !selfIdStr) return;

		const reqId = friendsReqRef.current + 1;
		friendsReqRef.current = reqId;
		setLoadingFriends(true);
		try {
			const res = await apiFetch(`/api/friends/${selfIdStr}`);
			const body = await parseResponse(res, "Couldn't load your friends.");
			if (friendsReqRef.current !== reqId) return;
			const list = Array.isArray(body?.friends) ? body.friends : Array.isArray(body) ? body : [];
			setLoadedFriends(list);
		} catch (err) {
			if (friendsReqRef.current !== reqId) return;
			setAddError(err.message || "Couldn't load your friends.");
		} finally {
			if (friendsReqRef.current === reqId) setLoadingFriends(false);
		}
	};

	const addPeople = async () => {
		if (!groupId || addPicked.length === 0 || busy) return;
		setBusy(true);
		setAddError("");
		try {
			const res = await apiFetch(`/api/groups/${groupId}/members`, {
				method: "POST",
				body: JSON.stringify({ memberIds: addPicked }),
			});
			const updated = await parseResponse(res, "Couldn't add those friends.");
			setAddOpen(false);
			setAddPicked([]);
			onChanged?.(updated);
		} catch (err) {
			setAddError(err.message || "Couldn't add those friends.");
		} finally {
			setBusy(false);
		}
	};

	const makeAdmin = async (person) => {
		setAdminTarget(null);
		const targetId = idOf(person);
		if (!groupId || !targetId || busy) return;
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/groups/${groupId}/admin`, {
				method: "PUT",
				body: JSON.stringify({ userId: targetId }),
			});
			const updated = await parseResponse(res, "Couldn't change the group admin.");
			onChanged?.(updated);
		} catch (err) {
			setError(err.message || "Couldn't change the group admin.");
		} finally {
			setBusy(false);
		}
	};

	const confirmRemove = async () => {
		const targetId = idOf(removeTarget);
		if (!groupId || !targetId || busy) return;
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/groups/${groupId}/members/${targetId}`, {
				method: "DELETE",
			});
			const updated = await parseResponse(res, "Couldn't remove that member.");
			setRemoveTarget(null);
			onChanged?.(updated);
		} catch (err) {
			setRemoveTarget(null);
			setError(err.message || "Couldn't remove that member.");
		} finally {
			setBusy(false);
		}
	};

	const confirmLeave = async () => {
		if (!groupId || busy) return;
		setBusy(true);
		setError("");
		try {
			const res = await apiFetch(`/api/groups/${groupId}/leave`, {
				method: "POST",
			});
			await parseResponse(res, "Couldn't leave this group.");
			setLeaveOpen(false);
			onLeft?.();
		} catch (err) {
			setLeaveOpen(false);
			setError(err.message || "Couldn't leave this group.");
		} finally {
			setBusy(false);
		}
	};

	const leaveMessage = nextAdmin
		? `Leave this group? You won't get its messages any more. ${nextAdmin.user?.name || "A member"} will become the admin.`
		: "Leave this group? You won't get its messages any more.";

	return (
		<>
			<BackToClose active={isOpen} onClose={handleBack} name="group-settings" />
			<BackToClose active={addOpen} onClose={closeAddDialog} name="group-add" />
			<BackToClose active={Boolean(removeTarget)} onClose={closeRemoveDialog} name="group-remove" />
			<BackToClose active={leaveOpen} onClose={closeLeaveDialog} name="group-leave" />
			<BackToClose active={Boolean(adminTarget)} onClose={() => !busy && setAdminTarget(null)} name="group-admin" />
			<Dialog open={isOpen} onClose={handleClose} fullScreen={phone} fullWidth maxWidth="xs" aria-labelledby="group-settings-title">
				<DialogTitle
					id="group-settings-title"
					sx={{
						display: "flex",
						alignItems: "center",
						gap: 1,
						px: 1.5,
						py: 1.25,
						...(phone && { pt: "calc(12px + env(safe-area-inset-top, 0px))" }),
					}}
				>
					<IconButton aria-label="Close settings" onClick={handleClose} disabled={busy} sx={{ width: 44, height: 44 }}>
						{phone ? <ArrowBackIcon /> : <CloseIcon fontSize="small" />}
					</IconButton>
					<Box component="span" sx={{ flex: 1, fontWeight: 700 }}>
						Group settings
					</Box>
				</DialogTitle>

				<DialogContent
					dividers
					sx={{
						px: 2,
						py: 2,
						...(phone && { pb: "calc(24px + env(safe-area-inset-bottom, 0px))" }),
					}}
				>
					{error && (
						<Alert severity="error" sx={{ mb: 2 }}>
							{error}
						</Alert>
					)}

					{/* Group name */}
					<Box sx={{ mb: 3 }}>
						<Typography variant="overline" color="text.secondary" component="h3" sx={{ display: "block", mb: 1 }}>
							Group name
						</Typography>
						{isAdmin ? (
							<Box component="form" onSubmit={saveName} sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
								<TextField
									label="Group name"
									placeholder="Add a group name"
									value={nameValue}
									onChange={(e) => setNameEdit({ groupId, value: e.target.value.slice(0, 50) })}
									disabled={busy}
									fullWidth
									size="small"
									autoComplete="off"
									slotProps={{ htmlInput: { maxLength: 50, style: { fontSize: 16 } } }}
								/>
								<Button type="submit" variant="contained" disabled={busy || !nameChanged} sx={{ minHeight: 44, flexShrink: 0 }}>
									Save
								</Button>
							</Box>
						) : currentName ? (
							<Typography variant="body1" sx={{ fontWeight: 600 }}>
								{currentName}
							</Typography>
						) : (
							<Typography variant="body2" color="text.secondary">
								No name
							</Typography>
						)}
					</Box>

					<Divider sx={{ my: 2 }} />

					{/* Mute notifications */}
					<Box sx={{ my: 1 }}>
						<FormControlLabel
							control={
								<Switch
									checked={isMuted}
									onChange={toggleMute}
									disabled={busy}
									slotProps={{ input: { role: "switch" } }}
								/>
							}
							label="Mute notifications"
							labelPlacement="start"
							sx={{
								m: 0,
								width: "100%",
								minHeight: 56,
								justifyContent: "space-between",
							}}
						/>
					</Box>

					<Divider sx={{ my: 2 }} />

					{/* Members */}
					<Box sx={{ mb: 3 }}>
						<Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, mb: 1 }}>
							<Typography variant="overline" color="text.secondary" component="h3">
								{`Members (${members.length})`}
							</Typography>
							<Button
								size="small"
								startIcon={<PersonAddAlt1OutlinedIcon />}
								onClick={openAddDialog}
								disabled={busy || slotsLeft === 0}
								sx={{ minHeight: 44 }}
							>
								Add people
							</Button>
						</Box>
						{slotsLeft === 0 && (
							<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
								{`This group is full (${MAX_MEMBERS} people).`}
							</Typography>
						)}

						<List disablePadding aria-label="Group members">
							{members.map((m) => {
								const person = m.user || {};
								const memberId = idOf(person);
								const memberName = person.name || "Unavailable user";
								const isSelf = memberId === selfIdStr;
								const isMemberAdmin = memberId === adminId;
								return (
									<ListItem
										key={memberId}
										disablePadding
										sx={{ minHeight: 56, py: 0.75 }}
										secondaryAction={
											isAdmin && !isSelf ? (
												<IconButton
													edge="end"
													aria-label={`Options for ${memberName}`}
													onClick={(e) => {
														setMenuAnchor(e.currentTarget);
														setMenuMember(person);
													}}
													disabled={busy}
													sx={{ width: 44, height: 44 }}
												>
													<MoreVertIcon />
												</IconButton>
											) : null
										}
									>
										<ListItemAvatar sx={{ minWidth: 48 }}>
											<Avatar alt="" src={getOptimizedAvatar(person.profilePic || "", 64) || undefined} sx={{ width: 36, height: 36 }}>
												{memberName[0]}
											</Avatar>
										</ListItemAvatar>
										<ListItemText
											primary={
												<Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexWrap: "wrap", pr: isAdmin && !isSelf ? 5 : 0 }}>
													<Link
														component={RouterLink}
														to={`/profile/${memberId}`}
														underline="hover"
														color="inherit"
														sx={{ fontWeight: 500 }}
													>
														{memberName}
													</Link>
													{isSelf && <Chip label="You" size="small" variant="outlined" />}
													{isMemberAdmin && <Chip label="Admin" size="small" color="primary" variant="outlined" />}
												</Box>
											}
										/>
									</ListItem>
								);
							})}
						</List>
					</Box>

					<Divider sx={{ my: 2 }} />

					{/* Leave group */}
					<Button
						variant="outlined"
						color="error"
						fullWidth
						onClick={() => setLeaveOpen(true)}
						disabled={busy}
						sx={{ minHeight: 44 }}
					>
						Leave group
					</Button>
				</DialogContent>
			</Dialog>

			{/* Member options menu (admin only) */}
			<Menu
				anchorEl={menuAnchor}
				open={Boolean(menuAnchor && menuMember)}
				onClose={closeMenu}
				anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
				transformOrigin={{ vertical: "top", horizontal: "right" }}
			>
				<MenuItem
					onClick={() => {
						const target = menuMember;
						closeMenu();
						setAdminTarget(target);
					}}
					disabled={busy}
					sx={{ minHeight: 44 }}
				>
					Make admin
				</MenuItem>
				<MenuItem
					onClick={() => {
						const target = menuMember;
						closeMenu();
						setRemoveTarget(target);
					}}
					disabled={busy}
					sx={{ minHeight: 44, color: "error.main" }}
				>
					Remove from group
				</MenuItem>
			</Menu>

			{/* Add people dialog */}
			<Dialog open={addOpen} onClose={closeAddDialog} fullScreen={phone} fullWidth maxWidth="xs" aria-labelledby="add-people-title">
				<DialogTitle
					id="add-people-title"
					sx={{
						display: "flex",
						alignItems: "center",
						gap: 1,
						px: 1.5,
						py: 1.25,
						...(phone && { pt: "calc(12px + env(safe-area-inset-top, 0px))" }),
					}}
				>
					<IconButton aria-label="Close add people" onClick={closeAddDialog} disabled={busy} sx={{ width: 44, height: 44 }}>
						{phone ? <ArrowBackIcon /> : <CloseIcon fontSize="small" />}
					</IconButton>
					<Box component="span" sx={{ flex: 1, fontWeight: 700 }}>
						Add people
					</Box>
				</DialogTitle>
				<DialogContent dividers>
					{loadingFriends ? (
						<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
							<CircularProgress size={24} aria-label="Loading friends" />
						</Box>
					) : (
						<FriendPicker
							friends={friendsList}
							selected={addPicked}
							onChange={setAddPicked}
							max={slotsLeft}
							excludeIds={memberIds}
							disabled={busy}
						/>
					)}
					{addError && (
						<Alert severity="error" sx={{ mt: 2 }}>
							{addError}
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
					<Button onClick={closeAddDialog} disabled={busy} color="inherit" sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button variant="contained" onClick={addPeople} disabled={busy || addPicked.length === 0} sx={{ minHeight: 44 }}>
						Add
					</Button>
				</DialogActions>
			</Dialog>

			{/* Remove member confirmation dialog */}
			<Dialog open={Boolean(removeTarget)} onClose={closeRemoveDialog} fullWidth maxWidth="xs" aria-labelledby="remove-member-title">
				<DialogTitle id="remove-member-title">Remove member?</DialogTitle>
				<DialogContent>
					<DialogContentText>{`Remove ${removeTarget?.name || "this person"} from the group?`}</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={closeRemoveDialog} disabled={busy} color="inherit" sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button onClick={confirmRemove} disabled={busy} color="error" variant="contained" sx={{ minHeight: 44 }}>
						Remove
					</Button>
				</DialogActions>
			</Dialog>

			{/* Make admin confirmation: there is only one admin, so this hands it over. */}
			<Dialog open={Boolean(adminTarget)} onClose={() => !busy && setAdminTarget(null)} fullWidth maxWidth="xs" aria-labelledby="make-admin-title">
				<DialogTitle id="make-admin-title">Make admin?</DialogTitle>
				<DialogContent>
					<DialogContentText>{`${adminTarget?.name || "They"} will become the group admin, and you won't be the admin any more.`}</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setAdminTarget(null)} disabled={busy} color="inherit" sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button onClick={() => makeAdmin(adminTarget)} disabled={busy} variant="contained" sx={{ minHeight: 44 }}>
						Make admin
					</Button>
				</DialogActions>
			</Dialog>

			{/* Leave group confirmation dialog */}
			<Dialog open={leaveOpen} onClose={closeLeaveDialog} fullWidth maxWidth="xs" aria-labelledby="leave-group-title">
				<DialogTitle id="leave-group-title">Leave group?</DialogTitle>
				<DialogContent>
					<DialogContentText>{leaveMessage}</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={closeLeaveDialog} disabled={busy} color="inherit" sx={{ minHeight: 44 }}>
						Cancel
					</Button>
					<Button onClick={confirmLeave} disabled={busy} color="error" variant="contained" sx={{ minHeight: 44 }}>
						Leave
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
}
