// client/src/utils/pushUtils.js

/**
 * Converts a base64 or base64url string to a Uint8Array suitable for PushManager subscription keys.
 * @param {string} base64String
 * @returns {Uint8Array}
 */
export const urlB64ToUint8Array = (base64String) => {
    if (!base64String || typeof base64String !== 'string') {
        return new Uint8Array(0);
    }
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
};

/** Waits for something at most this long. Never throws: a sign-out must go on whatever happens. */
export const atMost = (ms, promise) =>
    Promise.race([Promise.resolve(promise).catch(() => null), new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

/**
 * Who is signed in in this browser right now, or "". Every tab shares this, and signing out clears it
 * first, so slow notification work asks again before it changes anything.
 */
export const signedInId = () => {
    try {
        const user = JSON.parse(localStorage.getItem('user'));
        return String(user?.id || user?._id || '');
    } catch {
        return '';
    }
};

// Whose this browser's subscription is: { userId, endpoint, saved }. `saved` once the server has it too.
const OWNER_KEY = 'pushOwner';
export const subscriptionOwner = () => {
    try {
        return JSON.parse(localStorage.getItem(OWNER_KEY)) || {};
    } catch {
        return {};
    }
};
export const setSubscriptionOwner = (userId, subscription, saved) =>
    localStorage.setItem(OWNER_KEY, JSON.stringify({ userId, endpoint: subscription.endpoint, saved }));

export const pushRegistration = async () => {
    if (!navigator.serviceWorker?.getRegistration || !window.PushManager || !window.Notification) return null;
    return (await navigator.serviceWorker.getRegistration()) || null;
};

/**
 * Ends a subscription. Works offline, and then nothing the server still sends to it can be shown. If it
 * fails we still know whose it was, so it is tried again and never handed to the next person.
 */
export const endSubscription = async (subscription) => {
    await subscription.unsubscribe();
    if (subscriptionOwner().endpoint === subscription.endpoint) localStorage.removeItem(OWNER_KEY);
};

const endLeftover = async () => {
    const registration = await pushRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription && !signedInId()) await endSubscription(subscription);
};

/**
 * Ends this browser's subscription if nobody is signed in. Takes a moment, two seconds at most, and never
 * throws. Callers at the same time share one attempt.
 */
let ending = null;
export const endLeftoverSubscription = () => {
    ending ||= atMost(2000, endLeftover()).finally(() => { ending = null; });
    return ending;
};
