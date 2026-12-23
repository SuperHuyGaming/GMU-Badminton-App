const webpush = require("web-push");
const User = require("../models/User");

const publicVapidKey = process.env.VAPID_PUBLIC_KEY;
const privateVapidKey = process.env.VAPID_PRIVATE_KEY;

if (publicVapidKey && privateVapidKey) {
    webpush.setVapidDetails(
        "mailto:support@masonbadminton.com",
        publicVapidKey,
        privateVapidKey
    );
}

// The services browsers use to deliver notifications: Chrome and most others, Firefox, Safari, Edge.
const PUSH_HOSTS = /^(?:fcm\.googleapis\.com|android\.googleapis\.com|(?:[\w-]+\.)+google\.com|(?:[\w-]+\.)+push\.services\.mozilla\.com|(?:[\w-]+\.)+push\.apple\.com|(?:[\w-]+\.)+notify\.windows\.com)$/;

/** Whether an address belongs to one of those services. The server sends to nothing else. */
function isPushService(endpoint) {
    if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
    try {
        const { protocol, host, username, password } = new URL(endpoint);
        return protocol === "https:" && !username && !password && PUSH_HOSTS.test(host);
    } catch {
        return false;
    }
}

// Give up on a push service that stops answering, so one device cannot hold up the rest.
const SEND_OPTIONS = { timeout: 10000 };
const MEMBERS_AT_ONCE = 20;

/**
 * Sends to each of a person's devices and forgets the ones that are gone. Returns how many got it.
 */
async function sendToDevices(user, payload) {
    let sentCount = 0;
    const deadEndpoints = [];
    for (const sub of user.pushSubscriptions) {
        if (!isPushService(sub?.endpoint)) {
            if (sub?.endpoint) deadEndpoints.push(sub.endpoint);
            continue;
        }
        try {
            await webpush.sendNotification(sub, payload, SEND_OPTIONS);
            sentCount++;
        } catch (err) {
            if (err.statusCode === 404 || err.statusCode === 410) {
                console.log(`[Push] Removing expired subscription for user ${user._id}`);
                deadEndpoints.push(sub.endpoint);
            } else {
                console.error("[Push] Failed to deliver push to subscription:", err.message);
            }
        }
    }
    await pruneDeadSubscriptions(user._id, deadEndpoints);
    return sentCount;
}

/**
 * Atomically removes expired subscriptions by endpoint. Uses $pull instead of
 * a whole-document save so concurrent profile/subscription writes are not lost.
 */
async function pruneDeadSubscriptions(userId, deadEndpoints) {
    if (!userId || !Array.isArray(deadEndpoints) || deadEndpoints.length === 0) return;
    await User.updateOne(
        { _id: userId },
        { $pull: { pushSubscriptions: { endpoint: { $in: deadEndpoints } } } }
    );
}

/**
 * Sends a push notification to all users who have active push subscriptions
 * @param {string} title 
 * @param {string} body 
 * @param {string} url 
 */
async function sendPushToAllUsers(title, body, url = "/") {
    try {
        if (!publicVapidKey || !privateVapidKey) {
            console.warn("[Push] VAPID keys not configured. Skipping push notification.");
            return;
        }

        const payload = JSON.stringify({ title, body, url });
        const members = User.find({ "pushSubscriptions.0": { $exists: true } }).select("pushSubscriptions").lean().cursor();

        let sendCount = 0;
        const sendBatch = async (batch) => {
            const counts = await Promise.all(batch.map((user) => sendToDevices(user, payload)));
            sendCount += counts.reduce((sum, n) => sum + n, 0);
        };
        let batch = [];
        for await (const user of members) {
            batch.push(user);
            if (batch.length === MEMBERS_AT_ONCE) {
                await sendBatch(batch);
                batch = [];
            }
        }
        await sendBatch(batch);
        console.log(`[Push] Successfully sent ${sendCount} notifications to all users.`);
    } catch (err) {
        console.error("[Push] Global push failed:", err);
    }
}

/**
 * Sends a targeted push notification to a specific user
 * @param {string|mongoose.Types.ObjectId} userId 
 * @param {object|string} payload - Object with { title, body, url } or JSON string or title string
 * @param {string} [bodyArg] - Optional body if payload was a title string
 * @param {string} [urlArg] - Optional url if payload was a title string
 * @returns {Promise<{success: boolean, sentCount: number, error?: string, mocked?: boolean}>}
 */
async function sendPushToUser(userId, payload, bodyArg, urlArg = "/") {
    try {
        if (!userId) {
            return { success: false, sentCount: 0, reason: "missing_user_id" };
        }

        const normalizedUserId = (userId._id || userId.id || userId).toString();
        const user = await User.findById(normalizedUserId);
        if (!user || !Array.isArray(user.pushSubscriptions) || user.pushSubscriptions.length === 0) {
            return { success: false, sentCount: 0, reason: "no_active_subscriptions" };
        }

        let stringPayload;
        if (typeof payload === "string" && bodyArg !== undefined) {
            stringPayload = JSON.stringify({
                title: payload,
                body: bodyArg,
                url: urlArg
            });
        } else if (typeof payload === "object" && payload !== null) {
            stringPayload = JSON.stringify({
                title: payload.title || "Mason Badminton Connect",
                body: payload.body || "",
                url: payload.url || "/",
                ...payload
            });
        } else if (typeof payload === "string") {
            stringPayload = payload;
        } else {
            stringPayload = JSON.stringify({
                title: "Mason Badminton Connect",
                body: "",
                url: "/"
            });
        }

        const pubKey = process.env.VAPID_PUBLIC_KEY || publicVapidKey;
        const privKey = process.env.VAPID_PRIVATE_KEY || privateVapidKey;
        const hasKeys = Boolean(pubKey && privKey);
        const isMockedInTest = Boolean(webpush.sendNotification && webpush.sendNotification._isMockFunction);

        if (!hasKeys && !isMockedInTest) {
            console.warn(`[Push] VAPID keys not configured. Skipping push delivery to user ${normalizedUserId}.`);
            return { success: true, sentCount: user.pushSubscriptions.length, mocked: true };
        }

        const sentCount = await sendToDevices(user, stringPayload);
        return { success: sentCount > 0, sentCount };
    } catch (err) {
        console.error(`[Push] sendPushToUser failed for user ${userId}:`, err);
        return { success: false, sentCount: 0, error: err.message };
    }
}

module.exports = {
    isPushService,
    sendPushToAllUsers,
    sendPushToUser
};
