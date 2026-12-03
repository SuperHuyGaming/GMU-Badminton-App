const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');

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
jest.mock('../models/Match');
jest.mock('../models/User');
jest.mock('../models/Notification');
jest.mock('../utils/pushNotifications', () => ({
	sendPushToUser: jest.fn().mockResolvedValue({ success: true, sentCount: 1 }),
	sendPushToAllUsers: jest.fn().mockResolvedValue(),
}));
jest.mock('../utils/feedCache', () => ({
	get: jest.fn().mockReturnValue(null),
	set: jest.fn().mockReturnValue('W/"etag-shares"'),
	invalidateFeed: jest.fn(),
	clear: jest.fn(),
	resetStats: jest.fn(),
	getStats: jest.fn().mockReturnValue({ hits: 0, misses: 0, invalidations: 0, size: 0 }),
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
jest.mock('../utils/aiCoach', () => ({
	chat: jest.fn().mockResolvedValue({ response: 'ok', error: false }),
	initializeGemini: jest.fn().mockReturnValue(true),
}));
jest.mock('../utils/cronJobs', () => jest.fn());
jest.mock('../services/scraper', () => ({
	getRacStatus: jest.fn().mockResolvedValue('Open'),
	getWeeklySchedule: jest.fn().mockReturnValue([]),
}));

const forumRoutes = require('../routes/forum');
const feedRoutes = require('../routes/feed');
const adminRoutes = require('../routes/admin');
const seedFeedIfEmpty = require('../utils/seedFeed');
const Post = require('../models/Post');
const ActivityFeed = require('../models/ActivityFeed');
const Match = require('../models/Match');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { analyzeContent } = require('../utils/aiModeration');
const { evaluateSpamHeuristics } = require('../utils/spamDetector');
const { JWT_SECRET } = require('../config/jwtSecret');
const { installPostStore, resetPostStore } = require('./helpers/inMemoryPostStore');

const authorId = '683000000000000000000001';
const friendId = '683000000000000000000002';
const strangerId = '683000000000000000000003';
const adminId = '683000000000000000000004';
const postId = '683000000000000000000101';
const repostId = '683000000000000000000102';
const feedId = '683000000000000000000103';
const createdRepostId = '683000000000000000000104';

const tokenFor = (id, name, role = 'user') =>
	jwt.sign({ id, userId: id, role, name }, JWT_SECRET);

const authorToken = tokenFor(authorId, 'Bot Alice');
const friendToken = tokenFor(friendId, 'Bot Bob');
const strangerToken = tokenFor(strangerId, 'Stranger Sam');
const adminToken = tokenFor(adminId, 'Club Admin', 'admin');

const roomEmitter = { emit: jest.fn() };
const exceptEmitter = { emit: jest.fn() };
const mockIo = {
	emit: jest.fn(),
	to: jest.fn().mockReturnValue(roomEmitter),
	except: jest.fn().mockReturnValue(exceptEmitter),
};

const app = express();
app.use(express.json());
app.set('io', mockIo);
app.use((req, _res, next) => {
	req.io = mockIo;
	next();
});
app.use('/api/forum', forumRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/admin', adminRoutes);

let savedNotifications = [];
let userDirectory = {};
let nextCreatedId = createdRepostId;

const makePostDoc = (overrides = {}) => {
	const doc = {
		_id: postId,
		authorId,
		authorName: 'Bot Alice',
		title: 'Public Doubles Rally',
		content: 'Anyone up for doubles at RAC?',
		category: 'general',
		visibility: 'PUBLIC',
		status: 'active',
		isFlagged: false,
		isPinned: false,
		likedBy: [],
		reactions: [],
		comments: [],
		reports: [],
		reportCount: 0,
		originalPostId: null,
		sharedThought: '',
		shareCount: 0,
		createdAt: new Date('2026-11-01T12:00:00Z'),
		...overrides,
	};
	doc.save = jest.fn().mockResolvedValue(true);
	doc.toObject = function () {
		const { save: _s, toObject: _t, ...rest } = this;
		return { ...rest };
	};
	return doc;
};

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

beforeEach(() => {
	jest.clearAllMocks();
	resetPostStore(Post);
	savedNotifications = [];
	nextCreatedId = createdRepostId;

	userDirectory = {
		[authorId]: { _id: authorId, name: 'Bot Alice', role: 'user', profilePic: 'https://cdn.example.com/alice.jpg', friends: [friendId] },
		[friendId]: { _id: friendId, name: 'Bot Bob', role: 'user', profilePic: 'https://cdn.example.com/bob.jpg', friends: [authorId] },
		[strangerId]: { _id: strangerId, name: 'Stranger Sam', role: 'user', profilePic: '', friends: [] },
		[adminId]: { _id: adminId, name: 'Club Admin', role: 'admin', profilePic: '', friends: [] },
	};

	analyzeContent.mockResolvedValue({ isFlagged: false, score: 0 });
	evaluateSpamHeuristics.mockResolvedValue({ isSpam: false, score: 0 });

	User.findById.mockImplementation((id) => {
		const base = userDirectory[String(id)] || null;
		return mockChainableQuery(base);
	});
	User.find.mockImplementation((filter) => {
		const ids = filter?._id?.$in ? filter._id.$in.map(String) : Object.keys(userDirectory);
		const matched = ids.map((id) => userDirectory[id]).filter(Boolean);
		return mockChainableQuery(matched);
	});

	Notification.mockImplementation((data) => {
		const doc = { _id: `notif-${savedNotifications.length + 1}`, read: false, ...data };
		doc.save = jest.fn().mockImplementation(async () => {
			savedNotifications.push(doc);
			return doc;
		});
		return doc;
	});

	ActivityFeed.findById.mockResolvedValue(null);
	ActivityFeed.findOneAndUpdate.mockResolvedValue({ _id: feedId });
	ActivityFeed.updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });
	ActivityFeed.deleteOne.mockResolvedValue({ deletedCount: 1 });

	Post.mockImplementation(function (data) {
		const instance = {
			...data,
			_id: nextCreatedId,
			createdAt: new Date('2026-11-02T12:00:00Z'),
			save: jest.fn().mockResolvedValue(true),
			toObject() {
				const { save: _s, toObject: _t, ...rest } = this;
				return { ...rest };
			},
		};
		return instance;
	});
	Post.find.mockImplementation(() => mockChainableQuery([]));
	Post.findByIdAndDelete.mockResolvedValue(null);
	Post.findByIdAndUpdate.mockResolvedValue(null);
});

afterEach(() => {
	resetPostStore(Post);
});

describe('Bug #1: Block reposting private, quarantined, flagged, and soft-deleted originals', () => {
	it('blocks reposting FRIENDS_ONLY (even by friend), ONLY_ME (even by author/admin), quarantined, and soft-deleted posts', async () => {
		const cases = [
			{ doc: makePostDoc({ visibility: 'FRIENDS_ONLY' }), token: friendToken, label: 'FRIENDS_ONLY by friend' },
			{ doc: makePostDoc({ visibility: 'ONLY_ME' }), token: authorToken, label: 'ONLY_ME by author' },
			{ doc: makePostDoc({ visibility: 'ONLY_ME' }), token: adminToken, label: 'ONLY_ME by admin' },
			{ doc: makePostDoc({ visibility: 'PUBLIC', status: 'quarantined', isFlagged: true }), token: friendToken, label: 'quarantined' },
			{ doc: makePostDoc({ visibility: 'PUBLIC', status: 'deleted' }), token: friendToken, label: 'soft-deleted' },
		];

		for (const { doc, token } of cases) {
			jest.clearAllMocks();
			installPostStore(Post, doc);
			const res = await request(app)
				.post('/api/forum')
				.set('Authorization', `Bearer ${token}`)
				.send({ title: 'Repost', content: 'Look at this', originalPostId: postId, visibility: 'PUBLIC' });

			expect([403, 404]).toContain(res.status);
			expect(doc.shareCount).toBe(0);
			expect(mockIo.emit).not.toHaveBeenCalledWith('postCreated', expect.anything());
		}
	});
});

describe('Bug #2: Existing reposts must not leak original content after original becomes private, quarantined, or deleted', () => {
	it('omits originalPost on GET /api/forum/:repostId for stranger when original became ONLY_ME, FRIENDS_ONLY, quarantined, or deleted', async () => {
		for (const origOverrides of [
			{ visibility: 'ONLY_ME' },
			{ visibility: 'FRIENDS_ONLY' },
			{ status: 'quarantined', isFlagged: true },
			{ status: 'deleted' },
		]) {
			const orig = makePostDoc({ _id: postId, title: 'Secret Original', content: 'Secret original body', ...origOverrides });
			const repost = makePostDoc({ _id: repostId, authorId: friendId, authorName: 'Bot Bob', originalPostId: postId, content: 'My note' });
			installPostStore(Post, [orig, repost]);
			Post.find.mockImplementation(() => mockChainableQuery([orig]));

			const res = await request(app)
				.get(`/api/forum/${repostId}`)
				.set('Authorization', `Bearer ${strangerToken}`);

			expect(res.status).toBe(200);
			expect(res.body.originalPost).toBeUndefined();
			expect(res.body.originalPostUnavailable).toBe(true);
			expect(JSON.stringify(res.body)).not.toContain('Secret original body');
		}
	});

	it('omits originalPost on GET /api/forum/user/:userId and GET /api/feed when original became ONLY_ME or quarantined', async () => {
		const orig = makePostDoc({ _id: postId, content: 'Private diary entry', visibility: 'ONLY_ME' });
		const repost = makePostDoc({ _id: repostId, authorId: friendId, authorName: 'Bot Bob', originalPostId: postId, content: 'Bob note' });

		Post.find.mockImplementation((query) => {
			if (query && query._id && query._id.$in) return mockChainableQuery([orig]);
			return mockChainableQuery([repost]);
		});

		const profileRes = await request(app)
			.get(`/api/forum/user/${friendId}`)
			.set('Authorization', `Bearer ${friendToken}`);

		expect(profileRes.status).toBe(200);
		expect(profileRes.body[0].originalPost).toBeUndefined();
		expect(JSON.stringify(profileRes.body)).not.toContain('Private diary entry');

		ActivityFeed.find.mockReturnValue(mockChainableQuery([
			{ _id: feedId, type: 'post', referenceId: repostId, authorId: friendId, authorName: 'Bot Bob', content: 'Bob note', originalPostId: postId, visibility: 'PUBLIC', createdAt: new Date() },
		]));
		const feedRes = await request(app)
			.get('/api/feed?tab=latest')
			.set('Authorization', `Bearer ${friendToken}`);

		expect(feedRes.status).toBe(200);
		expect(feedRes.body.feed[0].originalPost).toBeUndefined();
		expect(feedRes.body.feed[0].originalPostUnavailable).toBe(true);
		expect(JSON.stringify(feedRes.body)).not.toContain('Private diary entry');
	});
});

describe('Bug #3 & #11: /api/feed hydrates originalPost with authorPic, and seedFeed preserves repost fields', () => {
	it('hydrates public originalPost with authorPic on GET /api/feed?tab=latest', async () => {
		const orig = makePostDoc({ _id: postId, authorId, authorName: 'Bot Alice', title: 'Alice Title', content: 'Alice Body', visibility: 'PUBLIC' });
		Post.find.mockImplementation((query) => {
			if (query && query._id && query._id.$in) return mockChainableQuery([orig]);
			return mockChainableQuery([]);
		});
		ActivityFeed.find.mockReturnValue(mockChainableQuery([
			{ _id: feedId, type: 'post', referenceId: repostId, authorId: friendId, authorName: 'Bot Bob', content: 'Great read', originalPostId: postId, sharedThought: 'Great read', shareCount: 0, visibility: 'PUBLIC', createdAt: new Date() },
		]));

		const res = await request(app)
			.get('/api/feed?tab=latest')
			.set('Authorization', `Bearer ${strangerToken}`);

		expect(res.status).toBe(200);
		expect(res.body.feed[0].originalPost).toBeDefined();
		expect(res.body.feed[0].originalPost._id).toBe(postId);
		expect(res.body.feed[0].originalPost.authorPic).toBe('https://cdn.example.com/alice.jpg');
	});

	it('attaches originalPost.authorPic in GET /api/forum/:repostId', async () => {
		const orig = makePostDoc({ _id: postId, authorId, authorName: 'Bot Alice', visibility: 'PUBLIC' });
		const repost = makePostDoc({ _id: repostId, authorId: friendId, authorName: 'Bot Bob', originalPostId: postId });
		installPostStore(Post, [orig, repost]);
		Post.find.mockImplementation(() => mockChainableQuery([orig]));

		const res = await request(app)
			.get(`/api/forum/${repostId}`)
			.set('Authorization', `Bearer ${strangerToken}`);

		expect(res.status).toBe(200);
		expect(res.body.originalPost).toBeDefined();
		expect(res.body.originalPost.authorPic).toBe('https://cdn.example.com/alice.jpg');
	});

	it('preserves originalPostId, sharedThought, and shareCount when seedFeedIfEmpty reseeds ActivityFeed', async () => {
		ActivityFeed.countDocuments.mockResolvedValue(0);
		Post.countDocuments.mockResolvedValue(1);
		ActivityFeed.deleteMany.mockResolvedValue({ deletedCount: 0 });
		ActivityFeed.create.mockResolvedValue({});
		Post.find.mockReturnValue(mockChainableQuery([
			{
				_id: repostId,
				authorId: { _id: friendId, name: 'Bot Bob', profilePic: '', skillLevel: 'C Level' },
				title: 'Repost by Bot Bob',
				content: 'Nice rally',
				originalPostId: postId,
				sharedThought: 'Nice rally',
				shareCount: 4,
				createdAt: new Date(),
			},
		]));
		Match.find.mockReturnValue(mockChainableQuery([]));

		await seedFeedIfEmpty();

		expect(ActivityFeed.create).toHaveBeenCalledWith(
			expect.objectContaining({
				originalPostId: postId,
				sharedThought: 'Nice rally',
				shareCount: 4,
			})
		);
	});
});

describe('Bug #4 & #5: Share count sync across ActivityFeed, live sockets, quarantine, deletions, and author notification', () => {
	it('syncs ActivityFeed.shareCount, emits postUpdated for original, and notifies original author on repost', async () => {
		const orig = makePostDoc({ _id: postId, authorId, shareCount: 0 });
		installPostStore(Post, orig);
		Post.find.mockImplementation(() => mockChainableQuery([orig]));

		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ title: 'Repost by Bot Bob', content: 'Awesome post!', sharedThought: 'Awesome post!', originalPostId: postId });

		expect(res.status).toBe(201);
		expect(orig.shareCount).toBe(1);
		expect(ActivityFeed.updateOne).toHaveBeenCalledWith(
			{ type: 'post', referenceId: orig._id },
			{ $inc: { shareCount: 1 } }
		);
		expect(mockIo.emit).toHaveBeenCalledWith(
			'postUpdated',
			expect.objectContaining({ _id: orig._id, shareCount: 1 })
		);
		expect(savedNotifications).toHaveLength(1);
		expect(savedNotifications[0]).toMatchObject({
			targetUserId: authorId,
			message: expect.stringMatching(/shared|reposted/i),
		});
	});

	it('does not notify original author on self-repost', async () => {
		const orig = makePostDoc({ _id: postId, authorId, shareCount: 0 });
		installPostStore(Post, orig);
		Post.find.mockImplementation(() => mockChainableQuery([orig]));

		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${authorToken}`)
			.send({ title: 'Repost by Bot Alice', content: 'Bumping my own post', originalPostId: postId });

		expect(res.status).toBe(201);
		expect(savedNotifications).toHaveLength(0);
	});

	it('does not increment shareCount or notify original author when repost is quarantined', async () => {
		const orig = makePostDoc({ _id: postId, authorId, shareCount: 2 });
		installPostStore(Post, orig);
		analyzeContent.mockResolvedValue({ isFlagged: true, score: 9 });

		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ title: 'Repost', content: 'spammy content', originalPostId: postId });

		expect(res.status).toBe(201);
		expect(res.body.quarantined).toBe(true);
		expect(orig.shareCount).toBe(2);
		expect(ActivityFeed.updateOne).not.toHaveBeenCalledWith(
			expect.anything(),
			{ $inc: { shareCount: 1 } }
		);
		expect(savedNotifications).toHaveLength(0);
	});

	it('decrements original Post and ActivityFeed shareCount and emits postUpdated when author or admin deletes a repost', async () => {
		const orig = makePostDoc({ _id: postId, authorId, shareCount: 2 });
		const repost = makePostDoc({ _id: repostId, authorId: friendId, originalPostId: postId, shareCount: 0 });
		installPostStore(Post, [orig, repost]);
		Post.findByIdAndDelete.mockResolvedValue(repost);

		const authorDel = await request(app)
			.delete(`/api/forum/${repostId}`)
			.set('Authorization', `Bearer ${friendToken}`);

		expect(authorDel.status).toBe(200);
		expect(orig.shareCount).toBe(1);
		expect(ActivityFeed.updateOne).toHaveBeenCalledWith(
			{ type: 'post', referenceId: postId, shareCount: { $gt: 0 } },
			{ $inc: { shareCount: -1 } }
		);
		expect(mockIo.emit).toHaveBeenCalledWith(
			'postUpdated',
			expect.objectContaining({ _id: orig._id, shareCount: 1 })
		);

		jest.clearAllMocks();
		installPostStore(Post, [orig, repost]);
		Post.findByIdAndUpdate.mockResolvedValue({ ...repost, status: 'deleted' });

		const adminDel = await request(app)
			.delete(`/api/admin/posts/${repostId}`)
			.set('Authorization', `Bearer ${adminToken}`);

		expect(adminDel.status).toBe(200);
		expect(orig.shareCount).toBe(0);
		expect(ActivityFeed.updateOne).toHaveBeenCalledWith(
			{ type: 'post', referenceId: postId, shareCount: { $gt: 0 } },
			{ $inc: { shareCount: -1 } }
		);
		expect(mockIo.emit).toHaveBeenCalledWith(
			'postUpdated',
			expect.objectContaining({ _id: orig._id, shareCount: 0 })
		);
	});
});

describe('Bug #6: Invalid, missing, or ActivityFeed-ID originalPostId handling', () => {
	it('returns 400 for malformed originalPostId and 404 for missing/deleted originalPostId', async () => {
		const malformed = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ title: 'Repost', content: 'Note', originalPostId: 'not-an-object-id' });
		expect(malformed.status).toBe(400);

		Post.findById.mockResolvedValue(null);
		ActivityFeed.findById.mockResolvedValue(null);
		const missing = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ title: 'Repost', content: 'Note', originalPostId: postId });
		expect(missing.status).toBe(404);
	});

	it('resolves an ActivityFeed ID passed as originalPostId to the underlying Post', async () => {
		const orig = makePostDoc({ _id: postId, authorId, shareCount: 0 });
		installPostStore(Post, orig);
		ActivityFeed.findById.mockResolvedValue({ _id: feedId, type: 'post', referenceId: postId });
		Post.find.mockImplementation(() => mockChainableQuery([orig]));

		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ title: 'Repost', content: 'Via feed id', originalPostId: feedId });

		expect(res.status).toBe(201);
		expect(String(res.body.originalPostId)).toBe(postId);
		expect(orig.shareCount).toBe(1);
	});
});

describe('Bug #8: Reposting a repost unwraps to the root original post', () => {
	it('unwraps repost-of-a-repost to reference and increment the root original post', async () => {
		const root = makePostDoc({ _id: postId, authorId, shareCount: 1 });
		const firstRepost = makePostDoc({ _id: repostId, authorId: friendId, originalPostId: postId, shareCount: 0 });
		installPostStore(Post, [root, firstRepost]);
		Post.find.mockImplementation(() => mockChainableQuery([root]));

		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ title: 'Repost', content: 'Passing it along', originalPostId: repostId });

		expect(res.status).toBe(201);
		expect(String(res.body.originalPostId)).toBe(postId);
		expect(root.shareCount).toBe(2);
		expect(firstRepost.shareCount).toBe(0);
	});
});

describe('Bug #9 (server): GET /api/forum/share/:postId works under Helmet CSP and comma-separated FRONTEND_URL', () => {
	it('uses meta refresh (no inline script blocked by Helmet CSP) and splits comma-separated FRONTEND_URL', async () => {
		const prevFrontendUrl = process.env.FRONTEND_URL;
		process.env.FRONTEND_URL = 'https://primary.example.com/, https://secondary.example.com/';
		try {
			const securedApp = express();
			securedApp.use(helmet());
			securedApp.use('/api/forum', forumRoutes);
			installPostStore(Post, makePostDoc({ _id: postId, visibility: 'PUBLIC' }));

			const res = await request(securedApp).get(`/api/forum/share/${postId}`);
			expect(res.status).toBe(200);
			expect(res.text).toMatch(/<meta\s+http-equiv="refresh"\s+content="0;url=https:\/\/primary\.example\.com\/post\/683000000000000000000101"/i);
			expect(res.text).not.toMatch(/<script>/i);
			expect(res.text).not.toContain('secondary.example.com');
		} finally {
			if (prevFrontendUrl === undefined) delete process.env.FRONTEND_URL;
			else process.env.FRONTEND_URL = prevFrontendUrl;
		}
	});
});

describe('Share links without FRONTEND_URL', () => {
	it('send people to the production site at gmubadmintonschedule.bentruong.dev, not a dead onrender.com address', async () => {
		const prevFrontendUrl = process.env.FRONTEND_URL;
		delete process.env.FRONTEND_URL;
		try {
			const app = express();
			app.use('/api/forum', forumRoutes);
			installPostStore(Post, makePostDoc({ _id: postId, visibility: 'PUBLIC' }));

			const res = await request(app).get(`/api/forum/share/${postId}`);
			expect(res.status).toBe(200);
			expect(res.text).toContain('url=https://gmubadmintonschedule.bentruong.dev/post/683000000000000000000101');
			expect(res.text).not.toContain('gmu-badminton-app.onrender.com');
		} finally {
			if (prevFrontendUrl !== undefined) process.env.FRONTEND_URL = prevFrontendUrl;
		}
	});
});
