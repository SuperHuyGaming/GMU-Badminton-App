const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

jest.mock('express-rate-limit', () => () => (_req, _res, next) => next());
jest.mock('natural', () => ({
	BayesClassifier: jest.fn().mockImplementation(() => ({
		addDocument: jest.fn(),
		train: jest.fn(),
		classify: jest.fn(() => 'ham'),
	})),
}));
jest.mock('mongoose', () => {
	const original = jest.requireActual('mongoose');
	return {
		...original,
		connect: jest.fn().mockResolvedValue(true),
	};
});
jest.mock('../models/Post');
jest.mock('../models/ActivityFeed');
jest.mock('../models/User');
jest.mock('../models/Notification');
jest.mock('../utils/pushNotifications', () => ({
	sendPushToUser: jest.fn().mockResolvedValue({ success: true, sentCount: 1 }),
	sendPushToAllUsers: jest.fn().mockResolvedValue(),
}));
jest.mock('../utils/kafkaProducer', () => ({
	publishEvent: jest.fn().mockResolvedValue(),
	publishEventInBackground: jest.fn(),
}));
jest.mock('../utils/aiModeration', () => ({
	analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false, score: 0 }),
}));
jest.mock('../utils/spamDetector', () => ({
	evaluateSpamHeuristics: jest.fn().mockResolvedValue({ isSpam: false, score: 0 }),
}));

// Use the REAL feedCache to verify per-user invalidation and Saved tab refresh
const feedCache = require('../utils/feedCache');
const forumRoutes = require('../routes/forum');
const feedRoutes = require('../routes/feed');
const Post = require('../models/Post');
const ActivityFeed = require('../models/ActivityFeed');
const User = require('../models/User');
const { JWT_SECRET } = require('../config/jwtSecret');
const { installPostStore, resetPostStore } = require('./helpers/inMemoryPostStore');

const aliceId = '686000000000000000000001';
const bobId = '686000000000000000000002';
const postId = '686000000000000000000101';
const feedItemId = '686000000000000000000201';

const tokenFor = (id, name) =>
	jwt.sign({ id, userId: id, role: 'user', name }, JWT_SECRET);

const aliceToken = tokenFor(aliceId, 'Alice');
const bobToken = tokenFor(bobId, 'Bob');

const app = express();
app.use(express.json());
app.use('/api/forum', forumRoutes);
app.use('/api/feed', feedRoutes);

const mockChainableQuery = (result) => {
	const q = Promise.resolve(result);
	q.select = jest.fn().mockReturnValue(q);
	q.sort = jest.fn().mockReturnValue(q);
	q.skip = jest.fn().mockReturnValue(q);
	q.limit = jest.fn().mockReturnValue(q);
	q.populate = jest.fn().mockReturnValue(q);
	q.lean = jest.fn().mockResolvedValue(result);
	return q;
};

describe('handleBookmarkToggle per-user feedCache invalidation (Issue C4)', () => {
	let users;

	beforeEach(() => {
		jest.clearAllMocks();
		feedCache.clear();
		feedCache.resetStats();
		resetPostStore(Post);
		resetPostStore(User);

		users = {
			[aliceId]: { _id: aliceId, name: 'Alice', skillLevel: 'B Level', friends: [], bookmarkedPosts: [], savedPosts: [] },
			[bobId]: { _id: bobId, name: 'Bob', skillLevel: 'C Level', friends: [], bookmarkedPosts: [], savedPosts: [] },
		};
		installPostStore(User, Object.values(users));
		const rawUserFindById = User.findById.getMockImplementation();
		User.findById.mockImplementation((id) => mockChainableQuery(rawUserFindById(id)));
		User.find.mockImplementation((filter) => {
			const ids = filter?._id?.$in ? filter._id.$in.map(String) : Object.keys(users);
			return mockChainableQuery(ids.map((id) => users[id]).filter(Boolean));
		});

		const pubPost = {
			_id: postId,
			authorId: aliceId,
			authorName: 'Alice',
			title: 'Court Rally',
			content: 'Playing tonight',
			category: 'general',
			visibility: 'PUBLIC',
			status: 'active',
			isFlagged: false,
			pendingReview: false,
			likedBy: [],
			reactions: [],
			comments: [],
			createdAt: new Date('2026-05-01T12:00:00Z'),
		};
		installPostStore(Post, [pubPost]);

		const feedRow = {
			_id: feedItemId,
			type: 'post',
			referenceId: postId,
			authorId: aliceId,
			authorName: 'Alice',
			title: 'Court Rally',
			content: 'Playing tonight',
			visibility: 'PUBLIC',
			createdAt: new Date('2026-05-01T12:00:00Z'),
		};

		ActivityFeed.findById.mockResolvedValue(null);
		ActivityFeed.find.mockImplementation((matchStage) => {
			if (matchStage?.referenceId?.$in) {
				const allowed = new Set(matchStage.referenceId.$in.map(String));
				return mockChainableQuery(allowed.has(postId) ? [feedRow] : []);
			}
			return mockChainableQuery([feedRow]);
		});
	});

	afterEach(() => {
		resetPostStore(Post);
		resetPostStore(User);
		feedCache.clear();
	});

	it('invalidates only the bookmarking user feeds on save and unsave without clearing other users or trending_tags', async () => {
		// 1. Prime caches for Alice (latest), Bob (saved), and trending_tags
		const aliceRes1 = await request(app)
			.get('/api/feed?tab=latest')
			.set('Authorization', `Bearer ${aliceToken}`);
		expect(aliceRes1.status).toBe(200);

		const bobSaved1 = await request(app)
			.get('/api/feed?tab=saved')
			.set('Authorization', `Bearer ${bobToken}`);
		expect(bobSaved1.status).toBe(200);
		expect(bobSaved1.body.feed).toEqual([]);

		feedCache.set('trending_tags', { tags: [{ tag: 'rac', count: 3 }] }, 120);

		const aliceKey = [...feedCache.cache.keys()].find((k) => k.startsWith(`feed:${aliceId}:`));
		expect(aliceKey).toBeDefined();

		// 2. Bob saves the post -> Bob's Saved tab refreshes, Alice's cache & trending_tags stay warm
		const saveRes = await request(app)
			.put(`/api/forum/${postId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(saveRes.status).toBe(200);
		expect(saveRes.body.isBookmarked).toBe(true);

		expect(feedCache.get(aliceKey)).not.toBeNull();
		expect(feedCache.get('trending_tags')).not.toBeNull();

		const bobSaved2 = await request(app)
			.get('/api/feed?tab=saved')
			.set('Authorization', `Bearer ${bobToken}`);
		expect(bobSaved2.status).toBe(200);
		expect(bobSaved2.body.feed.map((item) => String(item.referenceId))).toEqual([postId]);

		// 3. Bob unsaves the post -> Bob's Saved tab refreshes again, Alice's cache & trending_tags stay warm
		const unsaveRes = await request(app)
			.put(`/api/forum/${postId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(unsaveRes.status).toBe(200);
		expect(unsaveRes.body.isBookmarked).toBe(false);

		expect(feedCache.get(aliceKey)).not.toBeNull();
		expect(feedCache.get('trending_tags')).not.toBeNull();

		const bobSaved3 = await request(app)
			.get('/api/feed?tab=saved')
			.set('Authorization', `Bearer ${bobToken}`);
		expect(bobSaved3.status).toBe(200);
		expect(bobSaved3.body.feed).toEqual([]);
	});
});
