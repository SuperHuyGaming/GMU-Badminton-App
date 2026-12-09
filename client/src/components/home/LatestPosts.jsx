// client/src/components/home/LatestPosts.jsx
// The newest few Community posts, so Home always has something fresh on it.
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Avatar, Button, List, ListItemAvatar, ListItemButton, ListItemText, Skeleton, Stack, Typography } from "@mui/material";
import HomeCard from "./HomeCard";
import apiFetch from "../../utils/api";

const SHOW = 3;

const ago = (iso) => {
	const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
	if (!Number.isFinite(minutes)) return "";
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} h ago`;
	return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

// Feed rows point at the post through referenceId (sometimes populated); posts added live carry _id.
const postId = (item) => {
	const ref = item.referenceId && typeof item.referenceId === "object" ? item.referenceId._id : item.referenceId;
	return String(ref || item._id || "");
};

const headline = (p) => (p.title || "").trim() || (p.content || "").trim().split("\n")[0] || "Post";

export default function LatestPosts() {
	const [posts, setPosts] = useState(null);
	const [error, setError] = useState(false);

	useEffect(() => {
		let live = true;
		// Ask for a few extra: pinned posts and non-post rows (match results) are skipped.
		apiFetch(`/api/feed?tab=latest&limit=${SHOW + 7}`)
			.then((res) => (res?.ok ? res.json() : Promise.reject(new Error("load failed"))))
			.then((body) => {
				if (!live) return;
				const feed = Array.isArray(body?.feed) ? body.feed : [];
				const newest = feed
					.filter((p) => p && (!p.type || p.type === "post") && !p.isPinned && postId(p))
					.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
				setPosts(newest.slice(0, SHOW));
			})
			.catch(() => live && setError(true));
		return () => {
			live = false;
		};
	}, []);

	return (
		<HomeCard
			id="latest-posts"
			title="Latest posts"
			action={
				posts?.length ? (
					<Button component={RouterLink} to="/community" size="small" sx={{ minHeight: 44 }}>
						See all posts
					</Button>
				) : null
			}
		>
			{error && <Alert severity="warning">Couldn't load the latest posts. Open Community to see them.</Alert>}

			{!posts && !error && (
				<Stack spacing={1} aria-hidden>
					<Skeleton variant="rounded" height={56} />
					<Skeleton variant="rounded" height={56} />
				</Stack>
			)}

			{posts?.length === 0 && (
				<Stack spacing={1} sx={{ alignItems: "flex-start" }}>
					<Typography color="text.secondary">No posts yet. Ask who wants to play, or share a tip.</Typography>
					<Button component={RouterLink} to="/community" variant="outlined" sx={{ minHeight: 44 }}>
						Write a post
					</Button>
				</Stack>
			)}

			{posts?.length > 0 && (
				<List disablePadding aria-labelledby="latest-posts">
					{posts.map((p) => (
						<ListItemButton key={postId(p)} component={RouterLink} to={`/post/${postId(p)}`} sx={{ minHeight: 56, borderRadius: 1, px: 1, alignItems: "flex-start" }}>
							<ListItemAvatar sx={{ minWidth: 48, mt: 0.5 }}>
								<Avatar src={p.authorProfilePic || p.authorPic || undefined} alt="">
									{p.authorName?.[0]}
								</Avatar>
							</ListItemAvatar>
							<ListItemText
								primary={headline(p)}
								secondary={[p.authorName, ago(p.createdAt)].filter(Boolean).join(" · ")}
								slotProps={{ primary: { sx: { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontWeight: 500 } } }}
							/>
						</ListItemButton>
					))}
				</List>
			)}
		</HomeCard>
	);
}
