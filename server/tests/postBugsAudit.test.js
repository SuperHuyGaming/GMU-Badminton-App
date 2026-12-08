const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');

const forumRoutes = require('../routes/forum');
const feedRoutes = require('../routes/feed');
const adminRoutes = require('../routes/admin');
const searchRoutes = require('../routes/search');
const seedFeedIfEmpty = require('../utils/seedFeed');
const Post = require('../models/Post');
const ActivityFeed = require('../models/ActivityFeed');
const Match = require('../models/Match');
const User = require('../models/User');
const feedCache = require('../utils/feedCache');
const aiModeration = require('../utils/aiModeration');
const { installPostStore, resetPostStore } = require('./helpers/inMemoryPostStore');
const { JWT_SECRET } = require('../config/jwtSecret');

jest.mock('axios');
jest.mock('../models/Post');
jest.mock('../models/ActivityFeed');
jest.mock('../models/User');
jest.mock('../models/Notification');
jest.mock('../utils/pushNotifications', () => ({
	sendPushToUser: jest.fn().mockResolvedValue({ success: true, sentCount: 1 }),
	sendPushToAllUsers: jest.fn().mockResolvedValue()
}));
jest.mock('../utils/feedCache', () => ({
	get: jest.fn().mockReturnValue(null),
	set: jest.fn().mockReturnValue('W/"etag-audit"'),
	invalidateFeed: jest.fn(),
	clear: jest.fn(),
	resetStats: jest.fn(),
	getStats: jest.fn().mockReturnValue({ hits: 0, misses: 0, invalidations: 0, size: 0 })
}));
jest.mock('../utils/kafkaProducer', () => ({ publishEvent: jest.fn().mockResolvedValue() }));
jest.mock('../utils/aiModeration', () => ({
	analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false, score: 0 }),
}));
jest.mock('../utils/spamDetector', () => ({
	evaluateSpamHeuristics: jest.fn().mockResolvedValue({ isSpam: false, score: 0 }),
}));

const hostId = '680000000000000000000001';
const friendId = '680000000000000000000002';
const strangerId = '680000000000000000000003';
const adminId = '680000000000000000000009';
const postId = '680000000000000000000101';

const tokenFor = (id, role = 'user', name = `User ${id.slice(-2)}`) =>
	jwt.sign({ id, userId: id, role, name }, JWT_SECRET);

const hostToken = tokenFor(hostId, 'user', 'Host');
const friendToken = tokenFor(friendId, 'user', 'Friend');
const strangerToken = tokenFor(strangerId, 'user', 'Stranger');
const adminToken = tokenFor(adminId, 'admin', 'Admin');

const roomEmitter = { emit: jest.fn() };
const exceptEmitter = { emit: jest.fn() };
const mockIo = {
	emit: jest.fn(),
	to: jest.fn().mockReturnValue(roomEmitter),
	except: jest.fn().mockReturnValue(exceptEmitter)
};

const app = express();
app.use(express.json());
app.set('io', mockIo);
app.use((req, res, next) => { req.io = mockIo; next(); });
app.use('/api/forum', forumRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/search', searchRoutes);

let friendsByUser = {};

const editable = (post) => {
	post.save = jest.fn().mockResolvedValue(true);
	post.toObject = function () { const { save, toObject, ...rest } = this; return { ...rest }; };
	return post;
};

beforeEach(() => {
	jest.clearAllMocks();
	friendsByUser = { [hostId]: [friendId], [friendId]: [hostId] };
	aiModeration.analyzeContent.mockResolvedValue({ isFlagged: false, score: 0 });
	User.findById.mockImplementation((id) => ({
		select: jest.fn().mockReturnValue({
			lean: jest.fn().mockResolvedValue({
				_id: id,
				name: `User ${String(id).slice(-2)}`,
				profilePic: '',
				skillLevel: 'Intermediate',
				friends: friendsByUser[String(id)] || [],
				savedPosts: [],
				bookmarkedPosts: []
			})
		})
	}));
	User.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) });
	ActivityFeed.findOneAndUpdate.mockResolvedValue(null);
	ActivityFeed.updateOne.mockResolvedValue({ modifiedCount: 1 });
	ActivityFeed.deleteOne.mockResolvedValue({ deletedCount: 1 });
	ActivityFeed.findById.mockResolvedValue(null);
});

afterEach(() => resetPostStore(Post));

describe('1. GET /api/forum/share/:postId privacy & moderation enforcement', () => {
	it('returns 404 for ONLY_ME, FRIENDS_ONLY, quarantined, and deleted posts instead of leaking content', async () => {
		for (const badPost of [
			{ _id: postId, authorName: 'Alice', content: 'Top secret diary', visibility: 'ONLY_ME' },
			{ _id: postId, authorName: 'Alice', content: 'Friends only secret', visibility: 'FRIENDS_ONLY' },
			{ _id: postId, authorName: 'Alice', content: 'Quarantined spam', visibility: 'PUBLIC', status: 'quarantined', isFlagged: true },
			{ _id: postId, authorName: 'Alice', content: 'Deleted post text', visibility: 'PUBLIC', status: 'deleted' },
		]) {
			Post.findById.mockResolvedValueOnce(badPost);
			const res = await request(app).get(`/api/forum/share/${postId}`);
			expect(res.status).toBe(404);
			expect(res.text).not.toContain(badPost.content);
		}
	});
});

describe('2. GET /api/search post privacy & moderation filtering', () => {
	const searchPayload = {
		results: [
			{ _id: '680000000000000000000201', _index: 'posts', title: 'Public Match', content: 'Open game', authorId: hostId, visibility: 'PUBLIC', status: 'active' },
			{ _id: '680000000000000000000202', _index: 'posts', title: 'Friends Match', content: 'Friends only', authorId: hostId, visibility: 'FRIENDS_ONLY', status: 'active' },
			{ _id: '680000000000000000000203', _index: 'posts', title: 'Private Note', content: 'Only me', authorId: hostId, visibility: 'ONLY_ME', status: 'active' },
			{ _id: '680000000000000000000204', _index: 'posts', title: 'Spam Post', content: 'Flagged', authorId: hostId, visibility: 'PUBLIC', status: 'quarantined', isFlagged: true },
			{ _id: '680000000000000000000205', _index: 'posts', title: 'Removed Post', content: 'Deleted', authorId: hostId, visibility: 'PUBLIC', status: 'deleted' },
		],
		total: 5
	};

	it('hides ONLY_ME, FRIENDS_ONLY, quarantined, and deleted posts from unauthenticated and non-friend searchers', async () => {
		axios.get.mockResolvedValue({ data: JSON.parse(JSON.stringify(searchPayload)) });
		const resAnon = await request(app).get('/api/search?q=Match&type=post');
		expect(resAnon.status).toBe(200);
		expect(resAnon.body.results.map(r => r._id)).toEqual(['680000000000000000000201']);

		axios.get.mockResolvedValue({ data: JSON.parse(JSON.stringify(searchPayload)) });
		const resStranger = await request(app)
			.get('/api/search?q=Match&type=post')
			.set('Authorization', `Bearer ${strangerToken}`);
		expect(resStranger.status).toBe(200);
		expect(resStranger.body.results.map(r => r._id)).toEqual(['680000000000000000000201']);
	});

	it('shows FRIENDS_ONLY posts to friends and ONLY_ME posts only to the author', async () => {
		axios.get.mockResolvedValue({ data: JSON.parse(JSON.stringify(searchPayload)) });
		const resFriend = await request(app)
			.get('/api/search?q=Match&type=post')
			.set('Authorization', `Bearer ${friendToken}`);
		expect(resFriend.status).toBe(200);
		expect(resFriend.body.results.map(r => r._id)).toEqual([
			'680000000000000000000201',
			'680000000000000000000202'
		]);

		axios.get.mockResolvedValue({ data: JSON.parse(JSON.stringify(searchPayload)) });
		const resAuthor = await request(app)
			.get('/api/search?q=Match&type=post')
			.set('Authorization', `Bearer ${hostToken}`);
		expect(resAuthor.status).toBe(200);
		expect(resAuthor.body.results.map(r => r._id)).toEqual([
			'680000000000000000000201',
			'680000000000000000000202',
			'680000000000000000000203'
		]);
	});
});

describe('3. Visibility narrowing FRIENDS_ONLY -> ONLY_ME live socket removal', () => {
	it('emits postDeleted to everyone except the author when a FRIENDS_ONLY post is switched to ONLY_ME', async () => {
		const post = editable({
			_id: postId,
			authorId: hostId,
			authorName: 'Host',
			title: 'Friends rally',
			content: 'Friends only body',
			category: 'general',
			visibility: 'FRIENDS_ONLY'
		});
		installPostStore(Post, post);

		const res = await request(app)
			.put(`/api/forum/${postId}`)
			.set('Authorization', `Bearer ${hostToken}`)
			.send({ title: 'Friends rally', content: 'Friends only body', visibility: 'ONLY_ME' });

		expect(res.status).toBe(200);
		expect(mockIo.except).toHaveBeenCalledWith([hostId]);
		expect(exceptEmitter.emit).toHaveBeenCalledWith('postDeleted', postId);
	});
});

describe('4. Admin moderation routes socket privacy & cache invalidation', () => {
	it('does not broadcast ONLY_ME or FRIENDS_ONLY posts globally when approved via /api/admin/flagged/:id/approve', async () => {
		const privateFlagged = editable({
			_id: postId,
			authorId: hostId,
			title: 'Private flagged note',
			content: 'Sensitive content',
			visibility: 'ONLY_ME',
			status: 'quarantined',
			isFlagged: true,
			reportCount: 3,
			reports: []
		});
		Post.findById.mockResolvedValue(privateFlagged);

		const res = await request(app)
			.put(`/api/admin/flagged/${postId}/approve`)
			.set('Authorization', `Bearer ${adminToken}`);

		expect(res.status).toBe(200);
		expect(mockIo.emit).not.toHaveBeenCalledWith('postCreated', expect.anything());
		expect(mockIo.to).toHaveBeenCalledWith([hostId]);
		expect(roomEmitter.emit).toHaveBeenCalledWith('postCreated', expect.objectContaining({ _id: postId }));
		expect(feedCache.invalidateFeed).toHaveBeenCalled();
	});

	it('invalidates feedCache when an admin deletes a post via DELETE /api/admin/posts/:id', async () => {
		Post.findByIdAndUpdate.mockResolvedValue({ _id: postId, status: 'deleted' });

		const res = await request(app)
			.delete(`/api/admin/posts/${postId}`)
			.set('Authorization', `Bearer ${adminToken}`);

		expect(res.status).toBe(200);
		expect(feedCache.invalidateFeed).toHaveBeenCalled();
	});
});

describe('5. Accept challenge date validation and moderation guard', () => {
	it('accepts a challenge post whose targetDate is "General" without failing Match validation (no Invalid Date)', async () => {
		const post = {
			_id: postId,
			authorId: hostId,
			authorName: 'Host',
			category: 'challenge_match',
			visibility: 'PUBLIC',
			targetDate: 'General',
			challengeMatch: {
				matchType: 'Singles',
				gameFormat: 'Best of 3 to 21',
				matchStatus: 'open',
				challengerTeam: [{ userId: hostId, userName: 'Host' }],
				acceptedBy: [],
				linkedMatchId: ''
			}
		};
		installPostStore(Post, post);

		const saveSpy = jest.spyOn(Match.prototype, 'save').mockImplementation(async function () {
			const validationErr = this.validateSync();
			if (validationErr) throw validationErr;
			return this;
		});

		try {
			const res = await request(app)
				.put(`/api/forum/${postId}/accept-challenge`)
				.set('Authorization', `Bearer ${strangerToken}`)
				.send({});

			expect(res.status).toBe(200);
			expect(post.challengeMatch.matchStatus).toBe('accepted');
			expect(saveSpy).toHaveBeenCalledTimes(1);
			const savedMatch = saveSpy.mock.instances[0];
			expect(Number.isNaN(savedMatch.scheduledAt.getTime())).toBe(false);
			expect(savedMatch.scheduledAt.getFullYear()).toBeGreaterThanOrEqual(2025);
		} finally {
			saveSpy.mockRestore();
		}
	});

	it('blocks accepting a quarantined or deleted challenge post with 403', async () => {
		const post = {
			_id: postId,
			authorId: hostId,
			authorName: 'Host',
			category: 'challenge_match',
			visibility: 'PUBLIC',
			status: 'quarantined',
			isFlagged: true,
			challengeMatch: { matchStatus: 'open', challengerTeam: [{ userId: hostId }], acceptedBy: [] }
		};
		installPostStore(Post, post);

		const res = await request(app)
			.put(`/api/forum/${postId}/accept-challenge`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({});

		expect(res.status).toBe(403);
		expect(post.challengeMatch.matchStatus).toBe('open');
	});
});

describe('6. Flagged edit quarantine consistency and GET /:postId hiding', () => {
	it('sets status="quarantined" when an edit is flagged and hides isFlagged posts from GET /api/forum/:postId', async () => {
		const post = editable({
			_id: postId,
			authorId: hostId,
			authorName: 'Host',
			title: 'Clean title',
			content: 'Clean body',
			status: 'active',
			isFlagged: false,
			visibility: 'PUBLIC'
		});
		installPostStore(Post, post);
		aiModeration.analyzeContent.mockResolvedValueOnce({ isFlagged: true, score: 0.95 });

		const editRes = await request(app)
			.put(`/api/forum/${postId}`)
			.set('Authorization', `Bearer ${hostToken}`)
			.send({ title: 'Spam title', content: 'Buy spam crypto now' });

		expect(editRes.status).toBe(200);
		expect(editRes.body.quarantined).toBe(true);
		expect(post.isFlagged).toBe(true);
		expect(post.status).toBe('quarantined');
		expect(feedCache.invalidateFeed).toHaveBeenCalled();

		// Even if a legacy post has isFlagged: true with status: 'active', GET /:postId must return 404
		Post.findById.mockReturnValueOnce({
			lean: jest.fn().mockResolvedValue({
				_id: postId,
				authorId: hostId,
				title: 'Flagged',
				content: 'Flagged body',
				status: 'active',
				isFlagged: true,
				visibility: 'PUBLIC'
			})
		});
		const getRes = await request(app).get(`/api/forum/${postId}`);
		expect(getRes.status).toBe(404);
	});
});

describe('7. seedFeedIfEmpty() privacy and moderation preservation', () => {
	it('excludes deleted/quarantined posts and preserves visibility and special fields when reseeding ActivityFeed', async () => {
		ActivityFeed.countDocuments = jest.fn().mockResolvedValue(0);
		Post.countDocuments = jest.fn().mockResolvedValue(2);
		ActivityFeed.deleteMany = jest.fn().mockResolvedValue({});
		ActivityFeed.create = jest.fn().mockResolvedValue({});

		let capturedFindFilter = null;
		Post.find.mockImplementation((filter) => {
			capturedFindFilter = filter;
			return {
				populate: jest.fn().mockReturnValue({
					lean: jest.fn().mockResolvedValue([
						{
							_id: postId,
							authorId: hostId,
							authorName: 'Host',
							title: 'Private Note',
							content: 'Only me',
							visibility: 'ONLY_ME',
							category: 'qa_forum',
							isPinned: true,
							createdAt: new Date()
						}
					])
				})
			};
		});
		const MatchModel = require('../models/Match');
		const origMatchFind = MatchModel.find;
		MatchModel.find = jest.fn().mockReturnValue({
			populate: jest.fn().mockReturnValue({
				populate: jest.fn().mockReturnValue({
					populate: jest.fn().mockReturnValue({
						lean: jest.fn().mockResolvedValue([])
					})
				})
			})
		});

		try {
			await seedFeedIfEmpty();
			expect(capturedFindFilter.status).toEqual({ $nin: ['quarantined', 'deleted'] });
			expect(ActivityFeed.create).toHaveBeenCalledWith(expect.objectContaining({
				referenceId: postId,
				visibility: 'ONLY_ME',
				category: 'qa_forum',
				isPinned: true
			}));
		} finally {
			MatchModel.find = origMatchFind;
		}
	});
});

describe('8. Trending tags exclude non-public posts', () => {
	it('filters trending-tags aggregation to PUBLIC (or legacy unset visibility) posts on both /api/forum and /api/feed', async () => {
		Post.aggregate = jest.fn().mockResolvedValue([
			{ tag: 'rac', count: 5 },
			{ tag: 'doubles', count: 4 },
			{ tag: 'tournament', count: 3 }
		]);
		ActivityFeed.aggregate = jest.fn().mockResolvedValue([
			{ tag: 'rac', count: 5 },
			{ tag: 'doubles', count: 4 },
			{ tag: 'tournament', count: 3 }
		]);

		const forumRes = await request(app).get('/api/forum/trending-tags');
		expect(forumRes.status).toBe(200);
		const forumMatch = Post.aggregate.mock.calls[0][0][0].$match;
		expect(forumMatch.$or).toEqual([
			{ visibility: 'PUBLIC' },
			{ visibility: { $exists: false } }
		]);

		const feedRes = await request(app).get('/api/feed/trending-tags');
		expect(feedRes.status).toBe(200);
		const feedMatch = ActivityFeed.aggregate.mock.calls[0][0][0].$match;
		expect(feedMatch.$or).toEqual([
			{ visibility: 'PUBLIC' },
			{ visibility: { $exists: false } }
		]);
	});
});

describe('9. Special post type initialization & gear price validation on POST /api/forum', () => {
	let savedInstance;
	beforeEach(() => {
		savedInstance = null;
		Post.mockImplementation(function (data) {
			Object.assign(this, data);
			this._id = postId;
			this.createdAt = new Date();
			this.save = jest.fn().mockImplementation(async () => {
				savedInstance = this;
				return this;
			});
			this.toObject = jest.fn().mockImplementation(() => ({ ...this }));
		});
	});

	it('initializes challengeMatch with challengerTeam and isEnabled=true when category is challenge_match without nested body', async () => {
		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${hostToken}`)
			.send({ title: '1v1 me', content: 'Singles at RAC', category: 'challenge_match' });

		expect(res.status).toBe(201);
		expect(savedInstance.challengeMatch).toBeDefined();
		expect(savedInstance.challengeMatch.isEnabled).toBe(true);
		expect(savedInstance.challengeMatch.matchStatus).toBe('open');
		expect(savedInstance.challengeMatch.challengerTeam).toEqual([
			expect.objectContaining({ userId: hostId, userName: 'Host' })
		]);
	});

	it('initializes qaDetails with isEnabled=true when category is qa_forum without nested body', async () => {
		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${hostToken}`)
			.send({ title: 'String tension?', content: 'What tension for BG80?', category: 'qa_forum' });

		expect(res.status).toBe(201);
		expect(savedInstance.qaDetails).toBeDefined();
		expect(savedInstance.qaDetails.isEnabled).toBe(true);
		expect(savedInstance.qaDetails.isResolved).toBe(false);
	});

	it('clamps negative gearDetails.price to 0', async () => {
		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${hostToken}`)
			.send({
				title: 'Racket sale',
				content: 'Astrox 100ZZ',
				category: 'gear_exchange',
				gearDetails: { gearType: 'Racket', brand: 'Yonex', price: -120, isEnabled: true }
			});

		expect(res.status).toBe(201);
		expect(savedInstance.gearDetails.price).toBe(0);
	});
});

describe('10. POST /api/forum/:postId/report privacy enforcement & details persistence', () => {
	it('returns 404 when a non-friend attempts to report a FRIENDS_ONLY or ONLY_ME post', async () => {
		const privatePost = editable({
			_id: postId,
			authorId: hostId,
			visibility: 'ONLY_ME',
			reports: [],
			reportCount: 0,
			status: 'active'
		});
		Post.findById.mockResolvedValue(privatePost);

		const res = await request(app)
			.post(`/api/forum/${postId}/report`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ reason: 'Spam', details: 'Probing private post' });

		expect(res.status).toBe(404);
		expect(privatePost.reports).toHaveLength(0);
	});

	it('persists sanitized details when reporting a visible post', async () => {
		const publicPost = editable({
			_id: postId,
			authorId: hostId,
			visibility: 'PUBLIC',
			reports: [],
			reportCount: 0,
			status: 'active'
		});
		Post.findById.mockResolvedValue(publicPost);

		const res = await request(app)
			.post(`/api/forum/${postId}/report`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ reason: 'spam_advertising', details: 'Repeated commercial link' });

		expect(res.status).toBe(200);
		expect(publicPost.reports[0].details).toBe('Repeated commercial link');
	});
});

describe('11. POST /api/forum image URL protocol sanitization', () => {
	it('strips javascript: and data: URLs from imageUrl and imageUrls', async () => {
		let savedInstance = null;
		Post.mockImplementation(function (data) {
			Object.assign(this, data);
			this._id = postId;
			this.createdAt = new Date();
			this.save = jest.fn().mockImplementation(async () => {
				savedInstance = this;
				return this;
			});
			this.toObject = jest.fn().mockImplementation(() => ({ ...this }));
		});

		const res = await request(app)
			.post('/api/forum')
			.set('Authorization', `Bearer ${hostToken}`)
			.send({
				title: 'Image XSS check',
				content: 'Testing image URLs',
				imageUrl: 'javascript:alert(1)',
				imageUrls: ['javascript:alert(2)', 'https://res.cloudinary.com/demo/image/upload/v1/ok.jpg', 'data:text/html,<script>alert(3)</script>']
			});

		expect(res.status).toBe(201);
		expect(savedInstance.imageUrl).toBe('');
		expect(savedInstance.imageUrls).toEqual(['https://res.cloudinary.com/demo/image/upload/v1/ok.jpg']);
	});
});

describe('12. GET /api/feed?tab=latest cursor pagination with pinned posts', () => {
	it('excludes pinned posts on page 2 when paginating past an unpinned cursor document', async () => {
		const cursorId = '680000000000000000000301';
		const cursorDoc = {
			_id: cursorId,
			isPinned: false,
			createdAt: new Date('2026-11-10T12:00:00Z')
		};
		ActivityFeed.findById.mockResolvedValue(cursorDoc);

		let capturedFilter = null;
		ActivityFeed.find = jest.fn().mockImplementation((filter) => {
			capturedFilter = filter;
			return {
				sort: jest.fn().mockReturnValue({
					limit: jest.fn().mockReturnValue({
						lean: jest.fn().mockResolvedValue([])
					})
				})
			};
		});

		const res = await request(app)
			.get(`/api/feed?tab=latest&cursor=${cursorId}`)
			.set('Authorization', `Bearer ${hostToken}`);

		expect(res.status).toBe(200);
		// Must exclude isPinned: true so an old pinned post (createdAt < cursorDoc.createdAt) is not duplicated on page 2
		const filterJson = JSON.stringify(capturedFilter);
		expect(filterJson).toContain('"isPinned":{"$ne":true}');
	});
});
