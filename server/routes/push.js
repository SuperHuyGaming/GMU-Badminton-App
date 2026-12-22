const express = require("express");
const router = express.Router();
const webpush = require("web-push");
const User = require("../models/User");
const { authMiddleware } = require("../middleware/auth");
const { isPushService } = require("../utils/pushNotifications");

// Per person; the oldest make room for new ones.
const MAX_DEVICES = 10;

// Setup web-push keys
const publicVapidKey = process.env.VAPID_PUBLIC_KEY;
const privateVapidKey = process.env.VAPID_PRIVATE_KEY;

// Only configure web-push if keys are available
if (publicVapidKey && privateVapidKey) {
    webpush.setVapidDetails(
        "mailto:test@test.com",
        publicVapidKey,
        privateVapidKey
    );
}

// GET: Retrieve public VAPID key
router.get("/vapid-public-key", (req, res) => {
    res.json({
        publicKey: process.env.VAPID_PUBLIC_KEY || publicVapidKey || null
    });
});

// GET: Check push subscription status for current user
router.get("/status", authMiddleware, async (req, res, next) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) return res.status(404).json({ message: "User not found" });

        const subs = Array.isArray(user.pushSubscriptions) ? user.pushSubscriptions : [];
        res.json({
            isSubscribed: subs.length > 0,
            subscriptionCount: subs.length
        });
    } catch (error) {
        next(error);
    }
});

// POST: Whether this browser (by its endpoint) is registered to the current user
router.post("/status", authMiddleware, async (req, res, next) => {
    try {
        const { endpoint } = req.body || {};
        if (!endpoint || typeof endpoint !== 'string') {
            return res.status(400).json({ message: "Invalid endpoint" });
        }
        const mine = await User.exists({ _id: req.user.id, "pushSubscriptions.endpoint": endpoint });
        res.json({ registered: Boolean(mine) });
    } catch (error) {
        next(error);
    }
});

// POST: Subscribe to push notifications
router.post("/subscribe", authMiddleware, async (req, res, next) => {
    try {
        const { endpoint, keys, expirationTime } = req.body || {};
        const isKey = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= 256;
        if (!isPushService(endpoint) || !isKey(keys?.auth) || !isKey(keys?.p256dh)) {
            return res.status(400).json({ message: "Invalid subscription object" });
        }
        const { auth, p256dh } = keys;
        const subscription = { endpoint, expirationTime: typeof expirationTime === 'number' ? expirationTime : null, keys: { auth, p256dh } };

        // Each step is one database write, so tabs and devices registering at the same time can't undo or
        // repeat each other: update this browser if it is known, else add it unless another tab just did.
        const mine = { _id: req.user.id };
        const updated = await User.updateOne({ ...mine, "pushSubscriptions.endpoint": endpoint }, { $set: { "pushSubscriptions.$": subscription } });
        if (updated.matchedCount === 0) {
            const added = await User.updateOne({ ...mine, "pushSubscriptions.endpoint": { $ne: endpoint } }, { $push: { pushSubscriptions: { $each: [subscription], $slice: -MAX_DEVICES } } });
            if (added.matchedCount === 0 && !(await User.exists(mine))) return res.status(404).json({ message: "User not found" });
        }

        // A browser shows notifications for one account at a time: the one signed in now. Someone who signed
        // out here without a connection could still be registered. The keys prove it is the same browser;
        // an address alone could have been copied from somewhere.
        await User.updateMany(
            { _id: { $ne: req.user.id }, pushSubscriptions: { $elemMatch: { endpoint, "keys.auth": auth, "keys.p256dh": p256dh } } },
            { $pull: { pushSubscriptions: { endpoint } } }
        );

        res.status(201).json({ message: "Subscribed successfully." });
    } catch (error) {
        next(error);
    }
});

// POST: Unsubscribe from push notifications
router.post("/unsubscribe", authMiddleware, async (req, res, next) => {
    try {
        const { endpoint } = req.body || {};
        if (!endpoint || typeof endpoint !== 'string') {
            return res.status(400).json({ message: "Invalid endpoint" });
        }

        // Takes out just this one, so a change from the person's other device at the same time isn't lost.
        const result = await User.updateOne({ _id: req.user.id }, { $pull: { pushSubscriptions: { endpoint } } });
        if (result.matchedCount === 0) return res.status(404).json({ message: "User not found" });

        res.json({ message: "Unsubscribed successfully." });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
