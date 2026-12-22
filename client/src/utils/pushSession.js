// client/src/utils/pushSession.js
// A browser has one push subscription, shared by its tabs and by everyone who signs in on it. These keep it
// with the person who is signed in: ended when they leave, back when they return if they had it on.
import apiFetch from "./api";
import {
	endLeftoverSubscription,
	endSubscription,
	pushRegistration,
	setSubscriptionOwner,
	signedInId,
	subscriptionOwner,
	urlB64ToUint8Array,
} from "./pushUtils";

// Whether this person turned notifications on in this browser. Kept after sign-out, for the next sign-in.
const choiceKey = (userId) => `pushOn:${userId}`;
export const forgetPushChoice = (userId) => localStorage.removeItem(choiceKey(userId));

const post = (path, body) => apiFetch(`/api/push/${path}`, { method: "POST", body: JSON.stringify(body) });

/**
 * Gives this browser's subscription to the person who asked for it. If they have left meanwhile it is ended,
 * unless it is already the next person's. Returns whether they got it.
 */
export async function claimSubscription(userId, subscription) {
	if (!userId || signedInId() !== userId) {
		const owner = subscriptionOwner();
		if (owner.endpoint !== subscription.endpoint || owner.userId !== signedInId()) await endSubscription(subscription);
		return false;
	}
	localStorage.setItem(choiceKey(userId), "1");
	setSubscriptionOwner(userId, subscription, false);
	const res = await post("subscribe", subscription);
	const owner = subscriptionOwner();
	if (res?.ok && owner.userId === userId && owner.endpoint === subscription.endpoint) setSubscriptionOwner(userId, subscription, true);
	return true;
}

/** Run when the app opens and when someone signs in or out. Never asks for permission, never throws. */
export async function syncPush(user) {
	const userId = String(user || "");
	try {
		if (!userId) return await endLeftoverSubscription();
		const registration = await pushRegistration();
		let subscription = await registration?.pushManager.getSubscription();
		if (!registration || signedInId() !== userId) return;

		const owner = subscriptionOwner();
		const known = Boolean(subscription) && owner.endpoint === subscription.endpoint;
		if (known && owner.userId !== userId) {
			await endSubscription(subscription);
			subscription = null;
		} else if (known && owner.saved) return;
		if (window.Notification.permission !== "granted") return;

		if (localStorage.getItem(choiceKey(userId))) {
			if (!subscription) {
				const res = await apiFetch("/api/push/vapid-public-key");
				const { publicKey } = res?.ok ? await res.json() : {};
				if (!publicKey || signedInId() !== userId) return;
				subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(publicKey) });
			}
			await claimSubscription(userId, subscription);
		} else if (subscription) {
			// Turned on before we kept track, by this person or by someone who used this browser earlier.
			const res = await post("status", { endpoint: subscription.endpoint });
			const answer = res?.ok ? await res.json() : {};
			if (signedInId() !== userId) return;
			if (answer.registered === true) {
				localStorage.setItem(choiceKey(userId), "1");
				setSubscriptionOwner(userId, subscription, true);
			} else if (answer.registered === false) await endSubscription(subscription);
		}
	} catch (err) {
		console.warn("[Push] Could not update notifications for this browser:", err?.message || err);
	}
}
