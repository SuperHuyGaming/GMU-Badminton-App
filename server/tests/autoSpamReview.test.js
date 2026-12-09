const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const sift = require('sift');

jest.mock('natural', () => ({
	BayesClassifier: jest.fn().mockImplementation(() => ({
		addDocument: jest.fn(),
		train: jest.fn(),
		classify: jest.fn((text) => {
			if (text.includes('free money')) return 'spam';
			return 'ham';
		}),
	})),
}));
jest.mock('../models/Post');
jest.mock('../models/User');
jest.mock('../models/ActivityFeed');
jest.mock('../models/Notification');
jest.mock('../utils/kafkaProducer', () => ({
	publishEvent: jest.fn().mockResolvedValue(),
	publishEventInBackground: jest.fn(),
}));
jest.mock('../utils/pushNotifications', () => ({
	sendPushToUser: jest.fn().mockResolvedValue({ success: true, sentCount: 0 }),
	sendPushToAllUsers: jest.fn().mockResolvedValue(),
}));

const { analyzeContent } = require('../utils/aiModeration');
const { evaluateSpamHeuristics, resetSpamDetectorState } = require('../utils/spamDetector');
const forumRoutes = require('../routes/forum');
const adminRoutes = require('../routes/admin');
const Post = require('../models/Post');
const User = require('../models/User');
const ActivityFeed = require('../models/ActivityFeed');
const Notification = require('../models/Notification');
const feedCache = require('../utils/feedCache');

const JWT_SECRET = process.env.JWT_SECRET || 'gmu_badminton_super_secret_key_2026';
const user1Id = '661000000000000000000001';
const user2Id = '661000000000000000000002';
const botNamedUserId = '661000000000000000000003';
const adminId = '661000000000000000000099';

const tokenUser1 = jwt.sign({ id: user1Id, userId: user1Id, role: 'user', name: 'Nolan Nguyen' }, JWT_SECRET);
const tokenUser2 = jwt.sign({ id: user2Id, userId: user2Id, role: 'user', name: 'Chloe Tran' }, JWT_SECRET);
const tokenBotNamed = jwt.sign({ id: botNamedUserId, userId: botNamedUserId, role: 'user', name: 'Bot Alice' }, JWT_SECRET);
const tokenAdmin = jwt.sign({ id: adminId, userId: adminId, role: 'admin', name: 'Admin User' }, JWT_SECRET);

const app = express();
app.use(express.json());

const mockIo = {
	emit: jest.fn(),
	to: jest.fn().mockReturnThis(),
};
app.set('io', mockIo);
app.use((req, _res, next) => {
	req.io = mockIo;
	next();
});
app.use('/api/forum', forumRoutes);
app.use('/api/admin', adminRoutes);

let postStore = [];
let nextIdCounter = 1;
const makeObjectId = () => `66100000000000000000${String(nextIdCounter++).padStart(4, '0')}`;

const makeSubdocArray = (items = []) => {
	const arr = [];
	const wrap = (item) => {
		const doc = { _id: item._id || makeObjectId(), ...item };
		if (Array.isArray(doc.replies)) {
			doc.replies = makeSubdocArray(doc.replies);
		} else {
			doc.replies = makeSubdocArray([]);
		}
		return doc;
	};
	items.forEach((it) => arr.push(wrap(it)));
	const origPush = arr.push.bind(arr);
	arr.push = (...newItems) => origPush(...newItems.map(wrap));
	arr.id = (targetId) => arr.find((item) => item && String(item._id) === String(targetId)) || null;
	return arr;
};

const plainClone = (doc) => ({
	...doc,
	comments: Array.isArray(doc.comments)
		? doc.comments.map((c) => ({
				...c,
				replies: Array.isArray(c.replies) ? c.replies.map((r) => ({ ...r })) : [],
			}))
		: [],
});

const wrapPostDoc = (raw) => {
	const doc = {
		_id: raw._id || makeObjectId(),
		status: 'active',
		isFlagged: false,
		visibility: 'PUBLIC',
		reports: [],
		reportCount: 0,
		likedBy: [],
		reactions: [],
		createdAt: new Date(),
		timestamp: new Date(),
		...raw,
		comments: makeSubdocArray(raw.comments || []),
	};
	doc.save = jest.fn().mockImplementation(async () => {
		const idx = postStore.findIndex((p) => String(p._id) === String(doc._id));
		if (idx >= 0) postStore[idx] = doc;
		else postStore.push(doc);
		return doc;
	});
	doc.toObject = jest.fn().mockImplementation(() => plainClone(doc));
	return doc;
};

const wireMocks = () => {
	Post.mockImplementation((data) => wrapPostDoc(data));

	Post.findById.mockImplementation((id) => {
		const found = postStore.find((p) => String(p._id) === String(id)) || null;
		const query = Promise.resolve(found);
		query.lean = jest.fn().mockResolvedValue(found ? plainClone(found) : null);
		query.select = jest.fn().mockReturnValue(query);
		return query;
	});

	Post.find.mockImplementation((filter = {}) => {
		const matcher = sift(filter);
		const matched = () => postStore.map(plainClone).filter(matcher);
		const chain = {
			populate: jest.fn().mockReturnThis(),
			select: jest.fn().mockReturnThis(),
			sort: jest.fn().mockImplementation(() => {
				const arr = matched();
				const p = Promise.resolve(arr);
				p.skip = jest.fn().mockReturnValue(p);
				p.limit = jest.fn().mockReturnValue(p);
				p.lean = jest.fn().mockResolvedValue(arr);
				return p;
			}),
			skip: jest.fn().mockReturnThis(),
			limit: jest.fn().mockReturnThis(),
			lean: jest.fn().mockImplementation(async () => matched()),
		};
		return chain;
	});

	User.find.mockReturnValue({
		select: jest.fn().mockReturnValue({
			lean: jest.fn().mockResolvedValue([]),
		}),
	});
	User.findById.mockReturnValue({
		select: jest.fn().mockReturnValue({
			lean: jest.fn().mockResolvedValue(null),
		}),
	});
	ActivityFeed.findOneAndUpdate.mockImplementation(async (_filter, update) => ({
		_id: makeObjectId(),
		...update,
	}));
	ActivityFeed.findById.mockReturnValue({
		lean: jest.fn().mockResolvedValue(null),
	});
	ActivityFeed.updateOne.mockResolvedValue({ acknowledged: true });
	Notification.mockImplementation((data) => ({
		...data,
		save: jest.fn().mockResolvedValue(true),
	}));
};

describe('Auto Spam Review (classifyText integration in forum routes)', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		resetSpamDetectorState();
		feedCache.clear();
		postStore = [];
		nextIdCounter = 1;
		wireMocks();
	});

	describe('1. New crypto spam post passing legacy checks', () => {
		it('quarantines a crypto-pattern post, hides it from public feed, does not broadcast, and exposes spamReasons in GET /api/admin/flagged', async () => {
			const title = 'Quick Solana update';
			const content = 'Sharing Ethereum and Solana trading signals for guaranteed profits this week.';

			// Confirm the legacy checks alone would have let this post through
			const legacyAi = await analyzeContent(`${title} ${content}`);
			expect(legacyAi.isFlagged).toBe(false);
			const legacyHeuristics = await evaluateSpamHeuristics({ userId: user1Id, title, content });
			expect(legacyHeuristics.isSpam).toBe(false);
			resetSpamDetectorState();

			const res = await request(app)
				.post('/api/forum')
				.set('Authorization', `Bearer ${tokenUser1}`)
				.send({ title, content, targetDate: 'General' });

			expect(res.statusCode).toBe(201);
			expect(res.body.message).toContain('submitted for review');
			expect(res.body.quarantined).toBe(true);
			expect(res.body.pendingReview).toBe(true);

			expect(postStore).toHaveLength(1);
			expect(postStore[0].status).toBe('quarantined');
			expect(postStore[0].isFlagged).toBe(true);
			expect(postStore[0].spamReasons).toEqual(expect.arrayContaining(['crypto-spam']));

			// ActivityFeed entry flagged pendingReview
			expect(ActivityFeed.findOneAndUpdate).toHaveBeenCalledWith(
				expect.any(Object),
				expect.objectContaining({ pendingReview: true }),
				expect.any(Object),
			);

			// No socket broadcast for quarantined posts
			expect(mockIo.emit).not.toHaveBeenCalled();
			expect(mockIo.to).not.toHaveBeenCalled();

			// Excluded from public feed
			const feedRes = await request(app).get('/api/forum');
			expect(feedRes.statusCode).toBe(200);
			expect(feedRes.body).toHaveLength(0);

			// Appears in admin moderation queue with reasons
			const flaggedRes = await request(app)
				.get('/api/admin/flagged')
				.set('Authorization', `Bearer ${tokenAdmin}`);
			expect(flaggedRes.statusCode).toBe(200);
			expect(flaggedRes.body.items).toHaveLength(1);
			expect(flaggedRes.body.items[0]._id).toBe(postStore[0]._id);
			expect(flaggedRes.body.items[0].spamReasons).toEqual(expect.arrayContaining(['crypto-spam']));
		});
	});

	describe('2. Comments and replies matching spamRules', () => {
		it('flags/blocks a crypto-spam comment and keeps it hidden from normal viewers', async () => {
			const cleanPost = wrapPostDoc({
				title: 'Friday doubles',
				content: 'Anyone up for doubles at the RAC?',
				authorId: user1Id,
				authorName: 'Nolan Nguyen',
				comments: [],
			});
			postStore.push(cleanPost);

			const spamComment = 'Check out my Solana trading signals for guaranteed profits!';
			expect((await analyzeContent(spamComment)).isFlagged).toBe(false);

			const res = await request(app)
				.post(`/api/forum/${cleanPost._id}/comments`)
				.set('Authorization', `Bearer ${tokenUser2}`)
				.send({ content: spamComment });

			expect(res.statusCode).toBe(400);
			expect(res.body.message).toMatch(/Comment rejected/i);
			expect(mockIo.emit).not.toHaveBeenCalled();

			// Hidden from normal viewers
			const commentsRes = await request(app).get(`/api/forum/${cleanPost._id}/comments`);
			expect(commentsRes.statusCode).toBe(200);
			expect(commentsRes.body.comments).toEqual([]);
		});

		it('does not refuse an ordinary comment just for strong words or several links (only crypto spam is refused)', async () => {
			const cleanPost = wrapPostDoc({
				title: 'Spring tournaments',
				content: 'Who is signing up?',
				authorId: user1Id,
				authorName: 'Nolan Nguyen',
				comments: [],
			});
			postStore.push(cleanPost);

			// Matches the review-only rules (NSFW word list, 3+ outside links) but is a normal comment.
			const comment =
				'That sexy smash yesterday! Sign-ups: https://www.tournamentsoftware.com/a https://www.tournamentsoftware.com/b https://www.usabadminton.org/events';
			const res = await request(app)
				.post(`/api/forum/${cleanPost._id}/comments`)
				.set('Authorization', `Bearer ${tokenUser2}`)
				.send({ content: comment });

			expect(res.statusCode).not.toBe(400);
			expect(res.statusCode).toBeLessThan(300);
			// Admins can find it later; members never see the mark.
			expect(cleanPost.comments[0].spamReasons).toEqual(['nsfw', 'link-spam']);
			expect(cleanPost.comments[0].isFlagged).not.toBe(true);
			expect(JSON.stringify(res.body)).not.toContain('link-spam');
		});

		it('flags/blocks editing a clean comment into crypto spam', async () => {
			const commentId = makeObjectId();
			const cleanPost = wrapPostDoc({
				title: 'Friday doubles',
				content: 'Anyone up for doubles at the RAC?',
				authorId: user1Id,
				authorName: 'Nolan Nguyen',
				comments: [
					{
						_id: commentId,
						authorId: user2Id,
						authorName: 'Chloe Tran',
						content: 'Count me in!',
						isFlagged: false,
						replies: [],
					},
				],
			});
			postStore.push(cleanPost);

			const res = await request(app)
				.put(`/api/forum/${cleanPost._id}/comments/${commentId}`)
				.set('Authorization', `Bearer ${tokenUser2}`)
				.send({ content: 'Buy bitcoin and join t.me/fastmoney' });

			expect(res.statusCode).toBe(400);
			expect(res.body.message).toMatch(/Comment rejected/i);
			expect(cleanPost.comments[0].content).toBe('Count me in!');
		});

		it('flags/blocks a crypto-spam reply and keeps it hidden from normal viewers', async () => {
			const commentId = makeObjectId();
			const cleanPost = wrapPostDoc({
				title: 'Friday doubles',
				content: 'Anyone up for doubles at the RAC?',
				authorId: user1Id,
				authorName: 'Nolan Nguyen',
				comments: [
					{
						_id: commentId,
						authorId: user1Id,
						authorName: 'Nolan Nguyen',
						content: 'Courts 1-3 are open!',
						isFlagged: false,
						replies: [],
					},
				],
			});
			postStore.push(cleanPost);

			const spamReply = 'Deposit USDT to my wallet for guaranteed profits';
			expect((await analyzeContent(spamReply)).isFlagged).toBe(false);

			const res = await request(app)
				.post(`/api/forum/${cleanPost._id}/comments/${commentId}/replies`)
				.set('Authorization', `Bearer ${tokenUser2}`)
				.send({ content: spamReply });

			expect(res.statusCode).toBe(400);
			expect(res.body.message).toMatch(/Reply rejected/i);
			expect(mockIo.emit).not.toHaveBeenCalled();

			// Hidden from normal viewers
			const commentsRes = await request(app).get(`/api/forum/${cleanPost._id}/comments`);
			expect(commentsRes.statusCode).toBe(200);
			expect(commentsRes.body.comments).toHaveLength(1);
			expect(commentsRes.body.comments[0].replies).toEqual([]);
		});

		it('flags/blocks editing a clean reply into crypto spam', async () => {
			const commentId = makeObjectId();
			const replyId = makeObjectId();
			const cleanPost = wrapPostDoc({
				title: 'Friday doubles',
				content: 'Anyone up for doubles at the RAC?',
				authorId: user1Id,
				authorName: 'Nolan Nguyen',
				comments: [
					{
						_id: commentId,
						authorId: user1Id,
						authorName: 'Nolan Nguyen',
						content: 'Courts 1-3 are open!',
						isFlagged: false,
						replies: [
							{
								_id: replyId,
								authorId: user2Id,
								authorName: 'Chloe Tran',
								content: 'See you at 5pm!',
								isFlagged: false,
							},
						],
					},
				],
			});
			postStore.push(cleanPost);

			const res = await request(app)
				.put(`/api/forum/${cleanPost._id}/comments/${commentId}/replies/${replyId}`)
				.set('Authorization', `Bearer ${tokenUser2}`)
				.send({ content: 'Earn $500 per day with Ethereum' });

			expect(res.statusCode).toBe(400);
			expect(res.body.message).toMatch(/Reply rejected/i);
			expect(cleanPost.comments[0].replies[0].content).toBe('See you at 5pm!');
		});
	});

	describe('3. Editing a clean post into spam', () => {
		it('quarantines the post, removes it from the public feed, and shows it in GET /api/admin/flagged with spamReasons', async () => {
			const cleanPost = wrapPostDoc({
				title: 'Looking for doubles',
				content: 'Anyone playing at RAC tonight?',
				authorId: user1Id,
				authorName: 'Nolan Nguyen',
				status: 'active',
				isFlagged: false,
			});
			postStore.push(cleanPost);

			const editRes = await request(app)
				.put(`/api/forum/${cleanPost._id}`)
				.set('Authorization', `Bearer ${tokenUser1}`)
				.send({
					title: 'Updated Solana tip',
					content: 'Join my Ethereum trading signals for guaranteed profits.',
				});

			expect(editRes.statusCode).toBe(200);
			expect(editRes.body.message).toContain('submitted for review');
			expect(editRes.body.quarantined).toBe(true);
			expect(cleanPost.status).toBe('quarantined');
			expect(cleanPost.isFlagged).toBe(true);
			expect(cleanPost.spamReasons).toEqual(expect.arrayContaining(['crypto-spam']));
			expect(mockIo.emit).toHaveBeenCalledWith('postDeleted', cleanPost._id);

			// Excluded from public feed
			const feedRes = await request(app).get('/api/forum');
			expect(feedRes.statusCode).toBe(200);
			expect(feedRes.body).toHaveLength(0);

			// Appears in admin flagged queue with reasons
			const flaggedRes = await request(app)
				.get('/api/admin/flagged')
				.set('Authorization', `Bearer ${tokenAdmin}`);
			expect(flaggedRes.statusCode).toBe(200);
			expect(flaggedRes.body.items).toHaveLength(1);
			expect(flaggedRes.body.items[0]._id).toBe(cleanPost._id);
			expect(flaggedRes.body.items[0].spamReasons).toEqual(expect.arrayContaining(['crypto-spam']));
		});
	});

	describe('4. Clean badminton posts and own-site links are NOT flagged', () => {
		it('allows a normal badminton post even when the author name matches a bot pattern (only user text is classified)', async () => {
			const res = await request(app)
				.post('/api/forum')
				.set('Authorization', `Bearer ${tokenBotNamed}`)
				.send({
					title: 'Friday doubles',
					content: 'Anyone up for doubles at the RAC Friday 5pm?',
					targetDate: 'General',
				});

			expect(res.statusCode).toBe(201);
			expect(res.body.quarantined).toBe(false);
			expect(postStore).toHaveLength(1);
			expect(postStore[0].status).toBe('active');
			expect(postStore[0].isFlagged).toBe(false);

			const feedRes = await request(app).get('/api/forum');
			expect(feedRes.statusCode).toBe(200);
			expect(feedRes.body).toHaveLength(1);

			const flaggedRes = await request(app)
				.get('/api/admin/flagged')
				.set('Authorization', `Bearer ${tokenAdmin}`);
			expect(flaggedRes.statusCode).toBe(200);
			expect(flaggedRes.body.items).toHaveLength(0);
		});

		it('allows a post linking to the club own site without flagging', async () => {
			const res = await request(app)
				.post('/api/forum')
				.set('Authorization', `Bearer ${tokenUser1}`)
				.send({
					title: 'Court hours updated',
					content: 'Check the latest schedule at https://gmubadmintonschedule.bentruong.dev/schedule and https://gmu.edu/rac',
					targetDate: 'General',
				});

			expect(res.statusCode).toBe(201);
			expect(res.body.quarantined).toBe(false);
			expect(postStore).toHaveLength(1);
			expect(postStore[0].status).toBe('active');
			expect(postStore[0].isFlagged).toBe(false);

			const feedRes = await request(app).get('/api/forum');
			expect(feedRes.statusCode).toBe(200);
			expect(feedRes.body).toHaveLength(1);

			const flaggedRes = await request(app)
				.get('/api/admin/flagged')
				.set('Authorization', `Bearer ${tokenAdmin}`);
			expect(flaggedRes.statusCode).toBe(200);
			expect(flaggedRes.body.items).toHaveLength(0);
		});
	});
});
