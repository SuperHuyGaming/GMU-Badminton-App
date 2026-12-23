import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Card, Chip, Stack, Typography } from "@mui/material";
import EmptyState from "../EmptyState";
import ConfirmDialog from "./ConfirmDialog";
import apiFetch from "../../utils/api";
import { hidePostRequest, restorePost } from "./adminActions";
import { shortDate } from "./adminFormat";

const button = { minHeight: { xs: 44, md: 36 } };

// Looks through every post, comment and reply for spam. Nothing changes until an admin hides a post.
export default function SpamCheckPanel() {
	const [report, setReport] = useState(null);
	const [running, setRunning] = useState(false);
	const [error, setError] = useState("");
	const [hidden, setHidden] = useState([]);
	const [restoring, setRestoring] = useState("");
	const [request, setRequest] = useState(null);

	const run = async () => {
		setRunning(true);
		setError("");
		try {
			const res = await apiFetch("/api/admin/spam-report");
			if (!res.ok) throw new Error("check failed");
			const body = await res.json();
			if (!Array.isArray(body.items)) throw new Error("unexpected answer");
			setReport(body);
			setHidden([]);
		} catch {
			setError("Could not run the spam check. Please try again.");
		} finally {
			setRunning(false);
		}
	};

	const restore = async (id) => {
		setRestoring(id);
		setError("");
		try {
			await restorePost(id);
			setHidden((ids) => ids.filter((other) => other !== id));
		} catch (err) {
			setError(err.message);
		} finally {
			setRestoring("");
		}
	};

	const action = (item) => {
		if (item.kind !== "post") return <Button component={RouterLink} to={`/post/${item.postId}`} variant="outlined" sx={button}>View post</Button>;
		if (hidden.includes(item.id)) return <Button variant="outlined" disabled={restoring === item.id} onClick={() => restore(item.id)} sx={button}>Restore</Button>;
		const post = { _id: item.id, title: item.excerpt.slice(0, 60) };
		return (
			<Button variant="outlined" color="error" onClick={() => setRequest(hidePostRequest(post, () => setHidden((ids) => [...ids, item.id])))} sx={button}>
				Hide post
			</Button>
		);
	};

	return (
		<>
			<Button variant="contained" onClick={run} disabled={running} sx={{ ...button, mb: 2 }}>
				{running ? "Checking…" : "Run spam check"}
			</Button>
			{error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
			{report && (
				<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }} aria-live="polite">
					{report.total ?? report.items.length} possible spam{report.total > report.items.length ? `, the newest ${report.items.length} are shown` : ""}. {report.skippedDeleted || 0} hidden posts were skipped.
				</Typography>
			)}
			{report?.items.length === 0 && <EmptyState compact type="no-results" title="No spam found" description="Every post, comment and reply looks fine." />}
			{report?.items.length > 0 && (
				<Card component="ul" aria-label="Possible spam" sx={{ listStyle: "none", m: 0, p: 0, mx: { xs: -2, sm: -3, md: 0 }, borderRadius: { xs: 0, md: 1 } }}>
					{report.items.map((item) => (
						<Box component="li" key={`${item.kind}-${item.id}`} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, p: 2, borderBottom: 1, borderColor: "divider" }}>
							<Box sx={{ flex: "1 1 280px", minWidth: 0 }}>
								<Typography variant="subtitle2">
									{item.authorName || "Deleted user"}
									<Typography variant="caption" component="span" color="text.secondary"> · {item.kind} · {shortDate(item.createdAt)}</Typography>
								</Typography>
								<Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{item.excerpt}</Typography>
								<Stack direction="row" spacing={0.75} useFlexGap sx={{ mt: 0.75, flexWrap: "wrap" }}>
									{item.reasons.map((reason) => <Chip key={reason} label={reason} size="small" variant="outlined" />)}
								</Stack>
							</Box>
							{action(item)}
						</Box>
					))}
				</Card>
			)}
			<ConfirmDialog request={request} onClose={() => setRequest(null)} />
		</>
	);
}
