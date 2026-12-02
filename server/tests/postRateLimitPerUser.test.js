// The post/comment rate limits must apply per signed-in user, not per IP address:
// students on campus Wi-Fi share one public IP, so a per-IP limit lets one person's
// posting block everyone else on the network.
const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

const forumRoutes = require('../routes/forum');
const { JWT_SECRET } = require('../config/jwtSecret');

jest.mock('../models/Post');
jest.mock('../models/ActivityFeed');
jest.mock('../models/User');
jest.mock('../models/Notification');
jest.mock('../utils/pushNotifications', () => ({
	sendPushToUser: jest.fn().mockResolvedValue({ success: true, sentCount: 1 }),
	sendPushToAllUsers: jest.fn().mockResolvedValue()
}));
jest.mock('../utils/kafkaProducer', () => ({ publishEvent: jest.fn().mockResolvedValue() }));
jest.mock('../utils/aiModeration', () => ({
	analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false, score: 0 }),
}));
jest.mock('../utils/spamDetector', () => ({
	evaluateSpamHeuristics: jest.fn().mockResolvedValue({ isSpam: false, score: 0 }),
}));

const tokenFor = (id) => jwt.sign({ id, userId: id, role: 'user', name: `User ${id.slice(-2)}` }, JWT_SECRET);
const userA = tokenFor('690000000000000000000001');
const userB = tokenFor('690000000000000000000002');

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.io = { emit: jest.fn(), to: jest.fn().mockReturnValue({ emit: jest.fn() }) }; next(); });
app.use('/api/forum', forumRoutes);

// An empty body is rejected by the route (400) after the limiter has counted the request,
// so any status other than 429 means the request got past the rate limiter.
const post = (token) => request(app).post('/api/forum').set('Authorization', `Bearer ${token}`).send({});

describe('post rate limit is per user, not per IP', () => {
	it('blocks a user after 10 posts in the window', async () => {
		for (let i = 0; i < 10; i += 1) {
			const res = await post(userA);
			expect(res.status).not.toBe(429);
		}
		const blocked = await post(userA);
		expect(blocked.status).toBe(429);
	});

	it('still lets a different user on the same IP post', async () => {
		const res = await post(userB);
		expect(res.status).not.toBe(429);
	});
});
