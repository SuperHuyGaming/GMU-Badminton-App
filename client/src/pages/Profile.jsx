/* eslint-disable react-hooks/set-state-in-effect */
// client/src/pages/Profile.jsx
import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ProfileSkeleton } from "../components/Skeletons";
import {
	Typography,
	Box,
	Paper,
	Skeleton,
} from "@mui/material";

import ProfileHeader from "../components/profile/ProfileHeader";
import ProfileIntro from "../components/profile/ProfileIntro";
import ProfileEditForm from "../components/profile/ProfileEditForm";
import ImageCropModal from "../components/profile/ImageCropModal";
import FriendsTab from "../components/profile/FriendsTab";
import PostCard from "../components/PostCard";
import BadgeShowcase from "../components/profile/BadgeShowcase";
import toast from "react-hot-toast";
import apiFetch from "../utils/api";
import socket from "../utils/socket";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from "../context/AuthContext";
import BackButton from "../components/layout/BackButton";
import { syncBookmarkProfileCache, syncFriendProfileCache } from "../utils/profileCache";

const splitFullName = (fullName = "") => {
	const trimmed = fullName.trim();
	if (!trimmed) return { firstName: "", lastName: "" };
	const parts = trimmed.split(/\s+/);
	return {
		firstName: parts[0] || "",
		lastName: parts.slice(1).join(" "),
	};
};

const formDataFromProfile = (profile) => {
	const split = splitFullName(profile?.name || "");
	return {
		name: profile?.name || "",
		firstName: profile?.firstName || split.firstName,
		lastName: profile?.lastName || split.lastName,
		skillLevel: profile?.skillLevel || "D Level",
		bio: profile?.bio || "",
		preferredPlay: profile?.preferredPlay || "Any",
		racket: profile?.racket || "",
		homeUniversity: profile?.homeUniversity || "",
		hideFromSearch: profile?.hideFromSearch || false,
	};
};

// Only what was changed in the form, so saving never puts back an old name or photo from before another
// tab changed it. The server keeps every field that isn't sent.
const changedFields = (formData, filledWith) => {
	const changed = Object.fromEntries(
		Object.entries(formData).filter(([field, value]) => field !== "name" && value !== filledWith?.[field]),
	);
	if ("firstName" in changed || "lastName" in changed) {
		const { firstName, lastName } = formData;
		Object.assign(changed, { firstName, lastName, name: `${firstName} ${lastName}` });
	}
	return changed;
};

const mergeProfileUpdate = (prev, updatedUser) => {
	if (!prev || String(prev._id) !== String(updatedUser._id)) return prev;
	const merged = { ...prev, ...updatedUser };
	const nameChanged = typeof updatedUser.name === "string" && updatedUser.name !== prev.name;
	const hasFirst = typeof updatedUser.firstName === "string" && updatedUser.firstName.trim() !== "";
	const hasLast = typeof updatedUser.lastName === "string" && updatedUser.lastName.trim() !== "";
	if (nameChanged && !hasFirst && !hasLast) {
		const { firstName, lastName } = splitFullName(updatedUser.name);
		merged.firstName = firstName;
		merged.lastName = lastName;
	}
	return merged;
};

export default function Profile() {
	const { user, setUser, setToastMessage } = useAuth();
	const queryClient = useQueryClient();
	const { id } = useParams();
	const [profileData, setProfileData] = useState(null);
	const [error, setError] = useState(null);
	const [isSaving, setIsSaving] = useState(false);
	const [notFound, setNotFound] = useState(false);

	const currentUserId = (user?.id || user?._id)?.toString();
	const targetUserId = id || currentUserId;
	const isOwnProfile = Boolean(user && (!id || id === currentUserId));

	// "?tab=friends" opens the Friends tab (the side menu's shortcut links here).
	const [searchParams, setSearchParams] = useSearchParams();
	const urlTab = searchParams.get("tab") === "friends" ? "friends" : "posts";
	const [tabSelection, setTabSelection] = useState({ userId: targetUserId, tab: urlTab, urlTab });
	const activeTab = tabSelection.userId === targetUserId && tabSelection.urlTab === urlTab ? tabSelection.tab : urlTab;
	const setActiveTab = (tab) => {
		// Picking a tab drops "?tab=friends", so the Friends shortcut works (and highlights) again.
		const clearing = searchParams.has("tab");
		setTabSelection({ userId: targetUserId, tab, urlTab: clearing ? "posts" : urlTab });
		if (clearing) {
			setSearchParams((params) => {
				params.delete("tab");
				return params;
			}, { replace: true });
		}
	};
	const [friendStatus, setFriendStatus] = useState("none");

	const [userPosts, setUserPosts] = useState([]);
	const [bookmarkedPosts, setBookmarkedPosts] = useState(new Set());

	const [cropModalOpen, setCropModalOpen] = useState(false);
	const [cropImageSrc, setCropImageSrc] = useState(null);
	// Free the photo's file link once it is replaced or the page closes.
	useEffect(() => () => {
		if (cropImageSrc?.startsWith("blob:")) URL.revokeObjectURL(cropImageSrc);
	}, [cropImageSrc]);
	const [cropType, setCropType] = useState("profilePic"); // "profilePic" or "coverPic"

	const [formData, setFormData] = useState({
		name: "",
		firstName: "",
		lastName: "",
		skillLevel: "",
		bio: "",
		preferredPlay: "",
		racket: "",
		homeUniversity: "",
		hideFromSearch: false,
	});
	const initializedFormForRef = useRef(null);
	const formFilledFromRef = useRef(null); // the form as it was first filled
	const prevActiveTabRef = useRef(activeTab);

	const { data: profileQueryData, isError: isProfileError } = useQuery({
		queryKey: ['profile', targetUserId],
		queryFn: async () => {
			if (!targetUserId) throw new Error("Profile not found");
			const profileEndpoint = isOwnProfile ? `/api/profile` : `/api/profile/${targetUserId}`;
			const profileRes = await apiFetch(profileEndpoint);
			
			if (!profileRes.ok) throw new Error("Profile not found");
			return profileRes.json();
		},
		retry: false,
		enabled: Boolean(targetUserId)
	});

	const { data: ownProfileQueryData } = useQuery({
		queryKey: ['profile', 'self', currentUserId],
		queryFn: async () => {
			const res = await apiFetch(`/api/profile`);
			if (!res || !res.ok) return null;
			return res.json();
		},
		retry: false,
		enabled: Boolean(currentUserId && !isOwnProfile)
	});

	const { data: postsQueryData, isLoading: isLoadingPosts } = useQuery({
		queryKey: ['posts', 'user', targetUserId],
		queryFn: async () => {
			if (!targetUserId) return [];
			const postsRes = await apiFetch(`/api/forum/user/${targetUserId}`);
			if (!postsRes.ok) return [];
			return postsRes.json();
		},
		enabled: Boolean(targetUserId)
	});

	useEffect(() => {
		if (!isOwnProfile) {
			initializedFormForRef.current = null;
		}
	}, [isOwnProfile, targetUserId]);

	useEffect(() => {
		if (profileQueryData) {
			setProfileData(profileQueryData);
			setNotFound(false);
			if (isOwnProfile && initializedFormForRef.current !== targetUserId) {
				initializedFormForRef.current = targetUserId;
				formFilledFromRef.current = formDataFromProfile(profileQueryData);
				setFormData(formFilledFromRef.current);
			}
		}
		if (isProfileError) {
			setNotFound(true);
		}
	}, [profileQueryData, isOwnProfile, isProfileError, targetUserId]);

	useEffect(() => {
		const wasEditing = prevActiveTabRef.current === "about";
		prevActiveTabRef.current = activeTab;
		if (
			isOwnProfile &&
			activeTab === "about" &&
			!wasEditing &&
			profileData &&
			(!profileData._id || String(profileData._id) === String(targetUserId))
		) {
			initializedFormForRef.current = targetUserId;
			formFilledFromRef.current = formDataFromProfile(profileData);
			setFormData(formFilledFromRef.current);
		}
	}, [activeTab, isOwnProfile, profileData, targetUserId]);

	useEffect(() => {
		const viewerProfile = isOwnProfile ? profileQueryData : ownProfileQueryData;
		if (!viewerProfile) return;
		const ids = [
			...(Array.isArray(viewerProfile.bookmarkedPosts) ? viewerProfile.bookmarkedPosts : []),
			...(Array.isArray(viewerProfile.savedPosts) ? viewerProfile.savedPosts : []),
		]
			.map((entry) => (entry && typeof entry === "object" && entry._id ? String(entry._id) : (entry ? String(entry) : "")))
			.filter(Boolean);
		setBookmarkedPosts(new Set(ids));
	}, [isOwnProfile, profileQueryData, ownProfileQueryData]);

	useEffect(() => {
		setUserPosts([]);
	}, [targetUserId]);

	useEffect(() => {
		if (Array.isArray(postsQueryData)) {
			setUserPosts(postsQueryData);
		}
	}, [postsQueryData]);

	const [isOnline, setIsOnline] = useState(false);

	useEffect(() => {
		if (!targetUserId) return;
		const handleProfileUpdated = (updatedUser) => {
			// Only the public card comes live. What else this page loaded (friends, my own settings) stays.
			if (!updatedUser || String(updatedUser._id) !== String(targetUserId)) return;
			setProfileData((prev) => mergeProfileUpdate(prev, updatedUser));
			queryClient.setQueryData(['profile', targetUserId], (prev) => mergeProfileUpdate(prev, updatedUser));
			if (currentUserId && String(updatedUser._id) === String(currentUserId)) {
				queryClient.setQueryData(['profile', 'self', currentUserId], (prev) => mergeProfileUpdate(prev, updatedUser));
			}
		};
		const handlePostUpdated = (updatedPost) => {
			if (!updatedPost || !updatedPost._id) return;
			const updateList = (prev) =>
				prev.map((p) => (String(p._id) === String(updatedPost._id) ? { ...p, ...updatedPost } : p));
			setUserPosts(updateList);
			queryClient.setQueryData(['posts', 'user', targetUserId], (prev) => (Array.isArray(prev) ? updateList(prev) : prev));
		};
		const handlePostCreated = (newPost) => {
			if (newPost && newPost._id && String(newPost.authorId) === String(targetUserId)) {
				const addPost = (prev) => (prev.some((p) => String(p._id) === String(newPost._id)) ? prev : [newPost, ...prev]);
				setUserPosts(addPost);
				queryClient.setQueryData(['posts', 'user', targetUserId], (prev) => (Array.isArray(prev) ? addPost(prev) : prev));
			}
		};
		const handlePostDeleted = (rawId) => {
			const postId = rawId && typeof rawId === "object" ? (rawId.postId || rawId._id) : rawId;
			if (!postId) return;
			const idStr = String(postId);
			const removePost = (prev) =>
				prev
					.filter((p) => String(p._id) !== idStr && String(p.referenceId || "") !== idStr)
					.map((p) => {
						const origId = p.originalPost?._id || p.originalPostId;
						if (origId && String(origId) === idStr) {
							return { ...p, originalPost: null, originalPostUnavailable: true };
						}
						return p;
					});
			setUserPosts(removePost);
			queryClient.setQueryData(['posts', 'user', targetUserId], (prev) => (Array.isArray(prev) ? removePost(prev) : prev));
		};

		socket.on("profileUpdated", handleProfileUpdated);
		socket.on("postUpdated", handlePostUpdated);
		socket.on("postCreated", handlePostCreated);
		socket.on("postDeleted", handlePostDeleted);

		const handleOnlineUsers = (users) => {
			setIsOnline(users.includes(targetUserId));
		};
		socket.on("onlineUsersUpdate", handleOnlineUsers);

		const handleFriendRequestReceived = ({ requesterId } = {}) => {
			if (!requesterId) return;
			if (String(requesterId) === String(targetUserId)) {
				setFriendStatus("request_received");
			}
			syncFriendProfileCache(queryClient, { targetUserId: requesterId, currentUserId, status: "request_received" });
		};

		const handleFriendRequestAccepted = ({ userId } = {}) => {
			if (!userId) return;
			if (String(userId) === String(targetUserId)) {
				setFriendStatus("friends");
			}
			syncFriendProfileCache(queryClient, { targetUserId: userId, currentUserId, status: "friends" });
		};

		const handleFriendRequestDeclined = ({ userId } = {}) => {
			if (!userId) return;
			if (String(userId) === String(targetUserId)) {
				setFriendStatus("none");
			}
			syncFriendProfileCache(queryClient, { targetUserId: userId, currentUserId, status: "none" });
		};

		const handleFriendRemoved = ({ friendId } = {}) => {
			if (!friendId) return;
			if (String(friendId) === String(targetUserId)) {
				setFriendStatus("none");
			}
			syncFriendProfileCache(queryClient, { targetUserId: friendId, currentUserId, status: "none" });
		};

		// A pending request between us was cancelled (from either side, or from another tab).
		const handleFriendRequestCancelled = ({ requesterId, recipientId } = {}) => {
			if (
				(requesterId && String(requesterId) === String(targetUserId)) ||
				(recipientId && String(recipientId) === String(targetUserId))
			) {
				setFriendStatus("none");
			}
			[requesterId, recipientId]
				.filter((uid) => uid && String(uid) !== String(currentUserId))
				.forEach((uid) => {
					syncFriendProfileCache(queryClient, { targetUserId: uid, currentUserId, status: "none" });
				});
		};

		socket.on("friendRequestReceived", handleFriendRequestReceived);
		socket.on("friendRequestCancelled", handleFriendRequestCancelled);
		socket.on("friendRequestAccepted", handleFriendRequestAccepted);
		socket.on("friendRequestDeclined", handleFriendRequestDeclined);
		socket.on("friendRemoved", handleFriendRemoved);

		return () => {
			socket.off("profileUpdated", handleProfileUpdated);
			socket.off("postUpdated", handlePostUpdated);
			socket.off("postCreated", handlePostCreated);
			socket.off("postDeleted", handlePostDeleted);
			socket.off("onlineUsersUpdate", handleOnlineUsers);
			socket.off("friendRequestReceived", handleFriendRequestReceived);
			socket.off("friendRequestCancelled", handleFriendRequestCancelled);
			socket.off("friendRequestAccepted", handleFriendRequestAccepted);
			socket.off("friendRequestDeclined", handleFriendRequestDeclined);
			socket.off("friendRemoved", handleFriendRemoved);
		};
	}, [targetUserId, currentUserId, queryClient]);

	const appliedServerStatusRef = useRef(null);
	useEffect(() => {
		if (profileData && user && !isOwnProfile) {
			if (profileData.friendshipStatus) {
				// Apply the server status only when it changes, so a background refetch of the
				// viewer's own profile can't undo a friend action taken since this profile loaded.
				const serverStatus = profileData.friendshipStatus === "request_sent" ? "pending" : profileData.friendshipStatus;
				const key = `${profileData._id}:${serverStatus}`;
				if (appliedServerStatusRef.current !== key) {
					appliedServerStatusRef.current = key;
					setFriendStatus(serverStatus);
				}
				return;
			}
			const currentUid = (user.id || user._id)?.toString();
			const targetUid = (profileData._id || targetUserId)?.toString();
			const hasFriend =
				profileData.friends?.some(f => (f?._id || f)?.toString() === currentUid) ||
				ownProfileQueryData?.friends?.some(f => (f?._id || f)?.toString() === targetUid);
			const hasSentRequest =
				profileData.friendRequests?.some(f => (f?._id || f)?.toString() === currentUid) ||
				ownProfileQueryData?.sentFriendRequests?.some(f => (f?._id || f)?.toString() === targetUid);
			const hasReceivedRequest =
				profileData.sentFriendRequests?.some(f => (f?._id || f)?.toString() === currentUid) ||
				ownProfileQueryData?.friendRequests?.some(f => (f?._id || f)?.toString() === targetUid);

			if (hasFriend) {
				setFriendStatus("friends");
			} else if (hasSentRequest) {
				setFriendStatus("pending");
			} else if (hasReceivedRequest) {
				setFriendStatus("request_received");
			} else {
				setFriendStatus("none");
			}
		}
	}, [profileData, ownProfileQueryData, user, isOwnProfile, targetUserId]);

	const handleFriendAction = async () => {
		try {
			if (friendStatus === "none") {
				await apiFetch(`/api/friends/request`, {
					method: "POST",
					body: JSON.stringify({ requesterId: user.id, recipientId: id })
				});
				setFriendStatus("request_sent");
				syncFriendProfileCache(queryClient, { targetUserId: id, currentUserId, status: "pending" });
				setToastMessage("Friend request sent!");
			} else if (friendStatus === "request_received") {
				await apiFetch(`/api/friends/accept`, {
					method: "POST",
					body: JSON.stringify({ userId: user.id, requesterId: id })
				});
				setFriendStatus("friends");
				syncFriendProfileCache(queryClient, { targetUserId: id, currentUserId, status: "friends" });
				setToastMessage("Friend request accepted!");
			} else if (friendStatus === "request_sent" || friendStatus === "friends") {
				const endpoint = friendStatus === "friends" ? "/api/friends/remove" : "/api/friends/reject";
				const payload = friendStatus === "friends" ? { userId: user.id, friendId: id } : { userId: user.id, targetId: id };
				await apiFetch(endpoint, {
					method: "POST",
					body: JSON.stringify(payload)
				});
				setFriendStatus("none");
				syncFriendProfileCache(queryClient, { targetUserId: id, currentUserId, status: "none" });
				setToastMessage(friendStatus === "friends" ? "Friend removed" : "Request cancelled");
			}
		} catch (error) {
			console.error(error);
			setToastMessage("Failed to process action");
		}
	};

	const handleChange = (e) =>
		setFormData({ ...formData, [e.target.name]: e.target.value });

	const handleImageUpload = (e, type) => {
		const file = e.target.files[0];
		if (!file) return;
		if (!file.type.startsWith("image/"))
			return alert("Please select a valid image file.");

		// A file link, not a base64 copy of the whole photo: much lighter for the crop editor.
		setCropImageSrc(URL.createObjectURL(file));
		setCropType(type);
		setCropModalOpen(true);

		// Reset the input so the same file can be selected again
		if (e.target) e.target.value = "";
	};

	const handleCroppedUpload = async (croppedBlob) => {
		setCropModalOpen(false);
		setIsSaving(true);

		const uploadData = new FormData();
		// Assign a filename to the blob
		uploadData.append("image", croppedBlob, "cropped.jpg");
		uploadData.append("type", cropType);
		uploadData.append("userId", user.id);

		try {
			const res = await apiFetch("/api/upload/image", {
				method: "POST",
				body: uploadData,
			});

			const data = await res.json();

			if (res.ok && data.user) {
				const updatedUser = data.user;
				const mergeUploaded = (prev) => (prev ? { ...prev, ...updatedUser } : updatedUser);
				setProfileData(mergeUploaded);
				queryClient.setQueryData(['profile', targetUserId], mergeUploaded);
				if (currentUserId) {
					queryClient.setQueryData(['profile', 'self', currentUserId], mergeUploaded);
				}
				queryClient.invalidateQueries({ queryKey: ['profile'] });

				// ALWAYS update AuthContext so Navbar stays in sync, regardless of crop type
				const newLocalUser = {
					...user,
					name: updatedUser.name || user.name,
					skillLevel: updatedUser.skillLevel || user.skillLevel,
					profilePic: updatedUser.profilePic,
				};
				localStorage.setItem("user", JSON.stringify(newLocalUser));
				setUser(newLocalUser);
				
				setToastMessage("Picture updated successfully!");
			} else {
				toast.error(data.message || "Could not save the picture. Please try again.");
			}
		} catch (err) {
			toast.error(err?.data?.message || "Could not save the picture. Please try again.");
		} finally {
			setIsSaving(false);
		}
	};

	const handleSubmit = async (e) => {
		e.preventDefault();
		if (!formData.firstName?.trim() || !formData.lastName?.trim()) return;
		if (!isOwnProfile) return;

		setError(null);
		setIsSaving(true);
		const payload = changedFields(formData, formFilledFromRef.current);
		try {
			const res = await apiFetch("/api/profile", {
				method: "PUT",
				body: JSON.stringify(payload),
			});
			const updatedUser = await res.json();

			if (res.ok) {
				setProfileData(updatedUser);
				queryClient.setQueryData(['profile', targetUserId], updatedUser);
				if (currentUserId) {
					queryClient.setQueryData(['profile', 'self', currentUserId], updatedUser);
				}
				queryClient.invalidateQueries({ queryKey: ['profile'] });
				const newLocalUser = {
					...user,
					name: updatedUser.name,
					skillLevel: updatedUser.skillLevel,
					profilePic: updatedUser.profilePic,
				};
				localStorage.setItem("user", JSON.stringify(newLocalUser));
				setUser(newLocalUser);
				setToastMessage("Profile updated successfully!");
				setActiveTab("posts");
			} else {
				setError(updatedUser?.message || "Could not update profile.");
			}
		} catch (err) {
			setError(err?.message || "Could not update profile.");
		}
		setIsSaving(false);
	};

	if (notFound)
		return (
			<Typography textAlign="center" mt={5} variant="h5">
				Player not found.
			</Typography>
		);
	if (!profileData)
		return (
			<ProfileSkeleton />
		);

	const displayProfilePic = profileData.profilePic;

	return (
		<Box
			sx={{
				maxWidth: "1100px",
				mx: "auto",
				pb: { xs: 5, md: 10 },
				mt: { xs: 0, md: -2 },
			}}
		>
			{!isOwnProfile && <BackButton />}
			<ProfileHeader
				profileData={profileData}
				isOwnProfile={isOwnProfile}
				viewerIsAdmin={user?.role === "admin"}
				displayProfilePic={displayProfilePic}
				displayCoverPic={profileData.coverPic}
				handleImageUpload={handleImageUpload}
				activeTab={activeTab}
				setActiveTab={setActiveTab}
				friendStatus={friendStatus}
				setFriendStatus={setFriendStatus}
				handleFriendAction={handleFriendAction}
				isOnline={isOnline}
			/>

			{activeTab === "posts" ? (
				<Box
					sx={{
						display: "flex",
						flexDirection: { xs: "column", md: "row" },
						gap: { xs: 2, md: 3 },
						alignItems: "flex-start",
					}}
				>
					<Box
						sx={{
							width: { xs: "100%", md: "350px" },
							flexShrink: 0,
						}}
					>
						<Box sx={{ position: { xs: "static", md: "sticky" }, top: 20 }}>
							<ProfileIntro
								profileData={profileData}
								isOwnProfile={isOwnProfile}
								onEditClick={() => { setActiveTab("about"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
								onFriendsClick={() => { setActiveTab("friends"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
							/>
						</Box>
					</Box>

					<Box
						sx={{
							flexGrow: 1,
							minWidth: 0,
							width: "100%",
							display: "flex",
							flexDirection: "column",
							gap: 2,
						}}
					>
						{/* BADGES SHOWCASE */}
						{profileData.badges && profileData.badges.length > 0 && (
							<BadgeShowcase badges={profileData.badges} />
						)}

						{isLoadingPosts ? (
							[1, 2].map((n) => (
								<Paper
									key={n}
									elevation={1}
									sx={{
										p: 3,
										borderRadius: 3,
										width: "100%",
									}}
								>
									<Box
										sx={{ display: "flex", gap: 2, mb: 2 }}
									>
										<Skeleton
											variant="circular"
											width={40}
											height={40}
										/>
										<Box sx={{ width: "100%" }}>
											<Skeleton
												variant="text"
												width="40%"
												height={30}
											/>
											<Skeleton
												variant="text"
												width="20%"
											/>
										</Box>
									</Box>
									<Skeleton
										variant="rectangular"
										width="100%"
										height={80}
										sx={{ borderRadius: 2 }}
									/>
								</Paper>
							))
						) : userPosts.length > 0 ? (
							userPosts.map((post) => (
								<Box key={post._id} sx={{ width: "100%" }}>
									<PostCard
										post={post}
										currentUser={user}
										isBookmarked={bookmarkedPosts.has(String(post._id))}
										onBookmarkToggle={(saved) => {
											const pid = String(post._id);
											setBookmarkedPosts((prev) => {
												const next = new Set(prev);
												if (saved) next.add(pid);
												else next.delete(pid);
												return next;
											});
											syncBookmarkProfileCache(queryClient, { currentUserId, postId: pid, saved });
										}}
										onDelete={(deletedId) => {
											setUserPosts((prev) => prev.filter((p) => String(p._id) !== String(deletedId)));
											queryClient.setQueryData(['posts', 'user', targetUserId], (prev) =>
												Array.isArray(prev) ? prev.filter((p) => String(p._id) !== String(deletedId)) : prev,
											);
										}}
									/>
								</Box>
							))
						) : (
							<Paper
								elevation={1}
								sx={{
									p: { xs: 3, md: 4 },
									borderRadius: { xs: 0, md: 3 },
									mx: { xs: -2, sm: -3, md: 0 },
									width: { xs: "calc(100% + 32px)", sm: "calc(100% + 48px)", md: "100%" },
									textAlign: "center",
									backgroundColor: "background.paper",
								}}
							>
								<Typography
									variant="h6"
									color="text.primary"
									fontWeight="bold"
								>
									No Recent Posts
								</Typography>
								<Typography color="text.primary">
									When {profileData.name} posts in the forum,
									they'll show up here.
								</Typography>
							</Paper>
						)}
					</Box>
				</Box>
			) : activeTab === "friends" ? (
				<Box sx={{ display: "flex", justifyContent: "center" }}>
					<FriendsTab profileId={targetUserId} isOwnProfile={isOwnProfile} />
				</Box>
			) : (
				<Box sx={{ display: "flex", justifyContent: "center" }}>
					<Box sx={{ width: "100%", maxWidth: "800px" }}>
						{isOwnProfile ? (
							<ProfileEditForm
								formData={formData}
								handleChange={handleChange}
								handleSubmit={handleSubmit}
								isSaving={isSaving}
								error={error}
							/>
						) : (
							<Paper
								elevation={2}
								sx={{
									p: 4,
									borderRadius: 3,
									textAlign: "center",
									backgroundColor: "background.paper",
									width: "100%",
								}}
							>
								<Typography
									variant="h6"
									color="text.primary"
									fontWeight="bold"
								>
									About {profileData.name}
								</Typography>
								<Typography color="text.primary" mt={2}>
									Plays: {profileData.preferredPlay || "Any"}{" "}
									| Weapon: {profileData.racket || "N/A"}
								</Typography>
							</Paper>
						)}
					</Box>
				</Box>
			)}
			<ImageCropModal
				open={cropModalOpen}
				imageSrc={cropImageSrc}
				onClose={() => {
					setCropModalOpen(false);
					setCropImageSrc(null);
				}}
				onCropComplete={handleCroppedUpload}
				variant={cropType === "profilePic" ? "avatar" : "cover"}
				title={cropType === "profilePic" ? "Adjust Profile Picture" : "Adjust Cover Photo"}
			/>
		</Box>
	);
}
