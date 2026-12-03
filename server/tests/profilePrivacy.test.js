const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

jest.mock('express-rate-limit', () => () => (_req, _res, next) => next());
jest.mock('../models/User');

const { router: profileRoutes } = require('../routes/profile');
const User = require('../models/User');
const { JWT_SECRET } = require('../config/jwtSecret');

const aliceId = '685000000000000000000001';
const bobId = '685000000000000000000002';
const charlieId = '685000000000000000000003';
const daveId = '685000000000000000000004';
const otherRequesterId = '685000000000000000000005';

const tokenFor = (id, name, role = 'user') =>
	jwt.sign({ id, userId: id, role, name }, JWT_SECRET);

const aliceToken = tokenFor(aliceId, 'Alice');
const bobToken = tokenFor(bobId, 'Bob');
const charlieToken = tokenFor(charlieId, 'Charlie');
const daveToken = tokenFor(daveId, 'Dave');

const app = express();
app.use(express.json());
app.use('/api/profile', profileRoutes);

const makeUserDoc = (overrides = {}) => {
	const base = {
		_id: aliceId,
		name: 'Alice',
		skillLevel: 'B Level',
		friendsListVisibility: 'Public',
		friends: [bobId],
		friendRequests: [charlieId, otherRequesterId],
		sentFriendRequests: [daveId],
		rsvpedTournaments: ['tourney-1', 'tourney-2'],
		bookmarkedPosts: ['685000000000000000000901'],
		savedPosts: ['685000000000000000000901'],
		email: 'alice@gmu.edu',
		password: 'secret',
		pushSubscriptions: [{ endpoint: 'https://push.example/1' }],
		...overrides,
	};
	return {
		...base,
		toObject() {
			const { toObject: _t, ...rest } = this;
			return { ...rest };
		},
	};
};

const mockFindByIdWithSelect = (doc) => {
	User.findById.mockImplementation(() => ({
		select: jest.fn((proj) => {
			const excluded = String(proj || '')
				.split(/\s+/)
				.filter((t) => t.startsWith('-'))
				.map((t) => t.slice(1));
			const copy = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
			excluded.forEach((f) => delete copy[f]);
			return Promise.resolve({
				...copy,
				toObject() {
					const { toObject: _t, ...rest } = this;
					return { ...rest };
				},
			});
		}),
	}));
};

describe('GET /api/profile/:id privacy enforcement (Issue C2)', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('never exposes friendRequests, sentFriendRequests, or rsvpedTournaments to another viewer, and returns viewer-specific friendshipStatus', async () => {
		const aliceDoc = makeUserDoc({ friendsListVisibility: 'Public' });
		mockFindByIdWithSelect(aliceDoc);

		// Friend viewing Alice
		const resFriend = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(resFriend.status).toBe(200);
		expect(resFriend.body.friendRequests).toBeUndefined();
		expect(resFriend.body.sentFriendRequests).toBeUndefined();
		expect(resFriend.body.rsvpedTournaments).toBeUndefined();
		expect(resFriend.body.friendshipStatus).toBe('friends');
		expect(resFriend.body.friends).toEqual([bobId]);

		// Viewer who sent Alice a friend request (Charlie)
		const resSent = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${charlieToken}`);
		expect(resSent.status).toBe(200);
		expect(resSent.body.friendRequests).toBeUndefined();
		expect(resSent.body.sentFriendRequests).toBeUndefined();
		expect(resSent.body.rsvpedTournaments).toBeUndefined();
		expect(resSent.body.friendshipStatus).toBe('request_sent');

		// Viewer who received a friend request from Alice (Dave)
		const resReceived = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${daveToken}`);
		expect(resReceived.status).toBe(200);
		expect(resReceived.body.friendRequests).toBeUndefined();
		expect(resReceived.body.sentFriendRequests).toBeUndefined();
		expect(resReceived.body.rsvpedTournaments).toBeUndefined();
		expect(resReceived.body.friendshipStatus).toBe('request_received');
	});

	it('with crossed requests (both sent at the same instant) offers "Accept Request" rather than a dead-end "Request Sent"', async () => {
		// Charlie sent Alice a request AND Alice sent Charlie one.
		const aliceDoc = makeUserDoc({ friendRequests: [charlieId], sentFriendRequests: [charlieId] });
		mockFindByIdWithSelect(aliceDoc);

		const res = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${charlieToken}`);

		expect(res.status).toBe(200);
		expect(res.body.friendshipStatus).toBe('request_received');
	});

	it('enforces friendsListVisibility="Friends Only" (friends can see friends, non-friends cannot)', async () => {
		const aliceDoc = makeUserDoc({ friendsListVisibility: 'Friends Only' });
		mockFindByIdWithSelect(aliceDoc);

		const resFriend = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(resFriend.status).toBe(200);
		expect(resFriend.body.friends).toEqual([bobId]);
		expect(resFriend.body.friendshipStatus).toBe('friends');

		const resNonFriend = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${charlieToken}`);
		expect(resNonFriend.status).toBe(200);
		expect(resNonFriend.body.friends).toBeUndefined();
		expect(resNonFriend.body.friendshipStatus).toBe('request_sent');
	});

	it('enforces friendsListVisibility="Only Me" (hides friends from both friends and strangers, allows owner)', async () => {
		const aliceDoc = makeUserDoc({ friendsListVisibility: 'Only Me' });
		mockFindByIdWithSelect(aliceDoc);

		const resFriend = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${bobToken}`);
		expect(resFriend.status).toBe(200);
		expect(resFriend.body.friends).toBeUndefined();
		expect(resFriend.body.friendshipStatus).toBe('friends');

		const resStranger = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${charlieToken}`);
		expect(resStranger.status).toBe(200);
		expect(resStranger.body.friends).toBeUndefined();

		const resOwner = await request(app)
			.get(`/api/profile/${aliceId}`)
			.set('Authorization', `Bearer ${aliceToken}`);
		expect(resOwner.status).toBe(200);
		expect(resOwner.body.friends).toEqual([bobId]);
		expect(resOwner.body.friendRequests).toEqual([charlieId, otherRequesterId]);
		expect(resOwner.body.sentFriendRequests).toEqual([daveId]);
		expect(resOwner.body.rsvpedTournaments).toEqual(['tourney-1', 'tourney-2']);
	});
});
