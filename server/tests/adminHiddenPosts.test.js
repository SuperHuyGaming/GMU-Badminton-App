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

describe('Hiding and restoring posts', () => {
	beforeEach(() => {
		jest.clearAllMocks();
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

		it('records who hid it and why', async () => {
			Post.findById.mockResolvedValue({ _id: postId, status: 'active' });
			Post.findByIdAndUpdate.mockResolvedValue({ _id: postId, status: 'deleted' });
			const token = jwt.sign({ userId: adminId, role: 'admin', name: 'Ada' }, JWT_SECRET);
			const hide = (reason) => request(app).delete(`/api/admin/posts/${postId}`).set('Authorization', `Bearer ${token}`).send({ reason });
			await hide('  spam ');
			await hide({ $ne: 1 });
			expect(Post.findByIdAndUpdate.mock.calls[0][1]).toMatchObject({ hiddenBy: 'Ada', hiddenReason: 'spam' });
			expect(Post.findByIdAndUpdate.mock.calls[1][1].hiddenReason).toBe('');
		});

		it('restores several hidden posts at once', async () => {
			const docs = ['a', 'b'].map((c) => ({ _id: c.repeat(24), status: 'deleted', save: jest.fn() }));
			Post.find.mockResolvedValue(docs);
			const restore = (ids) => request(app).put('/api/admin/posts/restore').set('Authorization', `Bearer ${adminToken}`).send({ ids });
			const res = await restore(docs.map((d) => d._id));
			expect(res.body).toEqual({ restored: 2 });
			expect(Post.find).toHaveBeenCalledWith({ _id: { $in: docs.map((d) => d._id) }, status: 'deleted' });
			expect(docs.every((d) => d.status === 'active')).toBe(true);
			const stuck = [{ title: 'Old', save: jest.fn().mockRejectedValue(new Error('invalid')) }, { title: 'Fine', save: jest.fn() }];
			Post.find.mockResolvedValueOnce(stuck);
			const partly = await restore(docs.map((d) => d._id));
			expect([partly.statusCode, partly.body.message]).toEqual([500, 'Restored 1. Could not restore: Old.']);
			for (const bad of [undefined, [], ['junk'], [{ $ne: 1 }], Array(101).fill(docs[0]._id)]) expect((await restore(bad)).statusCode).toBe(400);
			expect((await request(app).put('/api/admin/posts/restore').set('Authorization', `Bearer ${userToken}`).send({ ids: [] })).statusCode).toBe(403);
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
