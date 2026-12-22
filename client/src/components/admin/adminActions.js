import apiFetch from "../../utils/api";

// Tells the menu that its review counts may have changed.
export const ADMIN_CHANGED_EVENT = "adminChanged";

// Sends an admin action and throws a readable error unless the server confirms it.
async function send(url, method, fallback, body) {
	let res;
	try {
		res = await apiFetch(url, { method, ...(body && { body: JSON.stringify(body) }) });
	} catch (err) {
		// apiFetch throws the server's refusals too; those carry a status and the reason.
		throw new Error(err?.status ? err.data?.message || fallback : "Could not reach the server. Please try again.", { cause: err });
	}
	if (!res.ok) throw new Error(fallback);
	window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
}

export const deleteUser = (id) => send(`/api/admin/users/${id}`, "DELETE", "Could not delete this user.");
export const hidePost = (id, reason) => send(`/api/admin/posts/${id}`, "DELETE", "Could not hide this post.", reason ? { reason } : undefined);
export const restorePost = (id) => send(`/api/admin/posts/${id}/restore`, "PUT", "Could not restore this post.");
export const restorePosts = (ids) => send("/api/admin/posts/restore", "PUT", "Could not restore these posts.", { ids });
export const approvePost = (id) => send(`/api/admin/flagged/${id}/approve`, "PUT", "Could not approve this post.");
export const notSpam = (id) => send(`/api/admin/comments/${id}/not-spam`, "PUT", "Could not clear this mark.");
export const dismissMessage = (id) => send(`/api/admin/messages/${id}/dismiss`, "PUT", "Could not dismiss this report.");
export const censorMessage = (id) => send(`/api/admin/messages/${id}`, "DELETE", "Could not censor this message.");
export const dismissGroupMessage = (id) => send(`/api/admin/groups/messages/${id}/dismiss`, "PUT", "Could not dismiss this report.");
export const censorGroupMessage = (id) => send(`/api/admin/groups/messages/${id}`, "DELETE", "Could not censor this message.");
export const dismissGroupReports = (id) => send(`/api/admin/groups/${id}/reports/dismiss`, "PUT", "Could not dismiss these reports.");
export const deleteFeedback = (id) => send(`/api/feedback/admin/${id}`, "DELETE", "Could not delete this report.");

export const hidePostRequest = (post, after) => ({
	title: "Hide this post?",
	body: `“${post.title || "This post"}” will disappear from the site for everyone. You can restore it later from Posts > Hidden.`,
	confirmLabel: "Hide post",
	busyLabel: "Hiding…",
	reasonLabel: "Why? (optional, for other admins)",
	run: async (reason) => {
		await hidePost(post._id, reason);
		after();
	},
});

export const censorMessageRequest = (message, after) => ({
	title: "Censor this message?",
	body: "Both people will see that an admin removed it. This can't be undone.",
	confirmLabel: "Censor",
	busyLabel: "Censoring…",
	run: async () => {
		await censorMessage(message._id);
		after();
	},
});

export const censorGroupMessageRequest = (message, after) => ({
	title: "Censor this message?",
	body: "Everyone in the group will stop seeing it. This can't be undone.",
	confirmLabel: "Censor",
	busyLabel: "Censoring…",
	run: async () => {
		await censorGroupMessage(message._id);
		after();
	},
});
