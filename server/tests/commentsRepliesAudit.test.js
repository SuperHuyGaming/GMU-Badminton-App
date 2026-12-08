const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const ioClient = require('socket.io-client');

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
jest.mock('../utils/feedCache', () => ({
	get: jest.fn().mockReturnValue(null),
	set: jest.fn().mockReturnValue('W/"etag-comments"'),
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
const adminRoutes = require('../routes/admin');
const seedFeedIfEmpty = require('../utils/seedFeed');
const Post = require('../models/Post');
const ActivityFeed = require('../models/ActivityFeed');
const Match = require('../models/Match');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { analyzeContent } = require('../utils/aiModeration');
const { JWT_SECRET } = require('../config/jwtSecret');

const authorId = '682000000000000000000001';
const friendId = '682000000000000000000002';
const strangerId = '682000000000000000000003';
const adminId = '682000000000000000000004';
const postId = '682000000000000000000101';
const feedId = '682000000000000000000102';
const commentId = '682000000000000000000201';
const commentId2 = '682000000000000000000202';
const replyId = '682000000000000000000301';

const tokenFor = (id, name = `User ${id.slice(-2)}`, role = 'user') =>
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

const buildApp = (withIo = true) => {
	const a = express();
	a.use(express.json());
	if (withIo) {
		a.set('io', mockIo);
		a.use((req, _res, next) => {
			req.io = mockIo;
			next();
		});
	}
	a.use('/api/forum', forumRoutes);
	a.use('/api/admin', adminRoutes);
	return a;
};

const app = buildApp(true);
const appNoIo = buildApp(false);

let friendsByUser = {};
let savedNotifications = [];
let userDirectory = {};

const makeSubdocArray = (items) => {
	const arr = [];
	const wrapItem = (item) => {
		const copy = { ...item };
		if (Array.isArray(copy.replies)) {
			copy.replies = makeSubdocArray(copy.replies);
		}
		copy.deleteOne = jest.fn(() => {
			const idx = arr.indexOf(copy);
			if (idx !== -1) arr.splice(idx, 1);
		});
		return copy;
	};
	for (const item of items) arr.push(wrapItem(item));
	const origPush = arr.push.bind(arr);
	arr.push = (...args) => {
		const wrapped = args.map((item, idx) =>
			wrapItem({
				_id: item._id || `682000000000000000009${String(arr.length + idx + 1).padStart(3, '0')}`,
				timestamp: new Date(),
				likedBy: [],
				reactions: [],
				reports: [],
				reportCount: 0,
				isFlagged: false,
				replies: [],
				...item,
			})
		);
		return origPush(...wrapped);
	};
	arr.id = (id) => arr.find((item) => item && String(item._id) === String(id)) || null;
	return arr;
};

const makePostDoc = (overrides = {}) => {
	const defaultReply = {
		_id: replyId,
		authorId,
		authorName: 'Bot Alice',
		content: 'Private reply text',
		timestamp: new Date('2026-11-01T12:05:00Z'),
		likedBy: [],
		reactions: [],
		reports: [],
		reportCount: 0,
		isFlagged: false,
	};
	const defaultComment = {
		_id: commentId,
		authorId,
		authorName: 'Bot Alice',
		content: 'Private comment text',
		timestamp: new Date('2026-11-01T12:01:00Z'),
		likedBy: [],
		reactions: [],
		reports: [],
		reportCount: 0,
		isFlagged: false,
		replies: [defaultReply],
	};

	const rawComments = overrides.comments !== undefined ? overrides.comments : [defaultComment];
	const doc = {
		_id: postId,
		authorId,
		authorName: 'Bot Alice',
		title: 'Secret Post Title',
		content: 'Top secret post body',
		category: 'general',
		visibility: 'PUBLIC',
		status: 'active',
		isFlagged: false,
		isPinned: false,
		likedBy: [],
		reactions: [],
		reports: [],
		reportCount: 0,
		createdAt: new Date('2026-11-01T12:00:00Z'),
		...overrides,
		comments: makeSubdocArray(rawComments),
	};
	doc.save = jest.fn().mockResolvedValue(true);
	doc.toObject = function () {
		const { save, toObject, ...rest } = this;
		return {
			...rest,
			comments: (this.comments || []).map((c) => {
				const { deleteOne: _d1, ...cRest } = c;
				return {
					...cRest,
					reports: Array.isArray(c.reports) ? c.reports.map((r) => ({ ...r })) : [],
					replies: (c.replies || []).map((rp) => {
						const { deleteOne: _d2, ...rRest } = rp;
						return {
							...rRest,
							reports: Array.isArray(rp.reports) ? rp.reports.map((r) => ({ ...r })) : [],
						};
					}),
				};
			}),
		};
	};
	return doc;
};

const wirePostLookup = (doc) => {
	Post.findById.mockImplementation((id) => {
		const matched = doc && String(id) === String(doc._id) ? doc : null;
		const promise = Promise.resolve(matched);
		promise.lean = jest.fn().mockResolvedValue(matched ? matched.toObject() : null);
		return promise;
	});
};

beforeEach(() => {
	jest.clearAllMocks();
	friendsByUser = { [authorId]: [friendId], [friendId]: [authorId] };
	savedNotifications = [];
	userDirectory = {
		[authorId]: { _id: authorId, name: 'Bot Alice', role: 'user', profilePic: '', friends: [friendId] },
		[friendId]: { _id: friendId, name: 'Bot Bob', role: 'user', profilePic: '', friends: [authorId] },
		[strangerId]: { _id: strangerId, name: 'Stranger Sam', role: 'user', profilePic: '', friends: [] },
		[adminId]: { _id: adminId, name: 'Club Admin', role: 'admin', profilePic: '', friends: [] },
	};

	analyzeContent.mockResolvedValue({ isFlagged: false, score: 0 });

	User.findById.mockImplementation((id) => {
		const base = userDirectory[String(id)] || {
			_id: id,
			name: `User ${String(id).slice(-2)}`,
			role: 'user',
			profilePic: '',
			friends: friendsByUser[String(id)] || [],
		};
		const doc = { ...base, friends: friendsByUser[String(id)] || base.friends || [] };
		const promise = Promise.resolve(doc);
		promise.select = jest.fn().mockReturnValue(
			Object.assign(Promise.resolve(doc), { lean: jest.fn().mockResolvedValue(doc) })
		);
		promise.lean = jest.fn().mockResolvedValue(doc);
		return promise;
	});

	User.findByIdAndUpdate = jest.fn().mockResolvedValue(null);

	User.find.mockImplementation(() => ({
		select: jest.fn().mockReturnValue({
			limit: jest.fn().mockReturnValue({
				lean: jest.fn().mockResolvedValue([]),
			}),
			lean: jest.fn().mockResolvedValue([]),
		}),
	}));

	Notification.mockImplementation(function (data) {
		const obj = {
			_id: `notif-${savedNotifications.length + 1}`,
			read: false,
			time: new Date(),
			...data,
			save: jest.fn().mockImplementation(async () => {
				savedNotifications.push(obj);
				return obj;
			}),
		};
		return obj;
	});

	ActivityFeed.findById.mockResolvedValue(null);
	ActivityFeed.updateOne.mockResolvedValue({ modifiedCount: 1 });
	ActivityFeed.findOneAndUpdate.mockResolvedValue(null);
	ActivityFeed.deleteOne.mockResolvedValue({ deletedCount: 1 });
});

describe('Suspect #1: Visibility checks on comment & reply create, edit, delete, and report routes', () => {
	it('blocks strangers from creating, editing, deleting, or reporting comments/replies on ONLY_ME posts without leaking post content', async () => {
		const privatePost = makePostDoc({
			visibility: 'ONLY_ME',
			comments: [
				{
					_id: commentId,
					authorId: strangerId, // Even if stranger authored it before post became ONLY_ME
					authorName: 'Stranger Sam',
					content: 'Old comment before privacy change',
					reports: [],
					reportCount: 0,
					isFlagged: false,
					replies: [
						{
							_id: replyId,
							authorId: strangerId,
							authorName: 'Stranger Sam',
							content: 'Old reply before privacy change',
							reports: [],
							reportCount: 0,
							isFlagged: false,
						},
					],
				},
				{
					_id: commentId2,
					authorId,
					authorName: 'Bot Alice',
					content: 'Author private comment',
					reports: [],
					reportCount: 0,
					isFlagged: false,
					replies: [],
				},
			],
		});
		wirePostLookup(privatePost);

		const endpoints = [
			['post', `/api/forum/${postId}/comments`, { content: 'Intrusion comment' }],
			['post', `/api/forum/${postId}/comments/${commentId2}/replies`, { content: 'Intrusion reply' }],
			['put', `/api/forum/${postId}/comments/${commentId}`, { content: 'Edited intrusion' }],
			['put', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}`, { content: 'Edited reply intrusion' }],
			['delete', `/api/forum/${postId}/comments/${commentId}`, {}],
			['delete', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}`, {}],
			['post', `/api/forum/${postId}/comments/${commentId2}/report`, { reason: 'Spam' }],
			['post', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}/report`, { reason: 'Spam' }],
		];

		for (const [method, url, body] of endpoints) {
			const res = await request(app)[method](url)
				.set('Authorization', `Bearer ${strangerToken}`)
				.send(body);
			expect([403, 404]).toContain(res.status);
			expect(JSON.stringify(res.body)).not.toContain('Top secret post body');
			expect(JSON.stringify(res.body)).not.toContain('Secret Post Title');
		}

		expect(privatePost.save).not.toHaveBeenCalled();
	});

	it('blocks non-friends from commenting, replying, or reporting on FRIENDS_ONLY posts', async () => {
		const friendsPost = makePostDoc({ visibility: 'FRIENDS_ONLY' });
		wirePostLookup(friendsPost);

		const cRes = await request(app)
			.post(`/api/forum/${postId}/comments`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ content: 'Non-friend comment' });
		expect([403, 404]).toContain(cRes.status);
		expect(JSON.stringify(cRes.body)).not.toContain('Top secret post body');

		const rRes = await request(app)
			.post(`/api/forum/${postId}/comments/${commentId}/replies`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ content: 'Non-friend reply' });
		expect([403, 404]).toContain(rRes.status);

		const repRes = await request(app)
			.post(`/api/forum/${postId}/comments/${commentId}/report`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ reason: 'Spam' });
		expect([403, 404]).toContain(repRes.status);
		expect(friendsPost.save).not.toHaveBeenCalled();
	});
});

describe('Suspect #2: Quarantined, flagged, and deleted posts reject comment/reply mutations and accept-answer', () => {
	it('blocks all comment/reply writes, reports, and accept-answer on quarantined or deleted posts without emitting postUpdated', async () => {
		for (const badState of [
			{ status: 'quarantined', isFlagged: true },
			{ status: 'deleted', isFlagged: false },
			{ status: 'active', isFlagged: true },
		]) {
			jest.clearAllMocks();
			const post = makePostDoc({
				category: 'qa_forum',
				visibility: 'PUBLIC',
				...badState,
				comments: [
					{
						_id: commentId,
						authorId: friendId,
						authorName: 'Bot Bob',
						content: 'Existing comment',
						reports: [],
						reportCount: 0,
						isFlagged: false,
						replies: [
							{
								_id: replyId,
								authorId: friendId,
								authorName: 'Bot Bob',
								content: 'Existing reply',
								reports: [],
								reportCount: 0,
								isFlagged: false,
							},
						],
					},
				],
			});
			wirePostLookup(post);

			const checks = [
				['post', `/api/forum/${postId}/comments`, friendToken, { content: 'New comment' }],
				['put', `/api/forum/${postId}/comments/${commentId}`, friendToken, { content: 'Edit comment' }],
				['delete', `/api/forum/${postId}/comments/${commentId}`, friendToken, {}],
				['post', `/api/forum/${postId}/comments/${commentId}/replies`, friendToken, { content: 'New reply' }],
				['put', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}`, friendToken, { content: 'Edit reply' }],
				['delete', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}`, friendToken, {}],
				['post', `/api/forum/${postId}/comments/${commentId}/report`, strangerToken, { reason: 'Spam' }],
				['post', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}/report`, strangerToken, { reason: 'Spam' }],
				['put', `/api/forum/${postId}/comments/${commentId}/accept-answer`, authorToken, {}],
			];

			for (const [method, url, token, body] of checks) {
				const res = await request(app)[method](url)
					.set('Authorization', `Bearer ${token}`)
					.send(body);
				expect([403, 404]).toContain(res.status);
			}

			expect(post.save).not.toHaveBeenCalled();
			expect(mockIo.emit).not.toHaveBeenCalledWith('postUpdated', expect.anything());
		}
	});
});

describe('Suspect #3: Comment and reply reports must never leak in public GET responses or postUpdated broadcasts', () => {
	it('strips reports from comment & reply objects in postUpdated, GET /:postId/comments, and GET /:postId', async () => {
		const post = makePostDoc({ visibility: 'PUBLIC', status: 'active' });
		wirePostLookup(post);

		const repComment = await request(app)
			.post(`/api/forum/${postId}/comments/${commentId}/report`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ reason: 'Harassment', details: 'Secret reporter detail' });
		expect(repComment.status).toBe(200);

		const emittedAfterCommentReport = mockIo.emit.mock.calls.find(([ev]) => ev === 'postUpdated')?.[1];
		expect(emittedAfterCommentReport).toBeDefined();
		expect(emittedAfterCommentReport.comments[0].reports).toBeUndefined();
		expect(JSON.stringify(emittedAfterCommentReport)).not.toContain('Secret reporter detail');
		expect(JSON.stringify(emittedAfterCommentReport)).not.toContain(strangerId);

		const repReply = await request(app)
			.post(`/api/forum/${postId}/comments/${commentId}/replies/${replyId}/report`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ reason: 'Spam', details: 'Reply reporter note' });
		expect(repReply.status).toBe(200);

		const getComments = await request(app).get(`/api/forum/${postId}/comments`);
		expect(getComments.status).toBe(200);
		expect(getComments.body.comments[0].reports).toBeUndefined();
		expect(getComments.body.comments[0].replies[0].reports).toBeUndefined();
		expect(JSON.stringify(getComments.body)).not.toContain('Secret reporter detail');
		expect(JSON.stringify(getComments.body)).not.toContain('Reply reporter note');

		const getPost = await request(app).get(`/api/forum/${postId}`);
		expect(getPost.status).toBe(200);
		expect(getPost.body.reports).toBeUndefined();
		expect(getPost.body.comments[0].reports).toBeUndefined();
		expect(getPost.body.comments[0].replies[0].reports).toBeUndefined();
	});
});

describe('Suspect #4: Flagged comments and replies are hidden from non-admins and surfaced in admin moderation routes', () => {
	it('hides isFlagged comments and replies from non-admin GET /:postId/comments and GET /:postId', async () => {
		const post = makePostDoc({
			visibility: 'PUBLIC',
			status: 'active',
			comments: [
				{
					_id: commentId,
					authorId: strangerId,
					authorName: 'Stranger Sam',
					content: 'Flagged spam comment',
					isFlagged: true,
					reportCount: 3,
					reports: [],
					replies: [],
				},
				{
					_id: commentId2,
					authorId: friendId,
					authorName: 'Bot Bob',
					content: 'Clean comment',
					isFlagged: false,
					reportCount: 0,
					reports: [],
					replies: [
						{
							_id: replyId,
							authorId: strangerId,
							authorName: 'Stranger Sam',
							content: 'Flagged abusive reply',
							isFlagged: true,
							reportCount: 3,
							reports: [],
						},
					],
				},
			],
		});
		wirePostLookup(post);

		const commentsRes = await request(app).get(`/api/forum/${postId}/comments`);
		expect(commentsRes.status).toBe(200);
		expect(commentsRes.body.comments.map((c) => c._id)).toEqual([commentId2]);
		expect(commentsRes.body.comments[0].replies).toEqual([]);

		const postRes = await request(app).get(`/api/forum/${postId}`);
		expect(postRes.status).toBe(200);
		expect(postRes.body.comments.map((c) => c._id)).toEqual([commentId2]);
		expect(postRes.body.comments[0].replies).toEqual([]);
	});

	it('includes reported and flagged comments/replies in GET /api/forum/reports and GET /api/admin/flagged queries while preserving reports for admins', async () => {
		const flaggedCommentPost = makePostDoc({
			comments: [
				{
					_id: commentId,
					authorId: strangerId,
					authorName: 'Stranger Sam',
					content: 'Flagged comment',
					isFlagged: true,
					reportCount: 3,
					reports: [{ reportedBy: friendId, reason: 'Harassment', details: 'Abuse' }],
					replies: [],
				},
			],
		}).toObject();

		Post.find.mockReturnValueOnce({
			populate: jest.fn().mockReturnValue({
				sort: jest.fn().mockReturnValue({
					lean: jest.fn().mockResolvedValue([flaggedCommentPost]),
				}),
			}),
		});

		const reportsRes = await request(app)
			.get('/api/forum/reports')
			.set('Authorization', `Bearer ${adminToken}`);
		expect(reportsRes.status).toBe(200);
		const forumReportsQuery = JSON.stringify(Post.find.mock.calls[0][0]);
		expect(forumReportsQuery).toContain('comments.isFlagged');
		expect(forumReportsQuery).toContain('comments.reports.0');
		expect(forumReportsQuery).toContain('comments.replies.isFlagged');
		expect(forumReportsQuery).toContain('comments.replies.reports.0');
		expect(reportsRes.body[0].comments).toHaveLength(1);
		expect(reportsRes.body[0].comments[0].reports).toHaveLength(1);

		const flaggedQuery = { lean: jest.fn().mockResolvedValue([flaggedCommentPost]) };
		for (const m of ['select', 'populate', 'sort', 'skip', 'limit']) flaggedQuery[m] = jest.fn(() => flaggedQuery);
		Post.find.mockReturnValueOnce(flaggedQuery);

		const adminFlaggedRes = await request(app)
			.get('/api/admin/flagged')
			.set('Authorization', `Bearer ${adminToken}`);
		expect(adminFlaggedRes.status).toBe(200);
		const adminFlaggedQuery = JSON.stringify(Post.find.mock.calls[1][0]);
		expect(adminFlaggedQuery).toContain('comments.isFlagged');
		expect(adminFlaggedQuery).toContain('comments.replies.isFlagged');
	});
});

describe('Suspect #6: @Mention notifications respect canViewPost', () => {
	it('does not notify a mentioned user who cannot view an ONLY_ME or FRIENDS_ONLY post', async () => {
		for (const visibility of ['ONLY_ME', 'FRIENDS_ONLY']) {
			jest.clearAllMocks();
			savedNotifications = [];
			const privatePost = makePostDoc({ visibility, comments: [] });
			wirePostLookup(privatePost);

			User.find.mockImplementation((filter) => ({
				select: jest.fn().mockReturnValue({
					lean: jest.fn().mockResolvedValue(
						filter && filter._id
							? [{ _id: authorId, name: 'Bot Alice', profilePic: '', role: 'user', badges: [], stats: {} }]
							: [{ _id: strangerId, name: 'Stranger Sam', role: 'user' }]
					),
				}),
			}));

			const res = await request(app)
				.post(`/api/forum/${postId}/comments`)
				.set('Authorization', `Bearer ${authorToken}`)
				.send({ content: 'Private note about @Stranger Sam' });

			expect(res.status).toBe(200);
			expect(savedNotifications.some((n) => String(n.targetUserId) === strangerId)).toBe(false);
			expect(mockIo.to).not.toHaveBeenCalledWith(strangerId);
		}
	});
});

describe('Suspect #7 & #21: Server @mention parsing handles trailing text, case-insensitivity, longest match, and &highlight link', () => {
	it('matches @Bot Bob followed by trailing text and case-insensitively, skips emails, and includes &highlight in the link', async () => {
		const publicPost = makePostDoc({ visibility: 'PUBLIC', comments: [] });
		wirePostLookup(publicPost);

		const allUsers = [
			{ _id: authorId, name: 'Bot Alice', role: 'user' },
			{ _id: friendId, name: 'Bot Bob', role: 'user' },
			{ _id: strangerId, name: 'Bot', role: 'user' },
		];

		User.find.mockImplementation((filter = {}) => ({
			select: jest.fn().mockReturnValue({
				lean: jest.fn().mockResolvedValue(
					filter._id
						? allUsers
						: allUsers.filter((u) => {
								if (Array.isArray(filter.$or)) {
									return filter.$or.some((clause) => {
										const rx = clause?.name?.$regex;
										const opts = clause?.name?.$options || '';
										return rx ? new RegExp(rx, opts).test(u.name) : false;
									});
								}
								if (filter.name?.$in) {
									return filter.name.$in.includes(u.name);
								}
								return false;
							})
				),
			}),
		}));

		const res = await request(app)
			.post(`/api/forum/${postId}/comments`)
			.set('Authorization', `Bearer ${authorToken}`)
			.send({ content: 'Hey @bot bob see you at court 1 (email test@Bot.com)' });

		expect(res.status).toBe(200);
		const bobNotif = savedNotifications.find((n) => String(n.targetUserId) === friendId);
		const shortNotif = savedNotifications.find((n) => String(n.targetUserId) === strangerId);
		expect(bobNotif).toBeDefined();
		expect(bobNotif.link).toMatch(new RegExp(`/community\\?postId=${postId}&highlight=`));
		expect(shortNotif).toBeUndefined();
	});
});

describe('Suspect #10 (server): ActivityFeed comment counts include visible replies and exclude flagged comments/replies', () => {
	it('counts top-level comments plus replies (excluding flagged ones) in PostSchema post-save hook and seedFeedIfEmpty', async () => {
		const RealPost = jest.requireActual('../models/Post');
		const post = new RealPost({
			title: 'Count check',
			content: 'Body',
			targetDate: 'General',
			authorName: 'Bot Alice',
			authorId,
			visibility: 'PUBLIC',
			comments: [
				{
					authorId: friendId,
					authorName: 'Bot Bob',
					content: 'Visible top comment',
					isFlagged: false,
					replies: [
						{ authorId, authorName: 'Bot Alice', content: 'Reply 1', isFlagged: false },
						{ authorId: friendId, authorName: 'Bot Bob', content: 'Reply 2', isFlagged: false },
						{ authorId: strangerId, authorName: 'Stranger', content: 'Flagged reply', isFlagged: true },
					],
				},
				{
					authorId: strangerId,
					authorName: 'Stranger',
					content: 'Flagged comment',
					isFlagged: true,
					replies: [{ authorId: strangerId, authorName: 'Stranger', content: 'Hidden child', isFlagged: false }],
				},
			],
		});

		await post._execDocumentPostHooks('save', post);

		const feedSyncCall = ActivityFeed.findOneAndUpdate.mock.calls.at(-1);
		expect(feedSyncCall).toBeDefined();
		expect(feedSyncCall[1].comments).toBe(3);

		// Also verify seedFeedIfEmpty uses the same total visible comment + reply count
		ActivityFeed.countDocuments = jest.fn().mockResolvedValue(0);
		Post.countDocuments = jest.fn().mockResolvedValue(1);
		ActivityFeed.deleteMany = jest.fn().mockResolvedValue({});
		ActivityFeed.create = jest.fn().mockResolvedValue({});
		Post.find.mockReturnValue({
			populate: jest.fn().mockReturnValue({
				lean: jest.fn().mockResolvedValue([
					{
						_id: postId,
						authorId,
						authorName: 'Bot Alice',
						title: 'Seed count check',
						content: 'Body',
						visibility: 'PUBLIC',
						likedBy: [],
						reactions: [],
						comments: [
							{
								_id: commentId,
								content: 'Top',
								isFlagged: false,
								replies: [
									{ _id: replyId, content: 'R1', isFlagged: false },
									{ _id: '682000000000000000000302', content: 'R2', isFlagged: false },
								],
							},
						],
						createdAt: new Date(),
					},
				]),
			}),
		});
		const origMatchFind = Match.find;
		Match.find = jest.fn().mockReturnValue({
			populate: jest.fn().mockReturnValue({
				populate: jest.fn().mockReturnValue({
					populate: jest.fn().mockReturnValue({
						lean: jest.fn().mockResolvedValue([]),
					}),
				}),
			}),
		});
		try {
			await seedFeedIfEmpty();
			expect(ActivityFeed.create).toHaveBeenCalledWith(
				expect.objectContaining({
					referenceId: postId,
					comments: 3,
				})
			);
		} finally {
			Match.find = origMatchFind;
		}
	});
});

describe('Suspect #13: Replies send @mention notifications and notifications persist when req.io is absent', () => {
	it('notifies a mentioned user on POST /:postId/comments/:commentId/replies with &highlight link', async () => {
		const post = makePostDoc({
			visibility: 'PUBLIC',
			comments: [
				{
					_id: commentId,
					authorId: friendId,
					authorName: 'Bot Bob',
					content: 'Bob comment',
					reports: [],
					reportCount: 0,
					isFlagged: false,
					replies: [],
				},
			],
		});
		wirePostLookup(post);

		User.find.mockImplementation((filter = {}) => ({
			select: jest.fn().mockReturnValue({
				lean: jest.fn().mockResolvedValue(
					filter._id
						? [{ _id: authorId, name: 'Bot Alice', role: 'user' }]
						: [{ _id: authorId, name: 'Bot Alice', role: 'user' }]
				),
			}),
		}));

		const res = await request(app)
			.post(`/api/forum/${postId}/comments/${commentId}/replies`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ content: '@Bot Alice check out this reply!' });

		expect(res.status).toBe(200);
		const aliceMention = savedNotifications.find((n) => String(n.targetUserId) === authorId);
		expect(aliceMention).toBeDefined();
		expect(aliceMention.message).toMatch(/mentioned you/i);
		expect(aliceMention.link).toMatch(new RegExp(`/community\\?postId=${postId}&highlight=`));
	});

	it('persists comment and reply Notification records even when req.io is undefined', async () => {
		const post = makePostDoc({ visibility: 'PUBLIC' });
		wirePostLookup(post);

		const cRes = await request(appNoIo)
			.post(`/api/forum/${postId}/comments`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ content: 'Comment without socket' });
		expect(cRes.status).toBe(200);
		expect(savedNotifications.some((n) => String(n.targetUserId) === authorId && n.message.includes('commented'))).toBe(true);

		savedNotifications = [];
		const rRes = await request(appNoIo)
			.post(`/api/forum/${postId}/comments/${commentId}/replies`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ content: 'Reply without socket' });
		expect(rRes.status).toBe(200);
		expect(savedNotifications.some((n) => String(n.targetUserId) === authorId && n.message.includes('replied'))).toBe(true);
	});
});

describe('Suspect #14: Deleting the accepted Q&A answer clears qaDetails resolution state', () => {
	it('resets qaDetails.isResolved and acceptedCommentId when deleting the accepted comment', async () => {
		const post = makePostDoc({
			category: 'qa_forum',
			visibility: 'PUBLIC',
			qaDetails: {
				isEnabled: true,
				isResolved: true,
				acceptedCommentId: commentId,
				acceptedBy: { userId: authorId, userName: 'Bot Alice', at: new Date() },
			},
			comments: [
				{
					_id: commentId,
					authorId: friendId,
					authorName: 'Bot Bob',
					content: 'Accepted answer',
					reports: [],
					reportCount: 0,
					isFlagged: false,
					replies: [],
				},
			],
		});
		wirePostLookup(post);

		const res = await request(app)
			.delete(`/api/forum/${postId}/comments/${commentId}`)
			.set('Authorization', `Bearer ${friendToken}`);

		expect(res.status).toBe(200);
		expect(post.qaDetails.isResolved).toBe(false);
		expect(post.qaDetails.acceptedCommentId).toBe('');
		expect(post.qaDetails.acceptedBy).toBeUndefined();
	});
});

describe('Suspect #16 (server): GET /api/forum/mention-suggestions escapes regex and respects hideFromSearch', () => {
	it('escapes regex metacharacters and filters out hideFromSearch users', async () => {
		const res = await request(app)
			.get('/api/forum/mention-suggestions?q=[invalid(regex')
			.set('Authorization', `Bearer ${friendToken}`);

		expect(res.status).toBe(200);
		const filter = User.find.mock.calls[0][0];
		expect(filter.hideFromSearch).toEqual({ $ne: true });
		expect(filter.name.$regex).toBe('\\[invalid\\(regex');
	});
});

describe('Suspect #17: Sanitization strips HTML/script in comments and notifications without corrupting plain < or >', () => {
	it('sanitizes HTML/script tags out of stored comments and Notification.message while preserving plain < and >', async () => {
		const post = makePostDoc({ visibility: 'PUBLIC', comments: [] });
		wirePostLookup(post);

		const xssRes = await request(app)
			.post(`/api/forum/${postId}/comments`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ content: '<script>alert(1)</script><img src=x onerror=alert(1)> nice game' });
		expect(xssRes.status).toBe(200);
		expect(post.comments[0].content).toBe('nice game');
		expect(savedNotifications[0].message).not.toContain('<script>');
		expect(savedNotifications[0].message).not.toContain('<img');
		expect(savedNotifications[0].message).toContain('nice game');

		const plainRes = await request(app)
			.post(`/api/forum/${postId}/comments`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ content: 'Score was 21 < 22 <3 badminton' });
		expect(plainRes.status).toBe(200);
		expect(post.comments[1].content).toBe('Score was 21 < 22 <3 badminton');
		expect(post.comments[1].content).not.toContain('&lt;');
	});
});

describe('Suspect #18: Comment and reply report routes accept ActivityFeed._id', () => {
	it('resolves ActivityFeed._id on comment and reply report endpoints', async () => {
		const post = makePostDoc({ visibility: 'PUBLIC' });
		wirePostLookup(post);
		ActivityFeed.findById.mockImplementation(async (id) =>
			String(id) === feedId ? { _id: feedId, type: 'post', referenceId: postId } : null
		);

		const resComment = await request(app)
			.post(`/api/forum/${feedId}/comments/${commentId}/report`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ reason: 'Spam' });
		expect(resComment.status).toBe(200);

		const resReply = await request(app)
			.post(`/api/forum/${feedId}/comments/${commentId}/replies/${replyId}/report`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ reason: 'Spam' });
		expect(resReply.status).toBe(200);
	});
});

describe('Suspect #19: Maximum length enforced on comment/reply create & edit and moderation scans full allowed length', () => {
	it('rejects comment and reply create/edit payloads over 2000 characters with 400', async () => {
		const post = makePostDoc({
			visibility: 'PUBLIC',
			comments: [
				{
					_id: commentId,
					authorId: friendId,
					authorName: 'Bot Bob',
					content: 'Original',
					reports: [],
					reportCount: 0,
					isFlagged: false,
					replies: [
						{
							_id: replyId,
							authorId: friendId,
							authorName: 'Bot Bob',
							content: 'Original reply',
							reports: [],
							reportCount: 0,
							isFlagged: false,
						},
					],
				},
			],
		});
		wirePostLookup(post);

		const oversized = 'a '.repeat(1005); // > 2000 chars
		const routes = [
			['post', `/api/forum/${postId}/comments`],
			['put', `/api/forum/${postId}/comments/${commentId}`],
			['post', `/api/forum/${postId}/comments/${commentId}/replies`],
			['put', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}`],
		];

		for (const [method, url] of routes) {
			const res = await request(app)[method](url)
				.set('Authorization', `Bearer ${friendToken}`)
				.send({ content: oversized });
			expect(res.status).toBe(400);
		}
	});

	it('real aiModeration scans past character 1000 up to the 2000-char comment limit', async () => {
		const realModeration = jest.requireActual('../utils/aiModeration');
		const paddedSlur = `${'nice rally '.repeat(100)} retard`; // > 1100 chars, <= 2000 chars
		const result = await realModeration.analyzeContent(paddedSlur);
		expect(result.isFlagged).toBe(true);
	});
});

describe('Suspect #22 (server): Route hygiene (non-Q&A accept-answer, single moderation call, reply-edit error text, comment rate limit)', () => {
	it('rejects PUT /:postId/comments/:commentId/accept-answer on non-Q&A posts with 400', async () => {
		const post = makePostDoc({ category: 'general', visibility: 'PUBLIC' });
		wirePostLookup(post);

		const res = await request(app)
			.put(`/api/forum/${postId}/comments/${commentId}/accept-answer`)
			.set('Authorization', `Bearer ${authorToken}`)
			.send({});
		expect(res.status).toBe(400);
	});

	it('calls analyzeContent once per comment/reply create or edit and returns "Reply rejected" on flagged reply edit', async () => {
		const post = makePostDoc({
			visibility: 'PUBLIC',
			comments: [
				{
					_id: commentId,
					authorId: friendId,
					authorName: 'Bot Bob',
					content: 'Original',
					reports: [],
					reportCount: 0,
					isFlagged: false,
					replies: [
						{
							_id: replyId,
							authorId: friendId,
							authorName: 'Bot Bob',
							content: 'Original reply',
							reports: [],
							reportCount: 0,
							isFlagged: false,
						},
					],
				},
			],
		});
		wirePostLookup(post);

		await request(app)
			.post(`/api/forum/${postId}/comments`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ content: 'Clean comment' });
		expect(analyzeContent).toHaveBeenCalledTimes(1);

		analyzeContent.mockClear();
		analyzeContent.mockResolvedValueOnce({ isFlagged: true, score: -8 });
		const badReplyEdit = await request(app)
			.put(`/api/forum/${postId}/comments/${commentId}/replies/${replyId}`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ content: 'Toxic edited reply' });
		expect(badReplyEdit.status).toBe(400);
		expect(badReplyEdit.body.message).toMatch(/Reply rejected/i);
		expect(analyzeContent).toHaveBeenCalledTimes(1);
	});

	it('allows more than 10 comments without hitting the 10-req postLimiter cap', async () => {
		const post = makePostDoc({ visibility: 'PUBLIC', comments: [] });
		wirePostLookup(post);

		let lastStatus = 200;
		for (let i = 0; i < 12; i += 1) {
			const res = await request(app)
				.post(`/api/forum/${postId}/comments`)
				.set('Authorization', `Bearer ${friendToken}`)
				.send({ content: `Comment number ${i + 1}` });
			lastStatus = res.status;
		}
		expect(lastStatus).toBe(200);
	});
});

describe('Suspect #9 (server): commentTyping & commentStopTyping require auth, enforce post visibility, prevent spoofing, and clear on disconnect', () => {
	let httpServer;
	let serverUrl;

	beforeAll((done) => {
		const { server } = require('../server');
		httpServer = server;
		httpServer.listen(0, () => {
			const { port } = httpServer.address();
			serverUrl = `http://127.0.0.1:${port}`;
			done();
		});
	});

	afterAll((done) => {
		if (httpServer && httpServer.listening) {
			httpServer.close(done);
		} else {
			done();
		}
	});

	const connectClient = () =>
		new Promise((resolve) => {
			const s = ioClient(serverUrl, {
				transports: ['websocket'],
				forceNew: true,
				reconnection: false,
			});
			s.on('connect', () => resolve(s));
		});

	it('blocks unauthenticated typing broadcasts and hides typing on ONLY_ME posts from strangers while clearing on disconnect', async () => {
		const privatePost = makePostDoc({ visibility: 'ONLY_ME', status: 'active' });
		wirePostLookup(privatePost);

		const authorSock = await connectClient();
		const strangerSock = await connectClient();
		const unauthSock = await connectClient();

		const strangerEvents = [];
		const authorEvents = [];
		strangerSock.on('commentTyping', (d) => strangerEvents.push({ ev: 'typing', ...d }));
		strangerSock.on('commentStopTyping', (d) => strangerEvents.push({ ev: 'stop', ...d }));
		authorSock.on('commentTyping', (d) => authorEvents.push({ ev: 'typing', ...d }));
		authorSock.on('commentStopTyping', (d) => authorEvents.push({ ev: 'stop', ...d }));

		try {
			authorSock.emit('joinUserRoom', { userId: authorId, token: authorToken });
			strangerSock.emit('joinUserRoom', { userId: strangerId, token: strangerToken });
			await new Promise((r) => setTimeout(r, 80));

			// 1. Unauthenticated socket tries to spoof typing on a public post -> must be ignored
			const publicPost = makePostDoc({ _id: '682000000000000000000199', visibility: 'PUBLIC', status: 'active' });
			Post.findById.mockImplementation((id) => {
				const matched =
					String(id) === postId ? privatePost : String(id) === publicPost._id ? publicPost : null;
				const p = Promise.resolve(matched);
				p.lean = jest.fn().mockResolvedValue(matched ? matched.toObject() : null);
				return p;
			});

			unauthSock.emit('commentTyping', { postId: publicPost._id, userName: 'Spoofed Admin' });
			await new Promise((r) => setTimeout(r, 80));
			expect(authorEvents).toHaveLength(0);

			// 2. Author types on ONLY_ME post -> stranger must NOT receive commentTyping
			authorSock.emit('commentTyping', { postId, userName: 'Spoofed Name' });
			await new Promise((r) => setTimeout(r, 80));
			expect(strangerEvents).toHaveLength(0);

			// 3. Stranger types on public post -> author receives authenticated name (not spoofed) and receives stop on disconnect
			strangerSock.emit('commentTyping', { postId: publicPost._id, userName: 'Fake Name' });
			await new Promise((r) => setTimeout(r, 80));
			expect(authorEvents.some((e) => e.ev === 'typing' && e.userName === 'Stranger Sam')).toBe(true);

			strangerSock.disconnect();
			await new Promise((r) => setTimeout(r, 100));
			expect(authorEvents.some((e) => e.ev === 'stop' && String(e.postId) === publicPost._id)).toBe(true);
		} finally {
			authorSock.disconnect();
			strangerSock.disconnect();
			unauthSock.disconnect();
			await new Promise((r) => setTimeout(r, 50));
		}
	});
});
