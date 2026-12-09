import { Paper, Typography, Box, IconButton } from "@mui/material";
import SportsTennisOutlinedIcon from "@mui/icons-material/SportsTennisOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";

const formatJoinDate = (createdAt) => {
	if (!createdAt) return null;
	const date = new Date(createdAt);
	if (Number.isNaN(date.getTime())) return null;
	return date.toLocaleDateString("en-US", {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
};

const PenIcon = () => (
	<svg
		width="18"
		height="18"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		strokeLinecap="round"
		strokeLinejoin="round"
	>
		<path d="M12 20h9"></path>
		<path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
	</svg>
);

const focusRing = {
	"&:focus-visible": {
		outline: "2px solid",
		outlineColor: "primary.main",
		outlineOffset: 2,
	},
};

export default function ProfileIntro({
	profileData,
	isOwnProfile,
	onEditClick,
	onFriendsClick,
}) {
	const joinedLabel = formatJoinDate(profileData?.createdAt);
	return (
		<Paper
			elevation={2}
			sx={{
				p: { xs: 2, md: 3 },
				borderRadius: { xs: 0, md: 3 },
				mx: { xs: -2, sm: -3, md: 0 },
				position: { xs: "static", md: "sticky" },
				top: 20,
			}}
		>
			<Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mb: 3 }}>
				<Box
					component="button"
					type="button"
					onClick={onFriendsClick}
					sx={{
						p: 1.5,
						minHeight: 44,
						bgcolor: 'action.hover',
						border: 0,
						borderRadius: 1,
						textAlign: 'center',
						cursor: 'pointer',
						fontFamily: 'inherit',
						transition: 'background-color 0.2s ease, transform 0.1s ease',
						'&:hover': { bgcolor: 'action.selected' },
						'&:active': { transform: 'scale(0.98)' },
						...focusRing,
					}}
				>
					{(profileData.friends?.length || 0) > 0 ? (
						<Typography variant="h5" color="text.primary">{profileData.friends.length}</Typography>
					) : (
						<Typography variant="body2" color="text.secondary" sx={{ my: 0.5, fontWeight: 500 }}>{Array.isArray(profileData.friends) ? "None yet" : "Hidden"}</Typography>
					)}
					<Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 'bold', display: 'block' }}>Friends</Typography>
				</Box>
				<Box sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 1, textAlign: 'center' }}>
					<Typography variant="h5" color="text.primary">{profileData.skillLevel || 'New'}</Typography>
					<Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 'bold', display: 'block' }}>Level</Typography>
				</Box>
			</Box>

			<Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
				{/* Plays Row - Pencil hides until hover! */}
				<Box
					sx={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						p: 1,
						borderRadius: 2,
						ml: -1,
						mr: -1,
						transition: "background-color 0.2s",
						"&:hover": {
							backgroundColor: isOwnProfile
								? "action.hover"
								: "transparent",
						},
						"&:hover .edit-btn": { opacity: 1 }, // Reveals the pencil on hover
					}}
				>
					<Box
						sx={{ display: "flex", alignItems: "center", gap: 1.5 }}
					>
						<SportsTennisOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} aria-hidden="true" />
						<Typography>
							<strong>Plays:</strong>{" "}
							{profileData.preferredPlay || "Any"}
						</Typography>
					</Box>
					{isOwnProfile && (
						<IconButton
							aria-label="Edit profile info"
							className="edit-btn"
							onClick={onEditClick}
							sx={{
								width: 44,
								height: 44,
								opacity: { xs: 1, sm: 0 }, // Always visible on mobile, hidden on desktop until hover
								backgroundColor: "action.hover",
								transition: "opacity 0.2s, transform 0.1s ease",
								"&:hover": { backgroundColor: "action.selected" },
								"&:active": { transform: "scale(0.94)" },
								"&:focus-visible": { opacity: 1, ...focusRing["&:focus-visible"] },
							}}
						>
							<PenIcon />
						</IconButton>
					)}
				</Box>

				{/* Weapon Row - Pencil hides until hover! */}
				<Box
					sx={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						p: 1,
						borderRadius: 2,
						ml: -1,
						mr: -1,
						transition: "background-color 0.2s",
						"&:hover": {
							backgroundColor: isOwnProfile
								? "action.hover"
								: "transparent",
						},
						"&:hover .edit-btn": { opacity: 1 },
					}}
				>
					<Box
						sx={{ display: "flex", alignItems: "center", gap: 1.5 }}
					>
						<SportsTennisOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} aria-hidden="true" />
						<Typography>
							<strong>Weapon:</strong>{" "}
							{profileData.racket || "Not specified"}
						</Typography>
					</Box>
					{isOwnProfile && (
						<IconButton
							aria-label="Edit weapon info"
							className="edit-btn"
							onClick={onEditClick}
							sx={{
								width: 44,
								height: 44,
								opacity: { xs: 1, sm: 0 },
								backgroundColor: "action.hover",
								transition: "opacity 0.2s, transform 0.1s ease",
								"&:hover": { backgroundColor: "action.selected" },
								"&:active": { transform: "scale(0.94)" },
								"&:focus-visible": { opacity: 1, ...focusRing["&:focus-visible"] },
							}}
						>
							<PenIcon />
						</IconButton>
					)}
				</Box>

				{/* Joined Row */}
				{joinedLabel && (
					<Box
						sx={{
							display: "flex",
							alignItems: "center",
							gap: 1.5,
							p: 1,
							ml: -1,
						}}
					>
						<CalendarMonthOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} aria-hidden="true" />
						<Typography>Joined {joinedLabel}</Typography>
					</Box>
				)}
			</Box>
		</Paper>
	);
}
