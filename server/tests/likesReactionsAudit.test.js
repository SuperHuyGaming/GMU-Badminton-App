const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

const forumRoutes = require('../routes/forum');
const feedRoutes = require('../routes/feed');
const seedFeedIfEmpty = require('../utils/seedFeed');
const Post = require('../models/Post');
const ActivityFeed = require('../models/ActivityFeed');
const Match = require('../models/Match');
const User = require('../models/User');
const Notification = require('../models/Notification');
const feedCache = require('../utils/feedCache');
const { installPostStore, resetPostStore } = require('./helpers/inMemoryPostStore');
const { JWT_SECRET } = require('../config/jwtSecret');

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
	set: jest.fn().mockReturnValue('W/"etag-likes"'),
	invalidateFeed: jest.fn(),
	clear: jest.fn(),
	resetStats: jest.fn(),
	getStats: jest.fn().mockReturnValue({ hits: 0, misses: 0, invalidations: 0, size: 0 }),
}));
jest.mock('../utils/kafkaProducer', () => ({ publishEvent: jest.fn().mockResolvedValue() }));
jest.mock('../utils/aiModeration', () => ({
	analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false, score: 0 }),
}));
jest.mock('../utils/spamDetector', () => ({
	evaluateSpamHeuristics: jest.fn().mockResolvedValue({ isSpam: false, score: 0 }),
}));

const authorId = '681000000000000000000001';
const friendId = '681000000000000000000002';
const strangerId = '681000000000000000000003';
const userBId = '681000000000000000000004';
const postId = '681000000000000000000101';
const feedId = '681000000000000000000102';
const commentId = '681000000000000000000201';
const replyId = '681000000000000000000301';

const tokenFor = (id, name = `User ${id.slice(-2)}`, role = 'user') =>
	jwt.sign({ id, userId: id, role, name }, JWT_SECRET);

const authorToken = tokenFor(authorId, 'Author');
const friendToken = tokenFor(friendId, 'Friend');
const strangerToken = tokenFor(strangerId, 'Stranger');
const userBToken = tokenFor(userBId, 'UserB');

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
	a.use('/api/feed', feedRoutes);
	return a;
};

const app = buildApp(true);
const appNoIo = buildApp(false);

let friendsByUser = {};
let savedNotifications = [];

const makeSubdocArray = (items) => {
	const arr = [...items];
	arr.id = (id) => arr.find((item) => item && String(item._id) === String(id)) || null;
	return arr;
};

const makePostDoc = (overrides = {}) => {
	const reply = {
		_id: replyId,
		authorId,
		authorName: 'Author',
		content: 'Private reply',
		likedBy: [],
		reactions: [],
	};
	const comment = {
		_id: commentId,
		authorId,
		authorName: 'Author',
		content: 'Private comment',
		likedBy: [],
		reactions: [],
		replies: makeSubdocArray([reply]),
	};
	const doc = {
		_id: postId,
		authorId,
		authorName: 'Author',
		title: 'Post Title',
		content: 'Top secret post body',
		visibility: 'PUBLIC',
		status: 'active',
		isFlagged: false,
		isPinned: false,
		likedBy: [],
		reactions: [],
		comments: makeSubdocArray([comment]),
		createdAt: new Date('2026-11-01T12:00:00Z'),
		...overrides,
	};
	if (Array.isArray(doc.comments) && typeof doc.comments.id !== 'function') {
		doc.comments = makeSubdocArray(doc.comments);
	}
	doc.save = jest.fn().mockResolvedValue(true);
	doc.toObject = function () {
		const { save, toObject, ...rest } = this;
		return {
			...rest,
			likedBy: [...(this.likedBy || [])],
			reactions: (this.reactions || []).map((r) => ({ ...r })),
			comments: (this.comments || []).map((c) => ({
				...c,
				likedBy: [...(c.likedBy || [])],
				reactions: (c.reactions || []).map((r) => ({ ...r })),
				replies: (c.replies || []).map((rp) => ({
					...rp,
					likedBy: [...(rp.likedBy || [])],
					reactions: (rp.reactions || []).map((r) => ({ ...r })),
				})),
			})),
		};
	};
	return doc;
};

beforeEach(() => {
	jest.clearAllMocks();
	friendsByUser = { [authorId]: [friendId], [friendId]: [authorId] };
	savedNotifications = [];

	User.findById.mockImplementation((id) => {
		const doc = {
			_id: id,
			name: `User ${String(id).slice(-2)}`,
			profilePic: '',
			skillLevel: 'Intermediate',
			friends: friendsByUser[String(id)] || [],
			savedPosts: [],
			bookmarkedPosts: [],
		};
		const promise = Promise.resolve(doc);
		promise.select = jest.fn().mockReturnValue(
			Object.assign(Promise.resolve(doc), {
				lean: jest.fn().mockResolvedValue(doc),
			})
		);
		promise.lean = jest.fn().mockResolvedValue(doc);
		return promise;
	});

	User.find.mockReturnValue({
		select: jest.fn().mockReturnValue({
			lean: jest.fn().mockResolvedValue([]),
		}),
	});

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
	Notification.findOne = jest.fn().mockImplementation((query = {}) => {
		const match = savedNotifications.find((n) => {
			if (query.targetUserId && String(n.targetUserId) !== String(query.targetUserId)) return false;
			if (query.link && n.link !== query.link) return false;
			if (query.read !== undefined && n.read !== query.read) return false;
			if (query.time && query.time.$gte && new Date(n.time) < new Date(query.time.$gte)) return false;
			if (query.message instanceof RegExp && !query.message.test(n.message || '')) return false;
			if (query.message && query.message.$regex) {
				const rx = query.message.$regex instanceof RegExp ? query.message.$regex : new RegExp(query.message.$regex);
				if (!rx.test(n.message || '')) return false;
			}
			return true;
		}) || null;
		const result = Promise.resolve(match);
		result.lean = jest.fn().mockResolvedValue(match);
		return result;
	});

	ActivityFeed.findById.mockResolvedValue(null);
	ActivityFeed.updateOne.mockResolvedValue({ modifiedCount: 1 });
	ActivityFeed.findOneAndUpdate.mockResolvedValue(null);
	ActivityFeed.deleteOne.mockResolvedValue({ deletedCount: 1 });
});

afterEach(() => resetPostStore(Post));

describe('Suspect #1: Missing visibility checks across all like and reaction endpoints', () => {
	it('blocks a stranger from reacting or liking an ONLY_ME post, its comment, and its reply without leaking content', async () => {
		const privatePost = makePostDoc({ visibility: 'ONLY_ME' });
		installPostStore(Post, privatePost);

		const endpoints = [
			['post', `/api/forum/${postId}/react`, { emoji: '👍' }],
			['put', `/api/forum/${postId}/like`, {}],
			['put', `/api/forum/${postId}/comments/${commentId}/like`, {}],
			['put', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}/like`, {}],
			['post', `/api/forum/${postId}/comments/${commentId}/react`, { emoji: '❤️' }],
		];

		for (const [method, url, body] of endpoints) {
			const res = await request(app)[method](url)
				.set('Authorization', `Bearer ${strangerToken}`)
				.send(body);
			expect([403, 404]).toContain(res.status);
			expect(res.body.content).toBeUndefined();
		}

		expect(privatePost.reactions).toHaveLength(0);
		expect(privatePost.likedBy).toHaveLength(0);
		expect(privatePost.comments[0].likedBy).toHaveLength(0);
		expect(privatePost.comments[0].reactions).toHaveLength(0);
		expect(privatePost.comments[0].replies[0].likedBy).toHaveLength(0);
		expect(savedNotifications).toHaveLength(0);
	});

	it('blocks a non-friend from reacting to a FRIENDS_ONLY post and blocks private ActivityFeed fallback + global emit', async () => {
		const friendsPost = makePostDoc({ visibility: 'FRIENDS_ONLY' });
		installPostStore(Post, friendsPost);

		const resFriends = await request(app)
			.post(`/api/forum/${postId}/react`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ emoji: '👍' });
		expect([403, 404]).toContain(resFriends.status);
		expect(friendsPost.reactions).toHaveLength(0);

		// ActivityFeed fallback (no Post found) for an ONLY_ME item
		Post.findById.mockResolvedValue(null);
		const privateFeedItem = {
			_id: feedId,
			type: 'match',
			authorId,
			visibility: 'ONLY_ME',
			reactions: [],
			score: 0,
			save: jest.fn().mockResolvedValue(true),
		};
		ActivityFeed.findById.mockResolvedValue(privateFeedItem);

		const resFeedPrivate = await request(app)
			.post(`/api/forum/${feedId}/react`)
			.set('Authorization', `Bearer ${strangerToken}`)
			.send({ emoji: '👍' });
		expect([403, 404]).toContain(resFeedPrivate.status);
		expect(privateFeedItem.reactions).toHaveLength(0);
		expect(mockIo.emit).not.toHaveBeenCalled();

		// ActivityFeed fallback for FRIENDS_ONLY reacted by friend must not use global req.io.emit
		const friendsFeedItem = {
			_id: feedId,
			type: 'match',
			authorId,
			visibility: 'FRIENDS_ONLY',
			reactions: [],
			score: 0,
			save: jest.fn().mockResolvedValue(true),
		};
		ActivityFeed.findById.mockResolvedValue(friendsFeedItem);

		const resFeedFriend = await request(app)
			.post(`/api/forum/${feedId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '👍' });
		expect(resFeedFriend.status).toBe(200);
		expect(mockIo.emit).not.toHaveBeenCalledWith('reactionUpdated', expect.anything());
		expect(mockIo.to).toHaveBeenCalled();
	});
});

describe('Suspect #2: Quarantined and soft-deleted posts remain open to likes and reactions', () => {
	it('rejects likes and reactions on quarantined, flagged, and deleted posts without emitting or notifying', async () => {
		for (const badState of [
			{ status: 'quarantined', isFlagged: true },
			{ status: 'deleted', isFlagged: true },
			{ status: 'active', isFlagged: true },
		]) {
			jest.clearAllMocks();
			const post = makePostDoc(badState);
			installPostStore(Post, post);

			for (const [method, url, body] of [
				['post', `/api/forum/${postId}/react`, { emoji: '👍' }],
				['put', `/api/forum/${postId}/like`, {}],
				['put', `/api/forum/${postId}/comments/${commentId}/like`, {}],
				['put', `/api/forum/${postId}/comments/${commentId}/replies/${replyId}/like`, {}],
				['post', `/api/forum/${postId}/comments/${commentId}/react`, { emoji: '👍' }],
			]) {
				const res = await request(app)[method](url)
					.set('Authorization', `Bearer ${friendToken}`)
					.send(body);
				expect([403, 404]).toContain(res.status);
			}

			expect(post.reactions).toHaveLength(0);
			expect(post.likedBy).toHaveLength(0);
			expect(mockIo.emit).not.toHaveBeenCalled();
		}
	});

	it('rejects reactions on pendingReview ActivityFeed fallback items', async () => {
		Post.findById.mockResolvedValue(null);
		const pendingFeed = {
			_id: feedId,
			type: 'match',
			authorId,
			visibility: 'PUBLIC',
			pendingReview: true,
			reactions: [],
			save: jest.fn().mockResolvedValue(true),
		};
		ActivityFeed.findById.mockResolvedValue(pendingFeed);

		const res = await request(app)
			.post(`/api/forum/${feedId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '👍' });
		expect([403, 404]).toContain(res.status);
		expect(pendingFeed.reactions).toHaveLength(0);
		expect(mockIo.emit).not.toHaveBeenCalled();
	});
});

describe('Suspect #3: Non-atomic read-modify-write loses concurrent reactions and likes', () => {
	it('preserves both users reactions under parallel POST /:postId/react calls via atomic Post.updateOne', async () => {
		const backing = makePostDoc({ reactions: [] });
		installPostStore(Post, backing);

		// Simulate realistic Mongoose findById: each caller gets an independent snapshot,
		// and save() overwrites the backing document after an async tick (lost update if RMW is used).
		const origFindById = Post.findById.getMockImplementation();
		Post.findById.mockImplementation((id) => {
			const doc = origFindById(id);
			if (!doc) return null;
			const snap = makePostDoc({
				...doc.toObject(),
				reactions: (doc.reactions || []).map((r) => ({ ...r })),
				likedBy: [...(doc.likedBy || [])],
			});
			snap.save = jest.fn().mockImplementation(async () => {
				await new Promise((r) => setImmediate(r));
				backing.reactions = snap.reactions.map((r) => ({ ...r }));
				backing.likedBy = [...snap.likedBy];
				return true;
			});
			const query = Promise.resolve(snap);
			query.lean = jest.fn().mockResolvedValue(snap.toObject());
			return query;
		});

		const [resA, resB] = await Promise.all([
			request(app)
				.post(`/api/forum/${postId}/react`)
				.set('Authorization', `Bearer ${friendToken}`)
				.send({ emoji: '👍' }),
			request(app)
				.post(`/api/forum/${postId}/react`)
				.set('Authorization', `Bearer ${userBToken}`)
				.send({ emoji: '❤️' }),
		]);

		expect(resA.status).toBe(200);
		expect(resB.status).toBe(200);
		expect(backing.reactions.map((r) => r.userId)).toEqual(
			expect.arrayContaining([friendId, userBId])
		);
		expect(Post.updateOne).toHaveBeenCalled();
	});

	it('never creates duplicate reactions for the same user under concurrent double-tap POST /:postId/react', async () => {
		const backing = makePostDoc({ reactions: [] });
		installPostStore(Post, backing);

		await Promise.all([
			request(app)
				.post(`/api/forum/${postId}/react`)
				.set('Authorization', `Bearer ${friendToken}`)
				.send({ emoji: '👍' }),
			request(app)
				.post(`/api/forum/${postId}/react`)
				.set('Authorization', `Bearer ${friendToken}`)
				.send({ emoji: '👍' }),
		]);

		const mine = backing.reactions.filter((r) => r.userId === friendId);
		expect(mine.length).toBeLessThanOrEqual(1);
		const pushCalls = Post.updateOne.mock.calls.filter(([, update]) => update && update.$push);
		expect(pushCalls.length).toBeGreaterThan(0);
		pushCalls.forEach(([filter]) => {
			expect(filter['reactions.userId']).toEqual({ $ne: friendId });
		});
	});

	it('preserves both users likes under parallel PUT /:postId/like calls via atomic Post.updateOne', async () => {
		const backing = makePostDoc({ likedBy: [], reactions: [] });
		installPostStore(Post, backing);

		const origFindById = Post.findById.getMockImplementation();
		Post.findById.mockImplementation((id) => {
			const doc = origFindById(id);
			if (!doc) return null;
			const snap = makePostDoc({
				...doc.toObject(),
				likedBy: [...(doc.likedBy || [])],
				reactions: (doc.reactions || []).map((r) => ({ ...r })),
			});
			snap.save = jest.fn().mockImplementation(async () => {
				await new Promise((r) => setImmediate(r));
				backing.likedBy = [...snap.likedBy];
				backing.reactions = snap.reactions.map((r) => ({ ...r }));
				return true;
			});
			const query = Promise.resolve(snap);
			query.lean = jest.fn().mockResolvedValue(snap.toObject());
			return query;
		});

		const [resA, resB] = await Promise.all([
			request(app)
				.put(`/api/forum/${postId}/like`)
				.set('Authorization', `Bearer ${friendToken}`)
				.send({}),
			request(app)
				.put(`/api/forum/${postId}/like`)
				.set('Authorization', `Bearer ${userBToken}`)
				.send({}),
		]);

		expect(resA.status).toBe(200);
		expect(resB.status).toBe(200);
		expect(backing.likedBy).toEqual(expect.arrayContaining([friendId, userBId]));
		expect(Post.updateOne).toHaveBeenCalled();
	});
});

describe('Suspect #4: Disconnected likedBy vs reactions & double-counting in ActivityFeed.score', () => {
	it('keeps reactions in sync with PUT /:postId/like and counts one user only once in ActivityFeed score', async () => {
		const post = makePostDoc({ likedBy: [], reactions: [], comments: [] });
		installPostStore(Post, post);

		const likeRes = await request(app)
			.put(`/api/forum/${postId}/like`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({});
		expect(likeRes.status).toBe(200);
		expect(likeRes.body.reactions).toEqual(
			expect.arrayContaining([expect.objectContaining({ userId: friendId, emoji: '👍' })])
		);

		// ActivityFeed update should count this single user once (score 1, not 3)
		const lastUpdate = ActivityFeed.updateOne.mock.calls.at(-1);
		expect(lastUpdate).toBeDefined();
		expect(lastUpdate[1].$set.score).toBe(1);
	});
});

describe('Suspect #5: reactionType is not validated or canonicalized on post/comment reactions', () => {
	it('derives canonical reactionType from emoji and ignores oversized or mismatched reactionType on post and comment react', async () => {
		const post = makePostDoc({ reactions: [] });
		installPostStore(Post, post);

		const resLong = await request(app)
			.post(`/api/forum/${postId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '👍', reactionType: 'x'.repeat(5000) });
		expect(resLong.status).toBe(200);
		expect(resLong.body.reactions[0].reactionType).toBe('like');

		const resMismatch = await request(app)
			.post(`/api/forum/${postId}/react`)
			.set('Authorization', `Bearer ${userBToken}`)
			.send({ emoji: '👍', reactionType: 'love' });
		expect(resMismatch.status).toBe(200);
		const userBReaction = resMismatch.body.reactions.find((r) => r.userId === userBId);
		expect(userBReaction.reactionType).toBe('like');

		// Comment reaction with mismatched reactionType
		const origFind = Post.findById.getMockImplementation();
		Post.findById.mockImplementation((id) => {
			const d = origFind(id);
			if (!d) return null;
			return Object.assign(Promise.resolve(d), { lean: jest.fn().mockResolvedValue(d.toObject()) });
		});
		Post.updateOne.mockImplementationOnce(async () => ({ modifiedCount: 0 }))
			.mockImplementationOnce(async () => ({ modifiedCount: 0 }))
			.mockImplementationOnce(async (_filter, update) => {
				post.comments[0].reactions.push(update.$push['comments.$[c].reactions']);
				return { modifiedCount: 1 };
			});
		const resComment = await request(app)
			.post(`/api/forum/${postId}/comments/${commentId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '👍', reactionType: 'love' });
		expect(resComment.status).toBe(200);
		expect(resComment.body.reactions[0].reactionType).toBe('like');
	});
});

describe('Suspect #8: hydrateWithPictures and /api/feed do not attach profilePic or current userName to reactions', () => {
	it('hydrates profilePic and updated userName on post, comment, and reply reactions in GET /api/forum/:postId', async () => {
		const post = makePostDoc({
			reactions: [{ userId: friendId, userName: 'Old Friend Name', emoji: '👍', reactionType: 'like' }],
			comments: [
				{
					_id: commentId,
					authorId,
					authorName: 'Author',
					content: 'Hi',
					likedBy: [],
					reactions: [{ userId: friendId, userName: 'Old Friend Name', emoji: '❤️', reactionType: 'love' }],
					replies: [
						{
							_id: replyId,
							authorId,
							authorName: 'Author',
							content: 'Reply',
							likedBy: [],
							reactions: [{ userId: friendId, userName: 'Old Friend Name', emoji: '😂', reactionType: 'haha' }],
						},
					],
				},
			],
		});
		Post.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(post.toObject()) });
		User.find.mockReturnValue({
			select: jest.fn().mockReturnValue({
				lean: jest.fn().mockResolvedValue([
					{ _id: authorId, name: 'Author', profilePic: 'https://cdn.example/author.jpg' },
					{ _id: friendId, name: 'Renamed Friend', profilePic: 'https://cdn.example/friend.jpg' },
				]),
			}),
		});

		const res = await request(app).get(`/api/forum/${postId}`);
		expect(res.status).toBe(200);
		expect(res.body.reactions[0].profilePic).toBe('https://cdn.example/friend.jpg');
		expect(res.body.reactions[0].userName).toBe('Renamed Friend');
		expect(res.body.comments[0].reactions[0].profilePic).toBe('https://cdn.example/friend.jpg');
		expect(res.body.comments[0].reactions[0].userName).toBe('Renamed Friend');
		expect(res.body.comments[0].replies[0].reactions[0].profilePic).toBe('https://cdn.example/friend.jpg');
	});

	it('hydrates reactor profilePic and current userName on GET /api/feed items', async () => {
		const feedRow = {
			_id: feedId,
			type: 'post',
			referenceId: postId,
			authorId,
			authorName: 'Author',
			visibility: 'PUBLIC',
			reactions: [{ userId: friendId, userName: 'Old Friend Name', emoji: '👍', reactionType: 'like' }],
			createdAt: new Date(),
		};
		ActivityFeed.find = jest.fn().mockReturnValue({
			sort: jest.fn().mockReturnValue({
				limit: jest.fn().mockReturnValue({
					lean: jest.fn().mockResolvedValue([feedRow]),
				}),
			}),
		});
		User.find.mockReturnValue({
			select: jest.fn().mockReturnValue({
				lean: jest.fn().mockResolvedValue([
					{ _id: friendId, name: 'Renamed Friend', profilePic: 'https://cdn.example/friend.jpg' },
				]),
			}),
		});

		const res = await request(app)
			.get('/api/feed?tab=latest')
			.set('Authorization', `Bearer ${authorToken}`);
		expect(res.status).toBe(200);
		expect(res.body.feed[0].reactions[0].profilePic).toBe('https://cdn.example/friend.jpg');
		expect(res.body.feed[0].reactions[0].userName).toBe('Renamed Friend');
	});
});

describe('Suspect #10: ActivityFeed score drifts on reseed, fallback reactions, and un-awaited updates', () => {
	it('includes reactions and consistent comment weight in seedFeedIfEmpty score', async () => {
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
						authorName: 'Author',
						title: 'Pinned Post',
						content: 'Body',
						visibility: 'PUBLIC',
						isPinned: true,
						likedBy: [],
						reactions: [
							{ userId: friendId, emoji: '👍' },
							{ userId: userBId, emoji: '❤️' },
						],
						comments: [{ _id: commentId, content: 'Nice' }],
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
			// 2 reactions + 1 comment*2 + 1000 pinned = 1004
			expect(ActivityFeed.create).toHaveBeenCalledWith(
				expect.objectContaining({
					referenceId: postId,
					score: 1004,
				})
			);
		} finally {
			Match.find = origMatchFind;
		}
	});

	it('awaits ActivityFeed.updateOne with updated score before feedCache.invalidateFeed on POST /:postId/react', async () => {
		const post = makePostDoc({ reactions: [], comments: [] });
		installPostStore(Post, post);

		let feedUpdatedBeforeInvalidate = false;
		let updateResolved = false;
		ActivityFeed.updateOne.mockImplementation(async () => {
			await new Promise((r) => setTimeout(r, 20));
			updateResolved = true;
			return { modifiedCount: 1 };
		});
		feedCache.invalidateFeed.mockImplementation(() => {
			if (updateResolved) feedUpdatedBeforeInvalidate = true;
		});

		const res = await request(app)
			.post(`/api/forum/${postId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '👍' });
		expect(res.status).toBe(200);
		expect(feedUpdatedBeforeInvalidate).toBe(true);
		expect(ActivityFeed.updateOne).toHaveBeenCalledWith(
			{ type: 'post', referenceId: postId },
			expect.objectContaining({
				$set: expect.objectContaining({ score: 1 }),
			})
		);
	});

	it('updates feedItem.score when reacting via the ActivityFeed fallback branch', async () => {
		Post.findById.mockResolvedValue(null);
		const matchFeedItem = {
			_id: feedId,
			type: 'match',
			authorId,
			visibility: 'PUBLIC',
			reactions: [],
			score: 0,
			comments: 0,
			likes: 0,
			save: jest.fn().mockResolvedValue(true),
		};
		ActivityFeed.findById.mockResolvedValue(matchFeedItem);

		const res = await request(app)
			.post(`/api/forum/${feedId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '👍' });
		expect(res.status).toBe(200);
		expect(matchFeedItem.score).toBeGreaterThan(0);
	});
});

describe('Suspect #11: tab=top cursor pagination and forum score sorting', () => {
	it('filters GET /api/feed?tab=top&cursor=... by score instead of velocityScore', async () => {
		const cursorId = '681000000000000000000901';
		ActivityFeed.findById.mockResolvedValue({
			_id: cursorId,
			isPinned: false,
			score: 10,
			createdAt: new Date(Date.now() - 48 * 3600 * 1000),
		});
		ActivityFeed.aggregate = jest.fn().mockResolvedValue([]);

		const res = await request(app)
			.get(`/api/feed?tab=top&cursor=${cursorId}`)
			.set('Authorization', `Bearer ${authorToken}`);
		expect(res.status).toBe(200);

		const pipeline = ActivityFeed.aggregate.mock.calls[0][0];
		const pipelineStr = JSON.stringify(pipeline);
		expect(pipelineStr).not.toContain('"velocityScore":{"$lt"');
		expect(pipelineStr).toContain('"score":{"$lt":10}');
	});

	it('defines score on PostSchema and counts likedBy in GET /api/forum?tab=top fallback sorting', async () => {
		const RealPost = jest.requireActual('../models/Post');
		expect(RealPost.schema.path('score')).toBeDefined();

		const likedOnlyPost = {
			_id: '681000000000000000000401',
			authorId,
			visibility: 'PUBLIC',
			likedBy: [friendId, userBId, strangerId],
			reactions: [],
			comments: [],
			createdAt: new Date('2026-11-01T10:00:00Z'),
		};
		const oneReactionPost = {
			_id: '681000000000000000000402',
			authorId,
			visibility: 'PUBLIC',
			likedBy: [],
			reactions: [{ userId: friendId, emoji: '👍' }],
			comments: [],
			createdAt: new Date('2026-11-02T10:00:00Z'),
		};
		Post.find.mockReturnValue({
			sort: jest.fn().mockReturnValue({
				skip: jest.fn().mockReturnValue({
					limit: jest.fn().mockReturnValue({
						lean: jest.fn().mockResolvedValue([oneReactionPost, likedOnlyPost]),
					}),
				}),
			}),
		});

		const res = await request(app).get('/api/forum?tab=top');
		expect(res.status).toBe(200);
		expect(res.body[0]._id).toBe(likedOnlyPost._id);
	});
});

describe('Suspect #12: Comment and reply like endpoints fail with 404 when given an ActivityFeed ID', () => {
	it('resolves ActivityFeed ID for PUT /:feedId/comments/:commentId/like and reply like', async () => {
		const post = makePostDoc();
		installPostStore(Post, post);
		ActivityFeed.findById.mockImplementation(async (id) =>
			String(id) === feedId ? { _id: feedId, type: 'post', referenceId: postId } : null
		);

		const resComment = await request(app)
			.put(`/api/forum/${feedId}/comments/${commentId}/like`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({});
		expect(resComment.status).toBe(200);

		const resReply = await request(app)
			.put(`/api/forum/${feedId}/comments/${commentId}/replies/${replyId}/like`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({});
		expect(resReply.status).toBe(200);
	});
});

describe('Suspect #14: Notification deduplication, comment reaction notifications, and no-io persistence', () => {
	it('deduplicates notifications when a user rapidly adds/removes/re-adds a post reaction', async () => {
		const post = makePostDoc({ reactions: [] });
		installPostStore(Post, post);

		await request(app).post(`/api/forum/${postId}/react`).set('Authorization', `Bearer ${friendToken}`).send({ emoji: '👍' });
		await request(app).post(`/api/forum/${postId}/react`).set('Authorization', `Bearer ${friendToken}`).send({ emoji: '👍' });
		await request(app).post(`/api/forum/${postId}/react`).set('Authorization', `Bearer ${friendToken}`).send({ emoji: '👍' });

		expect(savedNotifications).toHaveLength(1);
	});

	it('notifies comment author on POST /:postId/comments/:commentId/react', async () => {
		const post = makePostDoc();
		installPostStore(Post, post);
		const origFind = Post.findById.getMockImplementation();
		Post.findById.mockImplementation((id) => {
			const d = origFind(id);
			if (!d) return null;
			return Object.assign(Promise.resolve(d), { lean: jest.fn().mockResolvedValue(d.toObject()) });
		});
		Post.updateOne.mockImplementationOnce(async () => ({ modifiedCount: 0 }))
			.mockImplementationOnce(async () => ({ modifiedCount: 0 }))
			.mockImplementationOnce(async (_filter, update) => {
				post.comments[0].reactions.push(update.$push['comments.$[c].reactions']);
				return { modifiedCount: 1 };
			});

		const res = await request(app)
			.post(`/api/forum/${postId}/comments/${commentId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '❤️' });

		expect(res.status).toBe(200);
		expect(savedNotifications).toHaveLength(1);
		expect(savedNotifications[0].targetUserId).toBe(authorId);
	});

	it('still persists reaction notifications to DB even when req.io is absent', async () => {
		const post = makePostDoc({ reactions: [] });
		installPostStore(Post, post);

		const res = await request(appNoIo)
			.post(`/api/forum/${postId}/react`)
			.set('Authorization', `Bearer ${friendToken}`)
			.send({ emoji: '👍' });

		expect(res.status).toBe(200);
		expect(savedNotifications).toHaveLength(1);
		expect(savedNotifications[0].targetUserId).toBe(authorId);
	});
});
