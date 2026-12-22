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

/** The account and address this browser is registered under on the server, as far as we know. */
export const SAVED_KEY = 'pushSaved';

export const pushRegistration = async () => {
    if (!navigator.serviceWorker?.getRegistration || !window.PushManager || !window.Notification) return null;
    return (await navigator.serviceWorker.getRegistration()) || null;
};

/** This browser's subscription. All tabs share the one. */
export const currentSubscription = async () => {
    const registration = await pushRegistration();
    return (await registration?.pushManager?.getSubscription()) || null;
};

export const nobodySignedIn = () => !localStorage.getItem('user');

/**
 * Ends this browser's subscription if nobody is signed in any more. Works offline, and then nothing the
 * server still sends to it can be shown.
 */
export const dropLeftoverSubscription = async () => {
    const subscription = await currentSubscription();
    // Checked last: someone may have signed in, here or in another tab, while we looked.
    if (!subscription || !nobodySignedIn()) return;
    localStorage.removeItem(SAVED_KEY);
    await subscription.unsubscribe();
};
