import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Dialog, IconButton, Link, Skeleton, Typography, useMediaQuery, useTheme } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import apiFetch from "../../utils/api";
import { adminPath } from "./adminSections";
import { dateAndTime } from "./adminFormat";
import useNewTab from "./useNewTab";

const SEEN_BY = { FRIENDS_ONLY: "Friends only", ONLY_ME: "Only the author" };
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

// Who wrote it and when, what they wrote, and whether it was reported.
function Said({ entry, note }) {
	const newTab = useNewTab();
	const name = entry.authorName || "Deleted user";
	return (
		<>
			<Typography variant="subtitle2" component="p" sx={{ overflowWrap: "anywhere" }}>
				{entry.authorId ? <Link component={RouterLink} to={`${adminPath("users")}/${entry.authorId}`} {...newTab} color="inherit">{name}</Link> : name}
				<Typography variant="caption" color="text.secondary" component="span"> · {dateAndTime(entry.at)}{note ? ` · ${note}` : ""}</Typography>
			</Typography>
			<Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{entry.text || "(no text)"}</Typography>
			{entry.flagged && <Typography variant="caption" sx={{ display: "block", color: "error.main" }}>Reported</Typography>}
			{entry.spam?.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>Possible spam: {entry.spam.join(", ")}</Typography>}
		</>
	);
}

// One post with all its comments and replies, on top of the list it was opened from.
export default function PostDialog({ postId, onClose }) {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));
	const newTab = useNewTab();
	const [post, setPost] = useState(null);
	const [error, setError] = useState("");
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		let current = true;
		const load = async () => {
			setError("");
			try {
				const res = await apiFetch(`/api/admin/posts/${postId}`);
				if (!res.ok) throw new Error("load failed");
				const body = await res.json();
				if (current) setPost(body);
			} catch (err) {
				if (current) setError(err?.status === 404 ? "This post no longer exists." : "Could not load this post.");
			}
		};
		load();
		return () => {
			current = false;
		};
	}, [postId, attempt]);

	const total = post?.comments.reduce((n, c) => n + 1 + c.replies.length, 0);

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={phone} aria-labelledby="admin-post-title" slotProps={phone ? { paper: { sx: { borderRadius: 0 } } } : undefined}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 2, pr: 1, py: 1, pt: phone ? "calc(8px + env(safe-area-inset-top))" : 1, borderBottom: 1, borderColor: "divider" }}>
				<Typography id="admin-post-title" variant="h6" component="h2" noWrap sx={{ flex: 1, minWidth: 0 }}>{post ? post.title || "Untitled" : "Post"}</Typography>
				<IconButton aria-label="Close post" onClick={onClose} sx={{ width: 44, height: 44 }}>
					<CloseIcon />
				</IconButton>
			</Box>
			<Box sx={{ flex: 1, minHeight: 240, overflowY: "auto", overscrollBehavior: "contain", p: 2, pb: "calc(16px + env(safe-area-inset-bottom))" }}>
				{error && (
					<Alert severity="error" action={error.startsWith("Could") && <Button color="inherit" size="small" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
						{error}
					</Alert>
				)}
				{!post && !error && (
					<Box role="status" aria-label="Loading">
						{[0, 1, 2].map((i) => <Skeleton key={i} height={56} />)}
					</Box>
				)}
				{post && (
					<>
						<Said entry={post} note={[SEEN_BY[post.visibility], post.status === "deleted" && "Hidden"].filter(Boolean).join(" · ")} />
						{post.images.map((src) => <Box key={src} component="img" src={src} alt="" loading="lazy" sx={{ display: "block", mt: 1, maxWidth: "100%", maxHeight: 320, borderRadius: 1 }} />)}
						{post.hasVideoOrSound && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>This post also has a video or sound.</Typography>}
						{post.status !== "deleted" && (
							<Link component={RouterLink} to={`/post/${post._id}`} {...newTab} variant="body2" sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
								See it on the site
							</Link>
						)}
						<Typography variant="subtitle1" component="h3" sx={{ mt: 1, pt: 1.5, borderTop: 1, borderColor: "divider" }}>
							{total === 0 ? "No comments" : plural(total, "comment")}
						</Typography>
						<Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
							{post.comments.map((c) => (
								<Box component="li" key={c._id} sx={{ mt: 2 }}>
									<Said entry={c} />
									{c.replies.length > 0 && (
										<Box component="ul" sx={{ listStyle: "none", m: 0, mt: 1, ml: 1, pl: 2, borderLeft: 2, borderColor: "divider" }}>
											{c.replies.map((r) => <Box component="li" key={r._id} sx={{ mt: 1.5 }}><Said entry={r} /></Box>)}
										</Box>
									)}
								</Box>
							))}
						</Box>
					</>
				)}
			</Box>
		</Dialog>
	);
}
