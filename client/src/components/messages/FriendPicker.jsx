// client/src/components/messages/FriendPicker.jsx
// Reusable friend picker with search, removable chips for picked friends, and a group-size limit.
import { useEffect, useId, useRef, useState } from "react";
import {
	Avatar,
	Box,
	Checkbox,
	Chip,
	IconButton,
	InputAdornment,
	List,
	ListItem,
	ListItemAvatar,
	ListItemButton,
	ListItemText,
	TextField,
	Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import SearchIcon from "@mui/icons-material/Search";
import { getOptimizedAvatar } from "../../utils/image";

const idOf = (x) => String(x?._id ?? x ?? "");

export default function FriendPicker({ friends = [], selected = [], onChange, max = 29, excludeIds = [], disabled = false }) {
	const [query, setQuery] = useState("");
	const idPrefix = useId();
	const searchInputRef = useRef(null);
	const pickedRowRef = useRef(null);

	const excludedSet = new Set(excludeIds.map(String));
	const selectedIds = selected.map(String);
	const selectedSet = new Set(selectedIds);
	const limitReached = typeof max === "number" && selectedIds.length >= max;

	const available = friends.filter((f) => !excludedSet.has(idOf(f)));
	const byId = new Map(friends.map((f) => [idOf(f), f]));
	const pickedFriends = selectedIds.map((id) => byId.get(id)).filter(Boolean);

	// Keep the newest pick in view when the row is wider than the screen.
	useEffect(() => {
		const row = pickedRowRef.current;
		if (row) row.scrollLeft = row.scrollWidth;
	}, [pickedFriends.length]);

	const trimmedQuery = query.trim();
	const needle = trimmedQuery.toLowerCase();
	const filtered = needle ? available.filter((f) => (f.name || "").toLowerCase().includes(needle)) : available;

	const toggle = (id) => {
		if (disabled) return;
		if (selectedSet.has(id)) {
			onChange?.(selectedIds.filter((x) => x !== id));
		} else if (!limitReached) {
			onChange?.([...selectedIds, id]);
			// Picked from a search: clear it, ready for the next name.
			setQuery("");
		}
	};

	const removeChip = (id, event) => {
		toggle(id);
		if (!event?.detail) searchInputRef.current?.focus();
	};

	return (
		<Box>
			<TextField
				inputRef={searchInputRef}
				placeholder="Search friends"
				value={query}
				onChange={(e) => setQuery(e.target.value)}
				fullWidth
				size="small"
				autoComplete="off"
				disabled={disabled}
				slotProps={{
					htmlInput: { "aria-label": "Search friends", style: { fontSize: 16 } },
					input: {
						startAdornment: (
							<InputAdornment position="start">
								<SearchIcon fontSize="small" color="action" />
							</InputAdornment>
						),
					},
				}}
				sx={{ mb: 1.5 }}
			/>

			{/* Always one row high, empty or full: if it grew, the list below would move under a second quick tap. */}
			<Box ref={pickedRowRef} sx={{ display: "flex", alignItems: "center", gap: 1, height: 48, mb: 0.5, overflowX: "auto", overflowY: "hidden", scrollbarWidth: "thin" }}>
				{pickedFriends.length === 0 && (
					<Typography variant="body2" color="text.secondary">
						People you pick show here.
					</Typography>
				)}
				{pickedFriends.map((f) => {
					const id = idOf(f);
					const name = f.name || "Unknown";
					return (
						<Chip
							key={id}
							sx={{ flexShrink: 0 }}
							label={name}
							avatar={
								<Avatar alt="" src={getOptimizedAvatar(f.profilePic || "", 64) || undefined}>
									{name[0]}
								</Avatar>
							}
							onDelete={disabled ? undefined : (e) => removeChip(id, e)}
							deleteIcon={
								<IconButton
									component="button"
									type="button"
									size="small"
									aria-label={`Remove ${name}`}
									sx={{
										p: 0.25,
										mr: 0.25,
										position: "relative",
										"&::after": {
											content: '""',
											position: "absolute",
											top: "50%",
											left: "50%",
											transform: "translate(-50%, -50%)",
											width: 44,
											height: 44,
										},
									}}
								>
									<CloseIcon fontSize="small" />
								</IconButton>
							}
						/>
					);
				})}
			</Box>

			{limitReached && (
				<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
					Groups can have up to 30 people.
				</Typography>
			)}

			{/* A steady height, so the dialog doesn't jump while the search narrows the list. */}
			<Box sx={{ minHeight: { sm: 232 } }}>
				{available.length === 0 ? (
					<Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
						{friends.length > 0 ? "All of your friends are already in this group." : "No friends available to pick."}
					</Typography>
				) : filtered.length === 0 ? (
					<Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
						{`No friends match \u201C${trimmedQuery}\u201D.`}
					</Typography>
				) : (
					<List dense disablePadding aria-label="Friends">
						{filtered.map((f) => {
							const id = idOf(f);
							const name = f.name || "Unknown";
							const labelId = `${idPrefix}-${id}`;
							const isPicked = selectedSet.has(id);
							const rowDisabled = disabled || (!isPicked && limitReached);
							return (
								<ListItem key={id} disablePadding>
									<ListItemButton
										component="button"
										type="button"
										role="checkbox"
										aria-checked={isPicked}
										aria-labelledby={labelId}
										onClick={() => toggle(id)}
										disabled={rowDisabled}
										sx={{ minHeight: 56, px: 1 }}
									>
										<ListItemAvatar sx={{ minWidth: 48 }}>
											<Avatar alt="" src={getOptimizedAvatar(f.profilePic || "", 64) || undefined} sx={{ width: 36, height: 36 }}>
												{name[0]}
											</Avatar>
										</ListItemAvatar>
										<ListItemText id={labelId} primary={name} />
										<Checkbox
											edge="end"
											checked={isPicked}
											disabled={rowDisabled}
											tabIndex={-1}
											aria-hidden="true"
											disableRipple
											sx={{ pointerEvents: "none" }}
										/>
									</ListItemButton>
								</ListItem>
							);
						})}
					</List>
				)}
			</Box>
		</Box>
	);
}
