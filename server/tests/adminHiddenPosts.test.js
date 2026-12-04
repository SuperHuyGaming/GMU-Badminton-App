const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

jest.mock('../models/User');
jest.mock('../models/Post');
jest.mock('../models/Reply');
jest.mock('../models/Message');
jest.mock('../models/ActivityFeed');
jest.mock('../utils/feedCache', () => ({
	invalidateFeed: jest.fn(),
}));
jest.mock('../services/spamScan', () => ({
	scanForSpam: jest.fn(),
}));

const adminRoutes = require('../routes/admin');
const Post = require('../models/Post');
const feedCache = require('../utils/feedCache');
const { JWT_SECRET } = require('../config/jwtSecret');

const adminId = '660000000000000000000001';
const userId = '660000000000000000000002';

const adminToken = jwt.sign({ userId: adminId, role: 'admin' }, JWT_SECRET);
const userToken = jwt.sign({ userId, role: 'user' }, JWT_SECRET);

const app = express();
app.use(express.json());
const mockIo = {
	emit: jest.fn(),
	to: jest.fn().mockReturnValue({ emit: jest.fn() }),
};
app.use((req, _res, next) => {
	req.io = mockIo;
	next();
});
app.use('/api/admin', adminRoutes);

function createPostStore(initialDocs) {
	const docs = initialDocs.map((d) => ({ ...d }));
	const lastQueryMeta = {
		filter: null,
		select: null,
		sort: null,
		limit: null,
		lean: false,
	};

	const matchesFilter = (doc, filter = {}) =>
		Object.entries(filter).every(([key, val]) => doc[key] === val);

	const compareValues = (a, b) => {
		const aMissing = a === undefined || a === null;
		const bMissing = b === undefined || b === null;
		if (aMissing && bMissing) return 0;
		if (aMissing) return -1;
		if (bMissing) return 1;
		const aVal = a instanceof Date ? a.getTime() : a;
		const bVal = b instanceof Date ? b.getTime() : b;
		if (aVal < bVal) return -1;
		if (aVal > bVal) return 1;
		return 0;
	};

	Post.find.mockImplementation((filter = {}, projection) => {
		lastQueryMeta.filter = filter;
		lastQueryMeta.select = projection || null;
		lastQueryMeta.sort = null;
		lastQueryMeta.limit = null;
		lastQueryMeta.lean = false;

		const state = {
			selectFields: typeof projection === 'string' ? projection : null,
			sortSpec: null,
			limitCount: null,
			useLean: false,
		};

		const execute = () => {
			let result = docs.filter((d) => matchesFilter(d, filter));
			if (state.sortSpec) {
				const entries = Object.entries(state.sortSpec);
				result = [...result].sort((a, b) => {
					for (const [field, dir] of entries) {
						const cmp = compareValues(a[field], b[field]);
						if (cmp !== 0) return dir < 0 ? -cmp : cmp;
					}
					return 0;
				});
			}
			if (typeof state.limitCount === 'number') {
				result = result.slice(0, state.limitCount);
			}
			if (state.selectFields) {
				const fields = state.selectFields.split(/\s+/).filter(Boolean);
				result = result.map((doc) => {
					const picked = { _id: doc._id };
					for (const f of fields) {
						if (f in doc) picked[f] = doc[f];
					}
					return picked;
				});
			} else {
				result = result.map((doc) => ({ ...doc }));
			}
			return result;
		};

		const query = {
			select(fields) {
				state.selectFields = fields;
				lastQueryMeta.select = fields;
				return query;
			},
			sort(spec) {
				state.sortSpec = spec;
				lastQueryMeta.sort = spec;
				return query;
			},
			limit(n) {
				state.limitCount = n;
				lastQueryMeta.limit = n;
				return query;
			},
			lean() {
				state.useLean = true;
				lastQueryMeta.lean = true;
				return Promise.resolve(execute());
			},
			then(resolve, reject) {
				return Promise.resolve(execute()).then(resolve, reject);
			},
		};

		return query;
	});

	Post.countDocuments.mockImplementation((filter = {}) =>
		Promise.resolve(docs.filter((d) => matchesFilter(d, filter)).length)
	);

	Post.findById.mockImplementation((id) => {
		const doc = docs.find((d) => String(d._id) === String(id));
		if (!doc) return Promise.resolve(null);
		const instance = {
			...doc,
			save: jest.fn().mockImplementation(async () => {
				Object.assign(doc, {
					status: instance.status,
					updatedAt: instance.updatedAt,
				});
				return doc;
			}),
		};
		return Promise.resolve(instance);
	});

	return { docs, lastQueryMeta };
}

describe('Admin Hidden Posts Route (GET /api/admin/hidden-posts)', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	describe('Auth & Admin middleware enforcement', () => {
		it('rejects unauthenticated requests with 401', async () => {
			const res = await request(app).get('/api/admin/hidden-posts');
			expect(res.statusCode).toBe(401);
		});

		it('rejects non-admin users with 403', async () => {
			const res = await request(app)
				.get('/api/admin/hidden-posts')
				.set('Authorization', `Bearer ${userToken}`);
			expect(res.statusCode).toBe(403);
		});
	});

	describe('Listing hidden posts', () => {
		it('lists only status "deleted" posts, newest first, with required fields, collapsed ~140-char excerpt, lean/select/limit 200, and total', async () => {
			const longContent = `  Buy   cheap\n\tshuttles   now! ${'A'.repeat(180)}  `;
			const { lastQueryMeta } = createPostStore([
				{
					_id: '660000000000000000000101',
					title: 'Active Post',
					content: 'Should not appear',
					authorId: userId,
					authorName: 'Regular Player',
					createdAt: new Date('2026-03-15T10:00:00.000Z'),
					visibility: 'PUBLIC',
					status: 'active',
				},
				{
					_id: '660000000000000000000102',
					title: 'Quarantined Post',
					content: 'Also should not appear',
					authorId: userId,
					authorName: 'Flagged Player',
					createdAt: new Date('2026-03-16T10:00:00.000Z'),
					visibility: 'PUBLIC',
					status: 'quarantined',
				},
				{
					_id: '660000000000000000000103',
					title: 'Older Hidden Post',
					content: longContent,
					authorId: '660000000000000000000201',
					authorName: 'Spammer One',
					createdAt: new Date('2026-03-10T09:00:00.000Z'),
					visibility: 'FRIENDS_ONLY',
					status: 'deleted',
					comments: [{ content: 'huge comment payload' }],
				},
				{
					_id: '660000000000000000000104',
					title: 'Newer Hidden Post',
					content: 'Line one\n\n   line   two\tline three',
					authorId: '660000000000000000000202',
					authorName: 'Spammer Two',
					createdAt: new Date('2026-03-12T15:30:00.000Z'),
					updatedAt: new Date('2026-03-14T18:00:00.000Z'),
					visibility: 'PUBLIC',
					status: 'deleted',
				},
			]);

			const res = await request(app)
				.get('/api/admin/hidden-posts')
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			expect(lastQueryMeta.filter).toEqual({ status: 'deleted' });
			expect(lastQueryMeta.lean).toBe(true);
			expect(lastQueryMeta.limit).toBe(200);
			expect(typeof lastQueryMeta.select).toBe('string');
			expect(lastQueryMeta.select).not.toMatch(/\bcomments\b/);

			expect(res.body.total).toBe(2);
			expect(res.body.items).toHaveLength(2);

			// Newest first
			expect(res.body.items[0]).toEqual({
				id: '660000000000000000000104',
				title: 'Newer Hidden Post',
				excerpt: 'Line one line two line three',
				authorId: '660000000000000000000202',
				authorName: 'Spammer Two',
				createdAt: '2026-03-12T15:30:00.000Z',
				hiddenAt: '2026-03-14T18:00:00.000Z',
				visibility: 'PUBLIC',
			});

			const second = res.body.items[1];
			expect(second).toMatchObject({
				id: '660000000000000000000103',
				title: 'Older Hidden Post',
				authorId: '660000000000000000000201',
				authorName: 'Spammer One',
				createdAt: '2026-03-10T09:00:00.000Z',
				visibility: 'FRIENDS_ONLY',
			});
			expect('hiddenAt' in second).toBe(true);
			expect(second.excerpt).toMatch(/^Buy cheap shuttles now! A+$/);
			expect(second.excerpt.length).toBeLessThanOrEqual(140);
			expect(second.excerpt.length).toBeGreaterThanOrEqual(135);
		});

		it('caps returned items at 200 while total reports full hidden count', async () => {
			const manyDeleted = Array.from({ length: 205 }, (_, i) => ({
				_id: `660000000000000000001${String(i).padStart(3, '0')}`,
				title: `Hidden #${i}`,
				content: `Spam content ${i}`,
				authorId: userId,
				authorName: 'Bulk Bot',
				createdAt: new Date(Date.UTC(2026, 2, 1, 0, i)),
				visibility: 'PUBLIC',
				status: 'deleted',
			}));
			createPostStore(manyDeleted);

			const res = await request(app)
				.get('/api/admin/hidden-posts')
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			expect(res.body.items).toHaveLength(200);
			expect(res.body.total).toBe(205);
			expect(res.body.items[0].title).toBe('Hidden #204');
		});

		it('returns empty list and total 0 when no posts are hidden', async () => {
			createPostStore([
				{
					_id: '660000000000000000000110',
					title: 'Active only',
					content: 'Healthy post',
					authorId: userId,
					authorName: 'Player',
					createdAt: new Date('2026-03-10T09:00:00.000Z'),
					visibility: 'PUBLIC',
					status: 'active',
				},
			]);

			const res = await request(app)
				.get('/api/admin/hidden-posts')
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			expect(res.body).toEqual({ items: [], total: 0 });
		});

		it('returns 500 when database query fails', async () => {
			Post.find.mockImplementation(() => {
				throw new Error('db failure');
			});

			const res = await request(app)
				.get('/api/admin/hidden-posts')
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(500);
		});
	});

	describe('Restoring a hidden post removes it from GET /api/admin/hidden-posts', () => {
		it('removes the restored post from subsequent hidden-posts responses and updates total', async () => {
			const hiddenA = '660000000000000000000301';
			const hiddenB = '660000000000000000000302';

			createPostStore([
				{
					_id: hiddenA,
					title: 'First Hidden',
					content: 'First spam body',
					authorId: userId,
					authorName: 'Alice',
					createdAt: new Date('2026-03-11T10:00:00.000Z'),
					visibility: 'PUBLIC',
					status: 'deleted',
				},
				{
					_id: hiddenB,
					title: 'Second Hidden',
					content: 'Second spam body',
					authorId: userId,
					authorName: 'Bob',
					createdAt: new Date('2026-03-12T10:00:00.000Z'),
					visibility: 'PUBLIC',
					status: 'deleted',
				},
			]);

			const beforeRes = await request(app)
				.get('/api/admin/hidden-posts')
				.set('Authorization', `Bearer ${adminToken}`);
			expect(beforeRes.statusCode).toBe(200);
			expect(beforeRes.body.total).toBe(2);
			expect(beforeRes.body.items.map((p) => p.id)).toEqual([hiddenB, hiddenA]);

			const restoreRes = await request(app)
				.put(`/api/admin/posts/${hiddenB}/restore`)
				.set('Authorization', `Bearer ${adminToken}`);
			expect(restoreRes.statusCode).toBe(200);
			expect(restoreRes.body).toMatchObject({ id: hiddenB, status: 'active' });
			expect(feedCache.invalidateFeed).toHaveBeenCalled();

			const afterRes = await request(app)
				.get('/api/admin/hidden-posts')
				.set('Authorization', `Bearer ${adminToken}`);
			expect(afterRes.statusCode).toBe(200);
			expect(afterRes.body.total).toBe(1);
			expect(afterRes.body.items.map((p) => p.id)).toEqual([hiddenA]);
		});
	});

	describe('When a post was hidden', () => {
		const postId = '660000000000000000000099';

		it('records hiddenAt when an admin hides a post, so the list can sort by hide time', async () => {
			Post.findById.mockResolvedValue({ _id: postId, status: 'active' });
			Post.findByIdAndUpdate.mockResolvedValue({ _id: postId, status: 'deleted' });

			const before = Date.now();
			const res = await request(app).delete(`/api/admin/posts/${postId}`).set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			const [, update] = Post.findByIdAndUpdate.mock.calls[0];
			expect(update.status).toBe('deleted');
			expect(update.hiddenAt).toBeInstanceOf(Date);
			expect(update.hiddenAt.getTime()).toBeGreaterThanOrEqual(before);
		});

		it('clears hiddenAt when the post is restored', async () => {
			const doc = { _id: postId, status: 'deleted', hiddenAt: new Date(), save: jest.fn().mockResolvedValue(undefined) };
			Post.findById.mockResolvedValue(doc);

			const res = await request(app).put(`/api/admin/posts/${postId}/restore`).set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			expect(doc.status).toBe('active');
			expect(doc.hiddenAt).toBeNull();
			expect(doc.save).toHaveBeenCalled();
		});
	});
});
