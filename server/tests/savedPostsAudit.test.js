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
jest.mock('../utils/feedCache', () => ({
	get: jest.fn().mockReturnValue(null),
	set: jest.fn().mockReturnValue('W/"etag-saved"'),
	invalidateFeed: jest.fn(),
	invalidateUserFeeds: jest.fn(),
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

const forumRoutes = require('../routes/forum');
const feedRoutes = require('../routes/feed');
const { router: profileRoutes } = require('../routes/profile');
const adminRoutes = require('../routes/admin');
const Post = require('../models/Post');
const ActivityFeed = require('../models/ActivityFeed');
const User = require('../models/User');
const { JWT_SECRET } = require('../config/jwtSecret');
const { installPostStore, resetPostStore } = require('./helpers/inMemoryPostStore');

const aliceId = '684000000000000000000001';
const bobId = '684000000000000000000002';
const strangerId = '684000000000000000000003';
const adminId = '684000000000000000000004';

const publicPostId = '684000000000000000000101';
const onlyMePostId = '684000000000000000000102';
const friendsOnlyPostId = '684000000000000000000103';
const quarantinedPostId = '684000000000000000000104';
const deletedPostId = '684000000000000000000105';
const nonexistentPostId = '684000000000000000000106';
const activityFeedId = '684000000000000000000201';
const postNewId = '684000000000000000000111';
const postOldId = '684000000000000000000112';
const feedNewId = '684000000000000000000211';
const feedOldId = '684000000000000000000212';

const tokenFor = (id, name, role = 'user') =>
	jwt.sign({ id, userId: id, role, name }, JWT_SECRET);

const aliceToken = tokenFor(aliceId, 'Bot Alice');
const bobToken = tokenFor(bobId, 'Bot Bob');
const strangerToken = tokenFor(strangerId, 'Stranger Sam');
const adminToken = tokenFor(adminId, 'Club Admin', 'admin');

const mockIo = {
	emit: jest.fn(),
	to: jest.fn().mockReturnValue({ emit: jest.fn() }),
	except: jest.fn().mockReturnValue({ emit: jest.fn() }),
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
app.use('/api/profile', profileRoutes);
app.use('/api/admin', adminRoutes);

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

const makePost = (overrides = {}) => ({
	_id: publicPostId,
	authorId: aliceId,
	authorName: 'Bot Alice',
	title: 'Public Post',
	content: 'Public body',
	category: 'general',
	visibility: 'PUBLIC',
	status: 'active',
	isFlagged: false,
	pendingReview: false,
	likedBy: [],
	reactions: [],
	comments: [],
	createdAt: new Date('2026-05-01T12:00:00Z'),
	...overrides,
});

const makeUser = (overrides = {}) => {
	const u = {
		_id: bobId,
		name: 'Bot Bob',
		role: 'user',
		skillLevel: 'C Level',
		friends: [aliceId],
		bookmarkedPosts: [],
		savedPosts: [],
		...overrides,
	};
	u.save = jest.fn().mockResolvedValue(true);
	u.toObject = function () {
		const { save: _s, toObject: _t, ...rest } = this;
		return { ...rest };
	};
	return u;
};

let userDirectory = {};

const installUserMocks = (usersObj) => {
	userDirectory = usersObj;
	const docs = Object.values(usersObj);
	installPostStore(User, docs);
	const rawFindById = User.findById.getMockImplementation();
	User.findById.mockImplementation((id) => {
		const doc = rawFindById(id);
		const q = mockChainableQuery(doc);
		q.select = jest.fn((proj) => {
			if (doc && typeof proj === 'string') {
				const excluded = proj
					.split(/\s+/)
					.filter((t) => t.startsWith('-'))
					.map((t) => t.slice(1));
				if (excluded.length > 0) {
					const filtered = { ...(typeof doc.toObject === 'function' ? doc.toObject() : doc) };
					excluded.forEach((f) => delete filtered[f]);
					return mockChainableQuery(filtered);
				}
			}
			return mockChainableQuery(doc);
		});
		return q;
	});
	User.find.mockImplementation((filter) => {
		const ids = filter?._id?.$in ? filter._id.$in.map(String) : Object.keys(userDirectory);
		const matched = ids.map((id) => userDirectory[id]).filter(Boolean);
		const q = mockChainableQuery(matched);
		q.select = jest.fn((proj) => {
			if (typeof proj === 'string') {
				const excluded = proj
					.split(/\s+/)
					.filter((t) => t.startsWith('-'))
					.map((t) => t.slice(1));
				if (excluded.length > 0) {
					const filtered = matched.map((d) => {
						const copy = { ...(typeof d.toObject === 'function' ? d.toObject() : d) };
						excluded.forEach((f) => delete copy[f]);
						return copy;
					});
					return mockChainableQuery(filtered);
				}
			}
			return mockChainableQuery(matched);
		});
		return q;
	});
};

beforeEach(() => {
	jest.clearAllMocks();
	resetPostStore(Post);
	resetPostStore(User);

	installUserMocks({
		[aliceId]: makeUser({ _id: aliceId, name: 'Bot Alice', friends: [bobId] }),
		[bobId]: makeUser({ _id: bobId, name: 'Bot Bob', friends: [aliceId] }),
		[strangerId]: makeUser({ _id: strangerId, name: 'Stranger Sam', friends: [] }),
		[adminId]: makeUser({ _id: adminId, name: 'Club Admin', role: 'admin', friends: [] }),
	});

	ActivityFeed.findById.mockResolvedValue(null);
	ActivityFeed.find.mockImplementation(() => mockChainableQuery([]));
	Post.find.mockImplementation(() => mockChainableQuery([]));
	Post.findById.mockImplementation(() => mockChainableQuery(null));
});

afterEach(() => {
	resetPostStore(Post);
	resetPostStore(User);
});

describe('Suspect #1: handleBookmarkToggle validates visibility/interactability, resolves ActivityFeed._id, and still allows unsaving removed posts', () => {
	it('rejects saving ONLY_ME, non-friend FRIENDS_ONLY, quarantined, deleted, and nonexistent posts', async () => {
		const onlyMe = makePost({ _id: onlyMePostId, visibility: 'ONLY_ME' });
		const friendsOnly = makePost({ _id: friendsOnlyPostId, visibility: 'FRIENDS_ONLY' });
		const quarantined = makePost({ _id: quarantinedPostId, status: 'quarantined', isFlagged: true });
		const softDeleted = makePost({ _id: deletedPostId, status: 'deleted' });
		installPostStore(Post, [onlyMe, friendsOnly, quarantined, softDeleted]);

		const resOnlyMe = await request(app)
			.put(`/api/forum/${onlyMePostId}/bookmark`)
			.set('Authorization', `Bearer ${strangerToken}`);
		expect(resOnlyMe.status).toBe(404);

		const resFriendsOnly = await request(app)
			.put(`/api/forum/${friendsOnlyPostId}/bookmark`)
			.set('Authorization', `Bearer ${strangerToken}`);
		expect(resFriendsOnly.status).toBe(404);

		const resQuarantined = await request(app)
			.put(`/api/forum/${quarantinedPostId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(resQuarantined.status).toBe(403);

		const resDeleted = await request(app)
			.put(`/api/forum/${deletedPostId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(resDeleted.status).toBe(403);

		const resMissing = await request(app)
			.put(`/api/forum/${nonexistentPostId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(resMissing.status).toBe(404);

		expect(userDirectory[strangerId].bookmarkedPosts).toEqual([]);
		expect(userDirectory[bobId].bookmarkedPosts).toEqual([]);
	});

	it('resolves an ActivityFeed._id to the canonical Post._id when saving', async () => {
		const pub = makePost({ _id: publicPostId, visibility: 'PUBLIC' });
		installPostStore(Post, [pub]);
		ActivityFeed.findById.mockResolvedValue({ _id: activityFeedId, type: 'post', referenceId: publicPostId });

		const res = await request(app)
			.put(`/api/forum/${activityFeedId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);

		expect(res.status).toBe(200);
		expect(res.body.isBookmarked).toBe(true);
		expect(res.body.bookmarkedPosts.map(String)).toContain(publicPostId);
		expect(res.body.bookmarkedPosts.map(String)).not.toContain(activityFeedId);
		expect(userDirectory[bobId].bookmarkedPosts.map(String)).toContain(publicPostId);
		expect(userDirectory[bobId].bookmarkedPosts.map(String)).not.toContain(activityFeedId);
	});

	it('allows unsaving an already-bookmarked post even if it was later deleted or made ONLY_ME', async () => {
		const onlyMe = makePost({ _id: onlyMePostId, visibility: 'ONLY_ME' });
		installPostStore(Post, [onlyMe]);
		userDirectory[strangerId].bookmarkedPosts = [onlyMePostId, nonexistentPostId];
		userDirectory[strangerId].savedPosts = [onlyMePostId, nonexistentPostId];

		const resPrivate = await request(app)
			.put(`/api/forum/${onlyMePostId}/bookmark`)
			.set('Authorization', `Bearer ${strangerToken}`);
		expect(resPrivate.status).toBe(200);
		expect(resPrivate.body.isBookmarked).toBe(false);

		const resGone = await request(app)
			.put(`/api/forum/${nonexistentPostId}/bookmark`)
			.set('Authorization', `Bearer ${strangerToken}`);
		expect(resGone.status).toBe(200);
		expect(resGone.body.isBookmarked).toBe(false);
		expect(userDirectory[strangerId].bookmarkedPosts).toEqual([]);
		expect(userDirectory[strangerId].savedPosts).toEqual([]);
	});
});

describe('Suspect #2: GET /api/forum/saved must not leak ONLY_ME or unfriended FRIENDS_ONLY posts', () => {
	it('filters out ONLY_ME and non-friend FRIENDS_ONLY posts from GET /api/forum/saved', async () => {
		const onlyMe = makePost({ _id: onlyMePostId, authorId: aliceId, visibility: 'ONLY_ME', title: 'Secret OnlyMe' });
		const friendsOnly = makePost({ _id: friendsOnlyPostId, authorId: aliceId, visibility: 'FRIENDS_ONLY', title: 'Secret Friends' });
		const pub = makePost({ _id: publicPostId, authorId: aliceId, visibility: 'PUBLIC', title: 'Public Allowed' });

		userDirectory[strangerId].savedPosts = [onlyMePostId, friendsOnlyPostId, publicPostId];
		userDirectory[strangerId].bookmarkedPosts = [onlyMePostId, friendsOnlyPostId, publicPostId];
		Post.find.mockImplementation(() => mockChainableQuery([onlyMe, friendsOnly, pub]));

		const res = await request(app)
			.get('/api/forum/saved')
			.set('Authorization', `Bearer ${strangerToken}`);

		expect(res.status).toBe(200);
		expect(res.body.map((p) => p._id)).toEqual([publicPostId]);
		expect(JSON.stringify(res.body)).not.toContain('Secret OnlyMe');
		expect(JSON.stringify(res.body)).not.toContain('Secret Friends');
	});
});

describe('Suspect #3: GET /api/forum/bookmarks/:userId filters private/quarantined/deleted posts, merges savedPosts, and is strictly owner-only', () => {
	it('filters out ONLY_ME, non-friend FRIENDS_ONLY, quarantined, and soft-deleted posts and merges savedPosts', async () => {
		const onlyMe = makePost({ _id: onlyMePostId, authorId: aliceId, visibility: 'ONLY_ME', title: 'Private' });
		const friendsOnly = makePost({ _id: friendsOnlyPostId, authorId: aliceId, visibility: 'FRIENDS_ONLY', title: 'FriendsOnly' });
		const quarantined = makePost({ _id: quarantinedPostId, authorId: aliceId, status: 'quarantined', isFlagged: true, title: 'Quarantined' });
		const softDeleted = makePost({ _id: deletedPostId, authorId: aliceId, status: 'deleted', title: 'Deleted' });
		const savedOnlyPub = makePost({ _id: publicPostId, authorId: aliceId, visibility: 'PUBLIC', title: 'SavedOnlyPublic' });

		userDirectory[strangerId].bookmarkedPosts = [onlyMePostId, friendsOnlyPostId, quarantinedPostId, deletedPostId];
		userDirectory[strangerId].savedPosts = [publicPostId];

		// If route still uses populate('bookmarkedPosts'), simulate returning all 4 populated docs
		const origFindById = User.findById.getMockImplementation();
		User.findById.mockImplementation((id) => {
			const q = origFindById(id);
			if (String(id) === strangerId) {
				q.populate = jest.fn().mockResolvedValue({
					...userDirectory[strangerId],
					bookmarkedPosts: [onlyMe, friendsOnly, quarantined, softDeleted],
				});
			}
			return q;
		});
		Post.find.mockImplementation(() => mockChainableQuery([onlyMe, friendsOnly, quarantined, softDeleted, savedOnlyPub]));

		const res = await request(app)
			.get(`/api/forum/bookmarks/${strangerId}`)
			.set('Authorization', `Bearer ${strangerToken}`);

		expect(res.status).toBe(200);
		expect(res.body.map((p) => p._id)).toEqual([publicPostId]);
	});

	it('forbids both other users AND admins from reading another user bookmarks', async () => {
		const resOther = await request(app)
			.get(`/api/forum/bookmarks/${aliceId}`)
			.set('Authorization', `Bearer ${strangerToken}`);
		expect(resOther.status).toBe(403);

		const resAdmin = await request(app)
			.get(`/api/forum/bookmarks/${aliceId}`)
			.set('Authorization', `Bearer ${adminToken}`);
		expect(resAdmin.status).toBe(403);
	});
});

describe('Suspect #4: No endpoint or broadcast may expose another user saved list', () => {
	it('GET /api/profile/:id excludes bookmarkedPosts and savedPosts', async () => {
		userDirectory[aliceId].bookmarkedPosts = [publicPostId];
		userDirectory[aliceId].savedPosts = [publicPostId];

		const res = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${bobToken}`);

		expect(res.status).toBe(200);
		expect(res.body.bookmarkedPosts).toBeUndefined();
		expect(res.body.savedPosts).toBeUndefined();
	});

	it('PUT /api/profile strips bookmarkedPosts and savedPosts from the socket profileUpdated broadcast', async () => {
		const updatedAlice = makeUser({
			_id: aliceId,
			name: 'Bot Alice',
			bio: 'New bio',
			bookmarkedPosts: [publicPostId],
			savedPosts: [publicPostId],
		});
		User.findByIdAndUpdate.mockReturnValue(mockChainableQuery(updatedAlice));

		const res = await request(app)
			.put('/api/profile')
			.set('Authorization', `Bearer ${aliceToken}`)
			.send({ bio: 'New bio' });

		expect(res.status).toBe(200);
		expect(mockIo.emit).toHaveBeenCalledWith('profileUpdated', expect.any(Object));
		const broadcastPayload = mockIo.emit.mock.calls.find(([evt]) => evt === 'profileUpdated')[1];
		expect(broadcastPayload.bookmarkedPosts).toBeUndefined();
		expect(broadcastPayload.savedPosts).toBeUndefined();
	});

	it('GET /api/admin/users excludes bookmarkedPosts and savedPosts', async () => {
		userDirectory[aliceId].bookmarkedPosts = [publicPostId];
		userDirectory[aliceId].savedPosts = [publicPostId];

		const res = await request(app)
			.get('/api/admin/users')
			.set('Authorization', `Bearer ${adminToken}`);

		expect(res.status).toBe(200);
		const aliceRow = res.body.items.find((u) => String(u._id) === aliceId);
		expect(aliceRow).toBeDefined();
		expect(aliceRow.bookmarkedPosts).toBeUndefined();
		expect(aliceRow.savedPosts).toBeUndefined();
	});
});

describe('Suspect #7: Saved list ordering (most-recently-saved first) and cursor pagination with equal-createdAt ties', () => {
	it('returns most-recently-saved post first across /api/feed?tab=saved, /api/forum/saved, /api/forum?tab=saved, and /api/forum/bookmarks/:userId', async () => {
		// User saved postNew (created May 2) first, then saved postOld (created May 1) second -> postOld must come FIRST.
		userDirectory[bobId].bookmarkedPosts = [postNewId, postOldId];
		userDirectory[bobId].savedPosts = [postNewId, postOldId];

		const postNew = makePost({ _id: postNewId, title: 'Newer Created', createdAt: new Date('2026-05-02T12:00:00Z') });
		const postOld = makePost({ _id: postOldId, title: 'Older Created Saved Later', createdAt: new Date('2026-05-01T12:00:00Z') });

		const feedNew = { _id: feedNewId, type: 'post', referenceId: postNewId, authorId: aliceId, visibility: 'PUBLIC', title: 'Newer Created', createdAt: new Date('2026-05-02T12:00:00Z') };
		const feedOld = { _id: feedOldId, type: 'post', referenceId: postOldId, authorId: aliceId, visibility: 'PUBLIC', title: 'Older Created Saved Later', createdAt: new Date('2026-05-01T12:00:00Z') };

		// Simulate MongoDB sorting by createdAt: -1 (returning feedNew/postNew first)
		ActivityFeed.find.mockImplementation(() => mockChainableQuery([feedNew, feedOld]));
		Post.find.mockImplementation(() => mockChainableQuery([postNew, postOld]));

		const feedRes = await request(app)
			.get('/api/feed?tab=saved')
			.set('Authorization', `Bearer ${bobToken}`);
		expect(feedRes.status).toBe(200);
		expect(feedRes.body.feed.map((i) => String(i.referenceId))).toEqual([postOldId, postNewId]);

		const forumSavedRes = await request(app)
			.get('/api/forum/saved')
			.set('Authorization', `Bearer ${bobToken}`);
		expect(forumSavedRes.status).toBe(200);
		expect(forumSavedRes.body.map((p) => String(p._id))).toEqual([postOldId, postNewId]);

		const forumTabRes = await request(app)
			.get('/api/forum?tab=saved')
			.set('Authorization', `Bearer ${bobToken}`);
		expect(forumTabRes.status).toBe(200);
		expect(forumTabRes.body.map((p) => String(p._id))).toEqual([postOldId, postNewId]);

		const origFindById = User.findById.getMockImplementation();
		User.findById.mockImplementation((id) => {
			const q = origFindById(id);
			if (String(id) === bobId) {
				q.populate = jest.fn().mockResolvedValue({
					...userDirectory[bobId],
					bookmarkedPosts: [postNew, postOld],
				});
			}
			return q;
		});
		const bookmarksRes = await request(app)
			.get(`/api/forum/bookmarks/${bobId}`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(bookmarksRes.status).toBe(200);
		expect(bookmarksRes.body.map((p) => String(p._id))).toEqual([postOldId, postNewId]);
	});

	it('paginates GET /api/feed?tab=saved without dropping items that share the exact same createdAt', async () => {
		const sameTime = new Date('2026-05-05T10:00:00.000Z');
		userDirectory[bobId].bookmarkedPosts = [postNewId, postOldId];
		userDirectory[bobId].savedPosts = [postNewId, postOldId];

		const feedA = { _id: feedOldId, type: 'post', referenceId: postOldId, authorId: aliceId, visibility: 'PUBLIC', createdAt: sameTime };
		const feedB = { _id: feedNewId, type: 'post', referenceId: postNewId, authorId: aliceId, visibility: 'PUBLIC', createdAt: sameTime };
		const allRows = [feedA, feedB];

		ActivityFeed.findById.mockImplementation((id) => Promise.resolve(allRows.find((r) => String(r._id) === String(id)) || null));
		ActivityFeed.find.mockImplementation((matchStage) => {
			let rows = [...allRows];
			if (matchStage?.referenceId?.$in) {
				const allowed = new Set(matchStage.referenceId.$in.map(String));
				rows = rows.filter((r) => allowed.has(String(r.referenceId)));
			}
			if (matchStage?.createdAt?.$lt) {
				rows = rows.filter((r) => r.createdAt < matchStage.createdAt.$lt);
			}
			return mockChainableQuery(rows);
		});

		const page1 = await request(app)
			.get('/api/feed?tab=saved&limit=1')
			.set('Authorization', `Bearer ${bobToken}`);
		expect(page1.status).toBe(200);
		expect(page1.body.feed.map((i) => String(i.referenceId))).toEqual([postOldId]);
		expect(page1.body.hasMore).toBe(true);
		expect(page1.body.nextCursor).toBe(feedOldId);

		const page2 = await request(app)
			.get(`/api/feed?tab=saved&limit=1&cursor=${page1.body.nextCursor}`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(page2.status).toBe(200);
		expect(page2.body.feed.map((i) => String(i.referenceId))).toEqual([postNewId]);
		expect(page2.body.hasMore).toBe(false);
	});
});

describe('Suspect #9 (server): Dual savedPosts/bookmarkedPosts desync in toggle and feed response', () => {
	it('unsaves a post present only in savedPosts (not bookmarkedPosts) and empties both arrays', async () => {
		const pub = makePost({ _id: publicPostId });
		installPostStore(Post, [pub]);
		userDirectory[bobId].bookmarkedPosts = [];
		userDirectory[bobId].savedPosts = [publicPostId];

		const res = await request(app)
			.put(`/api/forum/${publicPostId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);

		expect(res.status).toBe(200);
		expect(res.body.isBookmarked).toBe(false);
		expect(res.body.isSaved).toBe(false);
		expect(userDirectory[bobId].bookmarkedPosts).toEqual([]);
		expect(userDirectory[bobId].savedPosts).toEqual([]);
	});

	it('returns merged bookmarkedPosts and savedPosts in GET /api/feed responses', async () => {
		userDirectory[bobId].bookmarkedPosts = [];
		userDirectory[bobId].savedPosts = [publicPostId];
		ActivityFeed.find.mockImplementation(() => mockChainableQuery([
			{ _id: activityFeedId, type: 'post', referenceId: publicPostId, authorId: aliceId, visibility: 'PUBLIC', createdAt: new Date() },
		]));

		const res = await request(app)
			.get('/api/feed?tab=saved')
			.set('Authorization', `Bearer ${bobToken}`);

		expect(res.status).toBe(200);
		expect(res.body.bookmarkedPosts.map(String)).toContain(publicPostId);
		expect(res.body.savedPosts.map(String)).toContain(publicPostId);
	});
});

describe('Suspect #12: Author own quarantined/pendingReview post must not appear in GET /api/feed?tab=saved', () => {
	it('sets pendingReview: { $ne: true } in the ActivityFeed matchStage for tab=saved', async () => {
		userDirectory[aliceId].bookmarkedPosts = [quarantinedPostId];
		userDirectory[aliceId].savedPosts = [quarantinedPostId];

		const capturedFilters = [];
		ActivityFeed.find.mockImplementation((matchStage) => {
			capturedFilters.push(matchStage);
			const row = {
				_id: activityFeedId,
				type: 'post',
				referenceId: quarantinedPostId,
				authorId: aliceId,
				visibility: 'PUBLIC',
				pendingReview: true,
				createdAt: new Date(),
			};
			// Evaluate pendingReview exclusion realistically
			const excludedByPending = matchStage.pendingReview && matchStage.pendingReview.$ne === true;
			return mockChainableQuery(excludedByPending ? [] : [row]);
		});

		const res = await request(app)
			.get('/api/feed?tab=saved')
			.set('Authorization', `Bearer ${aliceToken}`);

		expect(res.status).toBe(200);
		expect(capturedFilters[0].pendingReview).toEqual({ $ne: true });
		expect(res.body.feed).toEqual([]);
	});
});

describe('Suspect #13 (server): GET /api/forum/:postId includes isBookmarked for authenticated viewers', () => {
	it('returns isBookmarked: true when the viewer has saved the post and false otherwise', async () => {
		const pub = makePost({ _id: publicPostId, visibility: 'PUBLIC' });
		installPostStore(Post, [pub]);
		userDirectory[bobId].savedPosts = [publicPostId];
		userDirectory[bobId].bookmarkedPosts = [];

		const resBob = await request(app)
			.get(`/api/forum/${publicPostId}`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(resBob.status).toBe(200);
		expect(resBob.body.isBookmarked).toBe(true);

		const resStranger = await request(app)
			.get(`/api/forum/${publicPostId}`)
			.set('Authorization', `Bearer ${strangerToken}`);
		expect(resStranger.status).toBe(200);
		expect(resStranger.body.isBookmarked).toBe(false);
	});
});

describe('Suspect #15 (server): handleBookmarkToggle uses atomic update instead of non-atomic user.save()', () => {
	it('performs atomic User.findOneAndUpdate without calling user.save()', async () => {
		const pub = makePost({ _id: publicPostId, visibility: 'PUBLIC' });
		installPostStore(Post, [pub]);

		const res = await request(app)
			.put(`/api/forum/${publicPostId}/bookmark`)
			.set('Authorization', `Bearer ${bobToken}`);

		expect(res.status).toBe(200);
		expect(res.body.isBookmarked).toBe(true);
		expect(User.findOneAndUpdate).toHaveBeenCalled();
		expect(userDirectory[bobId].save).not.toHaveBeenCalled();
	});
});
