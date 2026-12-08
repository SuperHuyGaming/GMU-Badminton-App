import { useState, useRef } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { getOptimizedAvatar, getOptimizedCover } from "../../utils/image";
import { QRCodeSVG } from "qrcode.react";
import {
	Box,
	Paper,
	Button,
	Avatar,
	Typography,
	Divider,
	Menu,
	MenuItem,
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	IconButton,
	Badge,
	Tabs,
	Tab,
	Chip
} from "@mui/material";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import FriendActionButton from "../FriendActionButton";

// Clean Icons
const ShareIcon = () => (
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
		<circle cx="18" cy="5" r="3"></circle>
		<circle cx="6" cy="12" r="3"></circle>
		<circle cx="18" cy="19" r="3"></circle>
		<line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
		<line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
	</svg>
);

// Clean Icons
const CameraIcon = () => (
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
		<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
		<circle cx="12" cy="13" r="4"></circle>
	</svg>
);
const CloseIcon = () => (
	<svg
		width="24"
		height="24"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		strokeLinecap="round"
		strokeLinejoin="round"
	>
		<line x1="18" y1="6" x2="6" y2="18"></line>
		<line x1="6" y1="6" x2="18" y2="18"></line>
	</svg>
);

export default function ProfileHeader({
	profileData,
	isOwnProfile,
	viewerIsAdmin = false,
	displayProfilePic,
	displayCoverPic,
	handleImageUpload,
	activeTab,
	setActiveTab,
	friendStatus,
	setFriendStatus,
	isOnline
}) {
	const navigate = useNavigate();
	const [avatarMenuAnchor, setAvatarMenuAnchor] = useState(null);
	const [viewerImage, setViewerImage] = useState(null);
	const [qrModalOpen, setQrModalOpen] = useState(false);

	// Two separate refs for our hidden file inputs
	const profileInputRef = useRef(null);
	const coverInputRef = useRef(null);

	const handleShare = async () => {
		const shareData = {
			title: `${profileData.name} on Mason Badminton Connect`,
			text: `Check out ${profileData.name}'s profile on Mason Badminton Connect!`,
			url: window.location.href,
		};
		try {
			if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
				await navigator.share(shareData);
			} else {
				setQrModalOpen(true);
			}
		} catch (err) {
			console.error("Error sharing:", err);
			setQrModalOpen(true);
		}
	};

	const handleAvatarClick = (e) => {
		if (isOwnProfile) {
			setAvatarMenuAnchor(e.currentTarget);
		} else if (displayProfilePic) {
			setViewerImage(displayProfilePic);
		}
	};

	// NEW: Dynamic Cover Click Logic
	const handleCoverClick = () => {
		if (isOwnProfile) {
			if (coverInputRef.current) coverInputRef.current.click();
		} else if (displayCoverPic) {
			setViewerImage(displayCoverPic);
		}
	};

	const handleCloseAvatarMenu = () => setAvatarMenuAnchor(null);

	const handleViewPicture = () => {
		setViewerImage(displayProfilePic);
		handleCloseAvatarMenu();
	};

	const handleChoosePicture = () => {
		if (profileInputRef.current) profileInputRef.current.click();
		handleCloseAvatarMenu();
	};

	return (
		<Paper
			variant="outlined"
			sx={{
				borderRadius: { xs: 0, md: 1.5 },
				borderLeft: { xs: 0, md: undefined },
				borderRight: { xs: 0, md: undefined },
				mx: { xs: -2, sm: -3, md: 0 },
				overflow: "hidden",
				mb: 3,
			}}
		>
			{/* --- COVER PHOTO --- */}
			<Box
				role={displayCoverPic || isOwnProfile ? "button" : undefined}
				tabIndex={displayCoverPic || isOwnProfile ? 0 : undefined}
				aria-label={isOwnProfile ? "View cover photo or change cover" : "View cover photo"}
				onClick={handleCoverClick}
				onKeyDown={(e) => {
					if ((e.key === "Enter" || e.key === " ") && (displayCoverPic || isOwnProfile)) {
						e.preventDefault();
						handleCoverClick(e);
					}
				}}
				sx={{
					height: { xs: 140, sm: 200, md: 240 },
					bgcolor: displayCoverPic ? "transparent" : "action.hover",
					backgroundImage: displayCoverPic
						? `url(${getOptimizedCover(displayCoverPic)})`
						: "none",
					backgroundSize: "cover",
					backgroundPosition: "center",
					position: "relative",
					cursor:
						displayCoverPic || isOwnProfile ? "pointer" : "default",

				}}
			>
				{/* EDIT COVER PHOTO BUTTON */}
				{isOwnProfile && (
					<Button
						variant="contained"
						startIcon={<CameraIcon />}
						onClick={(e) => {
							e.stopPropagation();
							if (coverInputRef.current) coverInputRef.current.click();
						}}
						sx={{
							position: 'absolute',
							top: { xs: 12, sm: 'auto' },
							bottom: { xs: 'auto', sm: 16 },
							right: { xs: 12, sm: 16 },
							bgcolor: 'background.paper',
							color: 'text.primary',
							minHeight: { xs: 44, sm: undefined },
							boxShadow: 2,
							'&:hover': { bgcolor: 'background.paper', boxShadow: 3 }
						}}
					>
						Edit cover photo
					</Button>
				)}

				{/* HIDDEN INPUT */}
				{isOwnProfile && (
					<input
						accept="image/*"
						type="file"
						ref={coverInputRef}
						style={{ display: "none" }}
						onChange={(e) => handleImageUpload(e, "coverPic")}
					/>
				)}
			</Box>

			{/* --- PROFILE BAR --- */}
			<Box
				sx={{
					px: { xs: 2, md: 3 },
					pb: 2,
					display: "flex",
					flexDirection: { xs: "column", sm: "row" },
					alignItems: { xs: "center", sm: "flex-end" },
					position: "relative",
				}}
			>
				<Box
					sx={{
						position: "relative",
						mr: { sm: 3 },
						mb: { xs: 2, sm: 0 },
						mt: { xs: -7, sm: -6 }, // Only the avatar overlaps the cover
						width: { xs: 112, sm: 136 },
						height: { xs: 112, sm: 136 },
						flexShrink: 0,
					}}
				>
					<Badge
						overlap="circular"
						anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
						variant="dot"
						sx={{
							width: "100%",
							height: "100%",
							"& .MuiBadge-badge": {
								bgcolor: isOnline ? "success.main" : "transparent",
								boxShadow: (t) => (isOnline ? `0 0 0 3px ${t.palette.background.paper}` : "none"),
								width: 18,
								height: 18,
								borderRadius: "50%",
								bottom: 10,
								right: 10,
							}
						}}
					>
						<Avatar
							src={getOptimizedAvatar(displayProfilePic, 200)}
							role={displayProfilePic || isOwnProfile ? "button" : undefined}
							tabIndex={displayProfilePic || isOwnProfile ? 0 : undefined}
							aria-label={isOwnProfile ? "View profile photo or change picture" : "View profile photo"}
							onClick={handleAvatarClick}
							alt="User Avatar"
							onKeyDown={(e) => {
								if ((e.key === "Enter" || e.key === " ") && (displayProfilePic || isOwnProfile)) {
									e.preventDefault();
									handleAvatarClick(e);
								}
							}}
							sx={{
								width: "100%",
								height: "100%",
								border: "4px solid",
								borderColor: "background.paper",
								fontSize: { xs: "2.5rem", sm: "3rem" },
								cursor:
									displayProfilePic || isOwnProfile
										? "pointer"
										: "default",
							}}
>
							{!displayProfilePic &&
								profileData.name?.charAt(0).toUpperCase()}
						</Avatar>
					</Badge>

					{isOwnProfile && (
						<>
							<input
								type="file"
								accept="image/*"
								style={{ display: "none" }}
								ref={profileInputRef}
								onChange={(e) =>
									handleImageUpload(e, "profilePic")
								}
							/>
							<Menu
								anchorEl={avatarMenuAnchor}
								open={Boolean(avatarMenuAnchor)}
								onClose={handleCloseAvatarMenu}
								slotProps={{
									paper: {
										sx: {
											borderRadius: 2,
											mt: 1,
											minWidth: 200,
										},
									},
								}}
							>
								<MenuItem
									onClick={handleViewPicture}
								>
									See profile picture
								</MenuItem>
								<MenuItem
									onClick={handleChoosePicture}
								>
									Choose profile picture
								</MenuItem>
							</Menu>
						</>
					)}
				</Box>

				<Box
					sx={{
						flexGrow: 1,
						textAlign: { xs: "center", sm: "left" },
						pb: { sm: 2 },
					}}
				>
					<Typography variant="h1" sx={{ fontSize: { xs: "1.5rem", sm: "1.75rem" } }}>
						{profileData.name}
					</Typography>
					<Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.75, flexWrap: "wrap", justifyContent: { xs: "center", sm: "flex-start" } }}>
						<Chip label={profileData.skillLevel || "D Level"} size="small" color="primary" variant="outlined" />
						{profileData.homeUniversity && (
							<Typography variant="body2" color="text.secondary">
								{profileData.homeUniversity}
							</Typography>
						)}
					</Box>
					<Typography variant="body2" color={profileData.bio ? "text.primary" : "text.secondary"} sx={{ mt: 1, maxWidth: 560 }}>
						{profileData.bio ? profileData.bio : "No bio added yet."}
					</Typography>
				</Box>

				<Box sx={{ pb: { sm: 2 }, pt: { xs: 2, sm: 0 }, display: 'flex', flexWrap: 'wrap', justifyContent: { xs: 'center', sm: 'flex-end' }, gap: 1, alignItems: 'center' }}>
					<IconButton
						aria-label="Share profile"
						onClick={handleShare}
						sx={{
							width: 44,
							height: 44,
							border: 1,
							borderColor: 'divider',
							color: 'text.secondary',
							'&:active': { transform: 'scale(0.94)' },
						}}
					>
						<ShareIcon />
					</IconButton>
					{isOwnProfile ? (
						<Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setActiveTab("about")} sx={{ minHeight: 44, px: 2 }}>
							Edit profile
						</Button>
					) : (
						<>
							<FriendActionButton
								targetUserId={profileData._id}
								targetUserName={profileData.name}
								initialStatus={friendStatus}
								onStatusChange={(newStatus) => {
									if (setFriendStatus) setFriendStatus(newStatus);
								}}
								sx={{ minHeight: 44, px: 2 }}
							/>
							{friendStatus === "friends" && (
								<Button
									variant="outlined"
									onClick={() => navigate('/messages', { state: { targetUserId: profileData._id } })}
									sx={{ minHeight: 44, px: 2 }}
								>
									Message
								</Button>
							)}
							{viewerIsAdmin && (
								<Button variant="outlined" color="inherit" component={RouterLink} to={`/admin/users/${profileData._id}?tab=chats`} sx={{ minHeight: 44, px: 2 }}>
									Chat logs
								</Button>
							)}
						</>
					)}
				</Box>
			</Box>

			<Divider />

			<Tabs value={activeTab} onChange={(_, tab) => setActiveTab(tab)} aria-label="Profile navigation tabs" sx={{ px: { xs: 1, md: 2 } }}>
				{["posts", "about", "friends"].map((tab) => (
					<Tab key={tab} value={tab} label={tab} sx={{ textTransform: "capitalize" }} />
				))}
			</Tabs>

			{/* --- FULL SCREEN IMAGE VIEWER --- */}
			<Dialog
				open={!!viewerImage}
				onClose={() => setViewerImage(null)}
				disableRestoreFocus
				aria-label="Profile image preview"
				maxWidth="lg"
				PaperProps={{
					sx: {
						bgcolor: "transparent",
						boxShadow: "none",
						overflow: "visible",
					},
				}}
			>
				<Box sx={{ position: "relative" }}>
					<IconButton
						aria-label="Close image viewer"
						onClick={() => setViewerImage(null)}
						sx={{
							position: "absolute",
							top: { xs: 8, sm: -40 },
							right: { xs: 8, sm: -40 },
							color: "white",
							bgcolor: { xs: "rgba(0,0,0,0.6)", sm: "transparent" },
							minWidth: 44,
							minHeight: 44,
						}}
					>
						<CloseIcon />
					</IconButton>
					<img
						src={viewerImage}
						alt="Full View"
						style={{
							maxWidth: "100%",
							maxHeight: "85vh",
							borderRadius: "8px",
							objectFit: "contain",
						}}
					/>
				</Box>
			</Dialog>

			{/* --- QR CODE MODAL --- */}
			<Dialog open={qrModalOpen} onClose={() => setQrModalOpen(false)} disableRestoreFocus aria-labelledby="qr-modal-title">
				<DialogTitle id="qr-modal-title" align="center" fontWeight="bold">Scan to Connect</DialogTitle>
				<DialogContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', p: 4 }}>
					<QRCodeSVG value={window.location.href} size={200} level="H" />
					<Typography mt={3} variant="body2" color="text.primary">
						Have your friend scan this QR code to view your profile and send a friend request!
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setQrModalOpen(false)} sx={{ fontWeight: 'bold' }}>Close</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
