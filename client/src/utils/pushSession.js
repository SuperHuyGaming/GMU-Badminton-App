// client/src/utils/pushSession.js
// A browser has one push subscription, shared by its tabs and by everyone who signs in on it. These keep it
// with the person who is signed in: ended when they leave, back when they return if they had it on.
import apiFetch from "./api";
import { SAVED_KEY, atMost, currentSubscription, dropLeftoverSubscription, pushRegistration, urlB64ToUint8Array } from "./pushUtils";

const SIGN_OUT_LIMIT_MS = 3000;

// Whether this person turned notifications on in this browser. Kept after sign-out, for the next sign-in.
const choiceKey = (userId) => `pushOn:${userId}`;
const savedAs = (userId, subscription) => `${userId} ${subscription.endpoint}`;

const signedInId = () => {
	try {
		const user = JSON.parse(localStorage.getItem("user"));
		return String(user?.id || user?._id || "");
	} catch {
		return "";
	}
};

const post = (path, body) => apiFetch(`/api/push/${path}`, { method: "POST", body: JSON.stringify(body) });

/** Registers this browser to the person signed in, and remembers that they want notifications here. */
export async function registerSubscription(subscription) {
	const userId = signedInId();
	localStorage.setItem(choiceKey(userId), "1");
	const res = await post("subscribe", subscription);
	if (res?.ok) localStorage.setItem(SAVED_KEY, savedAs(userId, subscription));
}

// Goes up whenever someone arrives or leaves, so work started for the person before stops.
let turn = 0;

/** Run when the app opens and when someone signs in or out. Never asks for permission, never throws. */
export async function syncPush(userId) {
	const mine = ++turn;
	const stillHere = () => mine === turn && signedInId() === String(userId);
	try {
		if (!userId) return await dropLeftoverSubscription();
		const registration = await pushRegistration();
		if (!registration || window.Notification.permission !== "granted") return;
		let subscription = await registration.pushManager.getSubscription();
		if (!stillHere()) return;

		if (!localStorage.getItem(choiceKey(userId))) {
			if (!subscription) return;
			// Turned on before we kept track, by this person or by someone who used this browser earlier.
			const res = await post("status", { endpoint: subscription.endpoint });
			const answer = res?.ok ? await res.json() : null;
			if (!stillHere()) return;
			if (answer?.registered === true) {
				localStorage.setItem(choiceKey(userId), "1");
				localStorage.setItem(SAVED_KEY, savedAs(userId, subscription));
			} else if (answer?.registered === false) {
				await subscription.unsubscribe();
			}
			return;
		}

		if (!subscription) {
			const res = await apiFetch("/api/push/vapid-public-key");
			const { publicKey } = res?.ok ? await res.json() : {};
			if (!publicKey || !stillHere()) return;
			subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(publicKey) });
			if (!stillHere()) {
				await subscription.unsubscribe();
				return;
			}
		}
		if (localStorage.getItem(SAVED_KEY) !== savedAs(userId, subscription)) await registerSubscription(subscription);
	} catch (err) {
		console.warn("[Push] Could not update notifications for this browser:", err?.message || err);
	}
}

/**
 * Signing out: this browser stops getting the person's notifications. Call it while the session still works.
 * Ending the subscription here is enough on its own; telling the server saves it from trying. Never throws,
 * and takes a few seconds at most.
 */
export async function leavePush(userId, { accountDeleted = false } = {}) {
	turn++;
	if (accountDeleted) localStorage.removeItem(choiceKey(userId));
	await atMost(SIGN_OUT_LIMIT_MS, (async () => {
		const subscription = await currentSubscription();
		if (!subscription) return;
		localStorage.removeItem(SAVED_KEY);
		// A deleted account has no session and no devices left on the server.
		const { endpoint } = subscription;
		await Promise.allSettled([subscription.unsubscribe(), accountDeleted ? null : post("unsubscribe", { endpoint })]);
	})());
}
