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
const User = require('../models/User');
const Post = require('../models/Post');
const Reply = require('../models/Reply');
const ActivityFeed = require('../models/ActivityFeed');
const feedCache = require('../utils/feedCache');
const { scanForSpam } = require('../services/spamScan');
const { JWT_SECRET } = require('../config/jwtSecret');

const adminId = '660000000000000000000001';
const userId = '660000000000000000000002';
const postId = '660000000000000000000010';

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

describe('Admin Spam Check Routes', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	describe('Auth & Admin middleware enforcement', () => {
		it('rejects unauthenticated requests with 401', async () => {
			expect((await request(app).get('/api/admin/spam-report')).statusCode).toBe(401);
			expect((await request(app).put(`/api/admin/posts/${postId}/restore`)).statusCode).toBe(401);
		});

		it('rejects non-admin users with 403', async () => {
			expect(
				(await request(app).get('/api/admin/spam-report').set('Authorization', `Bearer ${userToken}`)).statusCode
			).toBe(403);
			expect(
				(await request(app).put(`/api/admin/posts/${postId}/restore`).set('Authorization', `Bearer ${userToken}`))
					.statusCode
			).toBe(403);
		});
	});

	describe('GET /api/admin/spam-report', () => {
		it('returns scan results and scannedAt timestamp', async () => {
			scanForSpam.mockResolvedValue({
				items: [
					{
						kind: 'post',
						id: postId,
						postId,
						authorId: userId,
						authorName: 'Bot Alice',
						reasons: ['crypto-spam'],
						excerpt: 'Buy BTC now',
						createdAt: '2026-03-01T10:00:00.000Z',
						visibility: 'PUBLIC',
						status: 'active',
					},
				],
				accounts: [
					{
						id: userId,
						name: 'Bot Alice',
						reasons: ['bot-account'],
						hidden: false,
						createdAt: '2026-02-01T10:00:00.000Z',
					},
				],
				skippedDeleted: 2,
			});

			const res = await request(app)
				.get('/api/admin/spam-report')
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			expect(scanForSpam).toHaveBeenCalledWith({ User, Post, Reply });
			expect(res.body.items).toHaveLength(1);
			expect(res.body.accounts).toBeUndefined();
			expect(res.body.skippedDeleted).toBe(2);
			expect(typeof res.body.scannedAt).toBe('string');
			expect(Number.isNaN(Date.parse(res.body.scannedAt))).toBe(false);
		});

		it('returns 500 when scanForSpam throws', async () => {
			scanForSpam.mockRejectedValue(new Error('db failure'));

			const res = await request(app)
				.get('/api/admin/spam-report')
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(500);
		});
	});

	describe('PUT /api/admin/posts/:id/restore', () => {
		it('returns 400 for invalid post ObjectId', async () => {
			const res = await request(app)
				.put('/api/admin/posts/bad-id/restore')
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(400);
		});

		it('returns 404 when post is not found', async () => {
			Post.findById.mockResolvedValue(null);

			const res = await request(app)
				.put(`/api/admin/posts/${postId}/restore`)
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(404);
		});

		it.each(['active', 'quarantined'])(
			'returns 400 when post status is %s (not deleted)',
			async (status) => {
				Post.findById.mockResolvedValue({ _id: postId, status, save: jest.fn() });

				const res = await request(app)
					.put(`/api/admin/posts/${postId}/restore`)
					.set('Authorization', `Bearer ${adminToken}`);

				expect(res.statusCode).toBe(400);
			}
		);

		it('restores a deleted post to active, saves to trigger ActivityFeed sync, and invalidates feedCache', async () => {
			const mockPost = {
				_id: postId,
				status: 'deleted',
				visibility: 'PUBLIC',
				save: jest.fn().mockResolvedValue(true),
			};
			Post.findById.mockResolvedValue(mockPost);

			const res = await request(app)
				.put(`/api/admin/posts/${postId}/restore`)
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			expect(mockPost.status).toBe('active');
			expect(mockPost.save).toHaveBeenCalledTimes(1);
			expect(feedCache.invalidateFeed).toHaveBeenCalledTimes(1);
			expect(res.body).toMatchObject({
				id: postId,
				status: 'active',
			});
		});
	});

	describe('DELETE /api/admin/posts/:id message', () => {
		it('reports that the post was hidden and can be restored', async () => {
			Post.findById.mockResolvedValue({ _id: postId, status: 'active' });
			Post.findByIdAndUpdate.mockResolvedValue({ _id: postId, status: 'deleted' });
			ActivityFeed.deleteOne = jest.fn().mockResolvedValue({ deletedCount: 1 });

			const res = await request(app)
				.delete(`/api/admin/posts/${postId}`)
				.set('Authorization', `Bearer ${adminToken}`);

			expect(res.statusCode).toBe(200);
			expect(res.body.message).toBe('Post hidden. It can be restored.');
			expect(feedCache.invalidateFeed).toHaveBeenCalled();
		});
	});
});
