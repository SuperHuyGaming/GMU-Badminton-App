const express = require('express');
const router = express.Router();
const axios = require('axios');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { JWT_SECRET } = require('../config/jwtSecret');
const { perUserKey } = require('../utils/perUserKey');
const { findPlayers, findPosts } = require('../services/databaseSearch');

const getOptionalUser = (req) => {
    if (req.user) return req.user;
    const authHeader = req.header('Authorization');
    if (!authHeader) return null;
    try {
        const token = authHeader.split(' ')[1];
        if (!token) return null;
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded) {
            const normalizedId = (decoded.userId || decoded.id || '').toString();
            decoded.id = normalizedId;
            decoded.userId = normalizedId;
            return decoded;
        }
    } catch {
        return null;
    }
    return null;
};

const isPostResult = (item) => Boolean(
    item && typeof item === 'object' && (
        item._index === 'posts' ||
        item.visibility !== undefined ||
        (item.authorId !== undefined && (item.title !== undefined || item.content !== undefined))
    )
);

const filterAndSanitizeResults = async (data, req) => {
    if (!data || typeof data !== 'object') return data;
    if (!Array.isArray(data.results)) return data;

    const currentUser = getOptionalUser(req);
    const currentUserId = currentUser ? String(currentUser.id || currentUser.userId || currentUser._id || '') : '';
    const isAdmin = Boolean(currentUser && currentUser.role === 'admin');

    let callerFriendIds = null;
    const loadCallerFriends = async () => {
        if (callerFriendIds !== null) return callerFriendIds;
        callerFriendIds = new Set();
        if (!currentUserId || !mongoose.isValidObjectId(currentUserId)) return callerFriendIds;
        try {
            const u = await User.findById(currentUserId).select('friends').lean();
            if (u && Array.isArray(u.friends)) {
                u.friends.forEach((f) => callerFriendIds.add(String(f?._id || f)));
            }
        } catch {
            // Fail closed on friend lookup error
        }
        return callerFriendIds;
    };

    const kept = [];
    let removedCount = 0;

    for (const item of data.results) {
        if (!item || typeof item !== 'object') {
            kept.push(item);
            continue;
        }
        if (isPostResult(item)) {
            if (item.isFlagged === true || item.status === 'quarantined' || item.status === 'deleted') {
                removedCount += 1;
                continue;
            }
            const vis = item.visibility || 'PUBLIC';
            const authorId = item.authorId ? String(item.authorId) : '';
            const isAuthor = Boolean(currentUserId && authorId && currentUserId === authorId);

            if (vis === 'ONLY_ME' && !isAuthor && !isAdmin) {
                removedCount += 1;
                continue;
            }
            if (vis === 'FRIENDS_ONLY' && !isAuthor && !isAdmin) {
                if (!currentUserId || !authorId) {
                    removedCount += 1;
                    continue;
                }
                const friends = await loadCallerFriends();
                if (!friends.has(authorId)) {
                    removedCount += 1;
                    continue;
                }
            }
        } else if (!currentUser || item.hideFromSearch === true) {
            // Only members can look up members, and only those who want to be found.
            removedCount += 1;
            continue;
        }

        const sanitized = { ...item };
        delete sanitized.password;
        delete sanitized.email;
        delete sanitized.pushSubscriptions;
        delete sanitized.token;
        delete sanitized.secret;
        delete sanitized.jwt;
        kept.push(sanitized);
    }

    data.results = kept;
    if (typeof data.total === 'number' && removedCount > 0) {
        data.total = Math.max(0, data.total - removedCount);
    }
    return data;
};

const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');

// The search box asks again after every pause in typing, so members get plenty, each their own.
const searchLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: (req) => (getOptionalUser(req) ? 300 : 60),
    keyGenerator: (req) => { const user = getOptionalUser(req); return perUserKey(user ? { user } : req); },
    skip: (req) => req.method === "OPTIONS",
    message: { error: 'Too many search requests, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

router.get('/', searchLimiter, async (req, res) => {
    mongoSanitize.sanitize(req.query, { replaceWith: '_' });
    // A session that ran out: the app renews it and asks again.
    if (req.header('Authorization') && !getOptionalUser(req)) {
        return res.status(401).json({ message: 'Token is not valid' });
    }
    try {
        const searchServiceUrl = process.env.SEARCH_SERVICE_URL || 'http://localhost:5001/search';
        // Proxy to search-service with 5s timeout to prevent thread starvation
        const response = await axios.get(searchServiceUrl, {
            params: req.query,
            timeout: 5000,
        });
        res.json(await filterAndSanitizeResults(response.data, req));
    } catch (err) {
        console.error('Search proxy error:', err.message);
        await searchDatabase(req, res);
    }
});

// The search service can't be reached: look in the database. The box at the top sends no type and shows players.
const searchDatabase = async (req, res) => {
    try {
        const { q, type } = req.query;
        if (type === 'post' || type === 'posts') {
            const visible = async (posts) => (await filterAndSanitizeResults({ results: posts }, req)).results;
            return res.json({ results: await findPosts(q, visible) });
        }
        // Only members can look up members.
        res.json({ results: getOptionalUser(req) ? await findPlayers(q) : [] });
    } catch (err) {
        console.error('Database search error:', err.message);
        res.status(500).json({ message: 'Search is not available right now.' });
    }
};

module.exports = router;
