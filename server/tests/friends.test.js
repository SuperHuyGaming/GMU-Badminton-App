const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const friendsRoutes = require('../routes/friends');
const User = require('../models/User');
const Notification = require('../models/Notification');

jest.mock('../models/User');
jest.mock('../models/Notification');

const JWT_SECRET = process.env.JWT_SECRET || 'gmu_badminton_super_secret_key_2026';
const userId1 = '660000000000000000000001';
const userId2 = '660000000000000000000002';
const tokenUser1 = jwt.sign({ userId: userId1 }, JWT_SECRET);

const app = express();
app.use(express.json());

const mockIo = {
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
};
app.set('io', mockIo);

app.use('/api/friends', friendsRoutes);

const createMockUser = (overrides = {}) => {
    const user = {
        _id: overrides._id || userId1,
        name: overrides.name || 'User One',
        email: overrides.email || 'user1@gmu.edu',
        profilePic: overrides.profilePic || '',
        skillLevel: overrides.skillLevel || 'Intermediate',
        friends: overrides.friends ? [...overrides.friends] : [],
        friendRequests: overrides.friendRequests ? [...overrides.friendRequests] : [],
        sentFriendRequests: overrides.sentFriendRequests ? [...overrides.sentFriendRequests] : [],
        save: jest.fn().mockImplementation(function() { return Promise.resolve(this); }),
        ...overrides,
    };

    const attachArrayMethods = (arr) => {
        arr.pull = jest.fn().mockImplementation((idToPull) => {
            const strId = (idToPull?._id || idToPull)?.toString();
            const index = arr.findIndex((item) => (item?._id || item)?.toString() === strId);
            if (index !== -1) arr.splice(index, 1);
            return arr;
        });
        return arr;
    };

    attachArrayMethods(user.friends);
    attachArrayMethods(user.friendRequests);
    attachArrayMethods(user.sentFriendRequests);

    return user;
};

describe('Friends Backend Routes', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        Notification.mockImplementation((data) => ({
            ...data,
            save: jest.fn().mockResolvedValue(data),
        }));
    });

    describe('GET /api/friends/:userId', () => {
        it('requires authentication', async () => {
            const res = await request(app).get(`/api/friends/${userId1}`);
            expect(res.statusCode).toBe(401);
        });

        it('returns 400 for invalid user ID format', async () => {
            const res = await request(app)
                .get('/api/friends/invalid_id')
                .set('Authorization', `Bearer ${tokenUser1}`);
            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Invalid user ID format');
        });

        it('returns 403 if trying to view another user friend requests', async () => {
            const res = await request(app)
                .get(`/api/friends/${userId2}`)
                .set('Authorization', `Bearer ${tokenUser1}`);
            expect(res.statusCode).toBe(403);
            expect(res.body.message).toContain('Unauthorized');
        });

        it('returns 404 if user does not exist', async () => {
            User.findById.mockReturnValue({
                populate: jest.fn().mockReturnValue({
                    populate: jest.fn().mockReturnValue({
                        populate: jest.fn().mockResolvedValue(null),
                    }),
                }),
            });

            const res = await request(app)
                .get(`/api/friends/${userId1}`)
                .set('Authorization', `Bearer ${tokenUser1}`);

            expect(res.statusCode).toBe(404);
        });

        it('returns friends, friendRequests, and sentFriendRequests for owner', async () => {
            const mockUser = {
                friends: [{ _id: userId2, name: 'User Two' }],
                friendRequests: [],
                sentFriendRequests: [],
            };

            User.findById.mockReturnValue({
                populate: jest.fn().mockReturnValue({
                    populate: jest.fn().mockReturnValue({
                        populate: jest.fn().mockResolvedValue(mockUser),
                    }),
                }),
            });

            const res = await request(app)
                .get(`/api/friends/${userId1}`)
                .set('Authorization', `Bearer ${tokenUser1}`);

            expect(res.statusCode).toBe(200);
            expect(res.body).toEqual(mockUser);
        });
    });

    describe('POST /api/friends/request', () => {
        it('requires authentication', async () => {
            const res = await request(app).post('/api/friends/request').send({ recipientId: userId2 });
            expect(res.statusCode).toBe(401);
        });

        it('returns 400 if recipientId is missing or invalid', async () => {
            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: 'not-valid' });
            expect(res.statusCode).toBe(400);
        });

        it('returns 400 if attempting to add oneself', async () => {
            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId1 });
            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Cannot add yourself');
        });

        it('returns 404 if user not found', async () => {
            User.findById.mockResolvedValueOnce(null);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(404);
        });

        it('returns 400 if already friends', async () => {
            const requester = createMockUser({ _id: userId1 });
            const recipient = createMockUser({ _id: userId2, friends: [userId1] });

            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Already friends');
        });

        it('returns 400 if request already sent', async () => {
            const requester = createMockUser({ _id: userId1 });
            const recipient = createMockUser({ _id: userId2, friendRequests: [userId1] });

            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Request already sent');
        });

        it('auto-accepts if the other user already sent a pending request', async () => {
            const requester = createMockUser({ _id: userId1, friendRequests: [userId2] });
            const recipient = createMockUser({ _id: userId2, sentFriendRequests: [userId1] });

            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend request accepted automatically');
            expect(requester.friends).toContain(userId2);
            expect(recipient.friends).toContain(userId1);
            // One atomic write per user, no extra whole-document save.
            expect(User.updateOne).toHaveBeenCalledTimes(2);
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestAccepted', expect.objectContaining({ userId: userId1 }));
        });

        it('looks up both users at the same time instead of one after the other', async () => {
            const requester = createMockUser({ _id: userId1, name: 'Alice' });
            const recipient = createMockUser({ _id: userId2, name: 'Bob' });
            let lookupsStartedBeforeFirstFinished = 0;

            User.findById.mockImplementationOnce(slowLookup).mockImplementationOnce(slowLookup);
            function slowLookup(id) { return new Promise((resolve) => {
                setTimeout(() => {
                    if (!lookupsStartedBeforeFirstFinished) {
                        lookupsStartedBeforeFirstFinished = User.findById.mock.calls.length;
                    }
                    resolve(id === userId1 ? requester : recipient);
                }, 10);
            }); }

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(lookupsStartedBeforeFirstFinished).toBe(2);
        });

        it('writes each user exactly once when the database has no transactions (no duplicate ids)', async () => {
            const requester = createMockUser({ _id: userId1, name: 'Alice' });
            const recipient = createMockUser({ _id: userId2, name: 'Bob' });
            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(200);
            // One atomic $addToSet per user; a whole-document save afterwards would push the id again.
            expect(User.updateOne).toHaveBeenCalledTimes(2);
            // The recipient write is a claim: it only applies if they have not become friends meanwhile.
            expect(User.updateOne).toHaveBeenCalledWith({ _id: userId2, friends: { $ne: userId1 }, friendRequests: { $ne: userId1 }, sentFriendRequests: { $ne: userId1 } }, { $addToSet: { friendRequests: userId1 } });
            expect(User.updateOne).toHaveBeenCalledWith({ _id: userId1, friends: { $ne: userId2 }, friendRequests: { $ne: userId2 } }, { $addToSet: { sentFriendRequests: userId2 } });
            expect(requester.save).not.toHaveBeenCalled();
            expect(recipient.save).not.toHaveBeenCalled();
        });

        it('successfully sends friend request, saves notification, and emits socket events', async () => {
            const requester = createMockUser({ _id: userId1, name: 'Alice' });
            const recipient = createMockUser({ _id: userId2, name: 'Bob' });

            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend request sent');
            expect(recipient.friendRequests).toContain(userId1);
            expect(requester.sentFriendRequests).toContain(userId2);
            // One atomic write per user, no extra whole-document save.
            expect(User.updateOne).toHaveBeenCalledTimes(2);
            expect(mockIo.to).toHaveBeenCalledWith(userId2);
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestReceived', expect.objectContaining({ requesterId: userId1 }));
        });

        it('supports friendId parameter as alternative to recipientId', async () => {
            const requester = createMockUser({ _id: userId1 });
            const recipient = createMockUser({ _id: userId2 });

            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ friendId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend request sent');
        });
    });

    describe('friend request notification timing', () => {
        const realEnv = process.env.NODE_ENV;
        afterEach(() => {
            if (realEnv === undefined) delete process.env.NODE_ENV;
            else process.env.NODE_ENV = realEnv;
        });

        it('notifies the recipient right away outside tests too (no 5-second delay)', async () => {
            process.env.NODE_ENV = 'development';
            const requester = createMockUser({ _id: userId1, name: 'Alice' });
            const recipient = createMockUser({ _id: userId2, name: 'Bob' });
            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(mockIo.to).toHaveBeenCalledWith(userId2);
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestReceived', expect.objectContaining({ requesterId: userId1 }));
        });

        it('removes the friend-request notification from the recipient when the sender cancels', async () => {
            const requester = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const recipient = createMockUser({ _id: userId2, friendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(requester).mockResolvedValueOnce(recipient);
            Notification.find = jest.fn().mockResolvedValueOnce([{ _id: 'notif-1' }]);
            Notification.deleteMany = jest.fn().mockResolvedValueOnce({ deletedCount: 1 });

            const res = await request(app)
                .post('/api/friends/cancel')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(Notification.find).toHaveBeenCalledWith(expect.objectContaining({
                targetUserId: userId2,
                $or: expect.arrayContaining([
                    { type: 'friend_request', actorId: userId1 },
                    // Older notifications saved before they carried a type.
                    expect.objectContaining({ link: `/profile/${userId1}`, message: expect.objectContaining({ $regex: expect.any(RegExp) }) }),
                ]),
            }));
            // Scoped to the recipient as well, so an id can never reach someone else's notification.
            expect(Notification.deleteMany).toHaveBeenCalledWith({ _id: { $in: ['notif-1'] }, targetUserId: userId2 });
            expect(mockIo.to).toHaveBeenCalledWith(userId2);
            expect(mockIo.emit).toHaveBeenCalledWith('notificationRemoved', { notifId: 'notif-1' });
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestCancelled', { requesterId: userId1 });
            // The sender's other open tabs flip back to 'Add friend' too.
            expect(mockIo.to).toHaveBeenCalledWith(userId1);
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestCancelled', { recipientId: userId2 });
        });

        it('still tells both sides about the cancel when notification cleanup fails', async () => {
            const requester = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const recipient = createMockUser({ _id: userId2, friendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(requester).mockResolvedValueOnce(recipient);
            Notification.find = jest.fn().mockRejectedValueOnce(new Error('db hiccup'));
            Notification.deleteMany = jest.fn();
            const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

            const res = await request(app)
                .post('/api/friends/cancel')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            errSpy.mockRestore();
            expect(res.statusCode).toBe(200);
            expect(Notification.deleteMany).not.toHaveBeenCalled();
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestCancelled', { requesterId: userId1 });
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestCancelled', { recipientId: userId2 });
        });
    });

    describe('POST /api/friends/accept', () => {
        it('requires authentication', async () => {
            const res = await request(app).post('/api/friends/accept').send({ requesterId: userId2 });
            expect(res.statusCode).toBe(401);
        });

        it('returns 400 if requesterId is missing or invalid', async () => {
            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: 'invalid' });
            expect(res.statusCode).toBe(400);
        });

        it('returns 404 if user or requester not found', async () => {
            User.findById.mockResolvedValueOnce(null);

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(404);
        });

        it('returns 400 if no pending request from the specified user', async () => {
            const user = createMockUser({ _id: userId1, friendRequests: [] });
            const requester = createMockUser({ _id: userId2 });

            User.findById
                .mockResolvedValueOnce(user)
                .mockResolvedValueOnce(requester);

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('No pending friend request from this user');
            expect(user.save).not.toHaveBeenCalled();
        });

        it('successfully accepts pending friend request and emits socket events', async () => {
            const user = createMockUser({ _id: userId1, name: 'Alice', friendRequests: [userId2] });
            const requester = createMockUser({ _id: userId2, name: 'Bob', sentFriendRequests: [userId1] });

            User.findById
                .mockResolvedValueOnce(user)
                .mockResolvedValueOnce(requester);

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend request accepted');
            expect(user.friendRequests.pull).toHaveBeenCalledWith(userId2);
            expect(requester.sentFriendRequests.pull).toHaveBeenCalledWith(userId1);
            expect(user.friends).toContain(userId2);
            expect(requester.friends).toContain(userId1);
            // One atomic write per user, no extra whole-document save.
            expect(User.updateOne).toHaveBeenCalledTimes(2);
            expect(mockIo.to).toHaveBeenCalledWith(userId2);
            expect(mockIo.to).toHaveBeenCalledWith(userId1);
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestAccepted', expect.objectContaining({ userId: userId1 }));
        });

        it('supports friendId parameter as alternative to requesterId', async () => {
            const user = createMockUser({ _id: userId1, friendRequests: [userId2] });
            const requester = createMockUser({ _id: userId2, sentFriendRequests: [userId1] });

            User.findById
                .mockResolvedValueOnce(user)
                .mockResolvedValueOnce(requester);

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ friendId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend request accepted');
        });
    });

    describe('POST /api/friends/decline and /api/friends/reject', () => {
        it('returns 400 if target ID is invalid', async () => {
            const res = await request(app)
                .post('/api/friends/decline')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ targetId: 'bad_id' });
            expect(res.statusCode).toBe(400);
        });

        it('successfully declines friend request and emits friendRequestDeclined', async () => {
            const user = createMockUser({ _id: userId1, friendRequests: [userId2] });
            const target = createMockUser({ _id: userId2, sentFriendRequests: [userId1] });

            User.findById
                .mockResolvedValueOnce(user)
                .mockResolvedValueOnce(target);

            const res = await request(app)
                .post('/api/friends/decline')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ targetId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend request declined');
            expect(user.friendRequests.pull).toHaveBeenCalledWith(userId2);
            expect(target.sentFriendRequests.pull).toHaveBeenCalledWith(userId1);
            expect(user.friends).not.toContain(userId2);
            // One atomic write per user, no extra whole-document save.
            expect(User.updateOne).toHaveBeenCalledTimes(2);
            expect(mockIo.to).toHaveBeenCalledWith(userId2);
            expect(mockIo.emit).toHaveBeenCalledWith('friendRequestDeclined', { userId: userId1 });
        });

        it('reject alias works identically to decline', async () => {
            const user = createMockUser({ _id: userId1, friendRequests: [userId2] });
            const target = createMockUser({ _id: userId2, sentFriendRequests: [userId1] });

            User.findById
                .mockResolvedValueOnce(user)
                .mockResolvedValueOnce(target);

            const res = await request(app)
                .post('/api/friends/reject')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend request declined');
            // One atomic write per user, no extra whole-document save.
            expect(User.updateOne).toHaveBeenCalledTimes(2);
        });
    });

    describe('two people acting at once, and half-finished writes (#268)', () => {
        afterEach(() => {
            User.updateOne.mockReset();
            delete User.exists;
        });

        it('accept after the sender already cancelled: answers 400 and never makes them friends', async () => {
            // Bob still sees the request (stale read), but Alice's cancel won: the claim matches nothing.
            const bob = createMockUser({ _id: userId1, name: 'Bob', friendRequests: [userId2] });
            const alice = createMockUser({ _id: userId2, name: 'Alice', sentFriendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(bob).mockResolvedValueOnce(alice);
            User.updateOne.mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 });

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('No pending friend request from this user');
            expect(User.updateOne).toHaveBeenCalledTimes(1);
            expect(User.updateOne).toHaveBeenCalledWith(
                { _id: userId1, friendRequests: userId2 },
                expect.objectContaining({ $addToSet: { friends: userId2 } })
            );
            expect(mockIo.emit).not.toHaveBeenCalledWith('friendRequestAccepted', expect.anything());
        });

        it('cancel after the request was already accepted: answers 400 and only tidies the sender side', async () => {
            const alice = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const bob = createMockUser({ _id: userId2, friendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(alice).mockResolvedValueOnce(bob);
            User.updateOne
                .mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 })
                .mockResolvedValueOnce({ matchedCount: 1, modifiedCount: 0 });

            const res = await request(app)
                .post('/api/friends/cancel')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('No pending request to cancel.');
            expect(User.updateOne).toHaveBeenNthCalledWith(1, { _id: userId2, friendRequests: userId1 }, expect.anything());
            expect(User.updateOne).toHaveBeenNthCalledWith(2, { _id: userId1 }, { $pull: { sentFriendRequests: userId2 } });
            expect(mockIo.emit).not.toHaveBeenCalledWith('friendRequestCancelled', expect.anything());
        });

        it('remove friend updates the other person first, so a half-finished remove never leaves them seeing the remover\'s private posts', async () => {
            const user = createMockUser({ _id: userId1, friends: [userId2] });
            const friend = createMockUser({ _id: userId2, friends: [userId1] });
            User.findById.mockResolvedValueOnce(user).mockResolvedValueOnce(friend);
            User.updateOne
                .mockResolvedValueOnce({ matchedCount: 1, modifiedCount: 1 })
                .mockRejectedValueOnce(new Error('connection reset'));
            const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

            const res = await request(app)
                .post('/api/friends/remove')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ friendId: userId2 });

            errSpy.mockRestore();
            expect(res.statusCode).toBe(500);
            // The removed friend loses access first; no undo puts it back (a retry finishes the job).
            expect(User.updateOne).toHaveBeenNthCalledWith(1, { _id: userId2 }, { $pull: { friends: userId1, friendRequests: userId1, sentFriendRequests: userId1 } });
            expect(User.updateOne).toHaveBeenCalledTimes(2);
            expect(mockIo.emit).not.toHaveBeenCalledWith('friendRemoved', expect.anything());
        });

        it('reject used to cancel a sent request claims the recipient side, like cancel', async () => {
            // Profile and Messages cancel a sent request through /reject.
            const alice = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const bob = createMockUser({ _id: userId2, friendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(alice).mockResolvedValueOnce(bob);
            User.updateOne.mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 });
            User.exists = jest.fn().mockResolvedValueOnce({ _id: userId1 });

            const res = await request(app)
                .post('/api/friends/reject')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ targetId: userId2 });

            // Bob accepted a moment earlier: say so instead of "declined".
            expect(User.updateOne).toHaveBeenNthCalledWith(1, { _id: userId2, friendRequests: userId1 }, expect.anything());
            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Already friends');
            expect(mockIo.emit).not.toHaveBeenCalledWith('friendRequestDeclined', expect.anything());
        });

        it('reject used to cancel removes the request notification like cancel does', async () => {
            const alice = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const bob = createMockUser({ _id: userId2, friendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(alice).mockResolvedValueOnce(bob);
            Notification.find = jest.fn().mockResolvedValueOnce([{ _id: 'notif-r' }]);
            Notification.deleteMany = jest.fn().mockResolvedValueOnce({ deletedCount: 1 });

            const res = await request(app)
                .post('/api/friends/reject')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ targetId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(Notification.deleteMany).toHaveBeenCalledWith({ _id: { $in: ['notif-r'] }, targetUserId: userId2 });
        });

        it('decline after already accepting in another tab answers "Already friends" instead of "declined"', async () => {
            const bob = createMockUser({ _id: userId1, friends: [userId2] });
            const alice = createMockUser({ _id: userId2, friends: [userId1] });
            User.findById.mockResolvedValueOnce(bob).mockResolvedValueOnce(alice);

            const res = await request(app)
                .post('/api/friends/decline')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Already friends');
            expect(User.updateOne).not.toHaveBeenCalled();
        });

        it('accept that lost its claim while they became friends (other tab accepted): answers "Already friends"', async () => {
            const bob = createMockUser({ _id: userId1, friendRequests: [userId2] });
            const alice = createMockUser({ _id: userId2, sentFriendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(bob).mockResolvedValueOnce(alice);
            User.updateOne.mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 });
            User.exists = jest.fn().mockResolvedValueOnce({ _id: userId1 });

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Already friends');
        });

        it('sending only claims when no request exists either way, so two crossed sends cannot both stick', async () => {
            const alice = createMockUser({ _id: userId1, name: 'Alice' });
            const bob = createMockUser({ _id: userId2, name: 'Bob' });
            User.findById.mockResolvedValueOnce(alice).mockResolvedValueOnce(bob);
            User.updateOne.mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 });

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(User.updateOne).toHaveBeenCalledWith(
                { _id: userId2, friends: { $ne: userId1 }, friendRequests: { $ne: userId1 }, sentFriendRequests: { $ne: userId1 } },
                { $addToSet: { friendRequests: userId1 } }
            );
            expect(res.statusCode).toBe(409);
            expect(res.body.message).toMatch(/try again/i);
        });

        it('a failed tidy-up after a lost cancel still answers with the real reason, not a 500', async () => {
            const alice = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const bob = createMockUser({ _id: userId2, friendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(alice).mockResolvedValueOnce(bob);
            User.updateOne
                .mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 })
                .mockRejectedValueOnce(new Error('tidy failed'));
            const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

            const res = await request(app)
                .post('/api/friends/cancel')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            errSpy.mockRestore();
            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('No pending request to cancel.');
        });

        it('two transactions colliding on the same user: answers 409 "try again" instead of a server error', async () => {
            const bob = createMockUser({ _id: userId1, friendRequests: [userId2] });
            const alice = createMockUser({ _id: userId2, sentFriendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(bob).mockResolvedValueOnce(alice);
            const conflict = () => Object.assign(new Error('Write conflict'), { code: 112 });
            User.updateOne
                .mockRejectedValueOnce(conflict())
                .mockRejectedValueOnce(conflict())
                .mockRejectedValueOnce(conflict());

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            // Retried automatically first (MongoDB asks for that); only a persistent conflict reaches the user.
            expect(User.updateOne).toHaveBeenCalledTimes(3);
            expect(res.statusCode).toBe(409);
            expect(res.body.message).toMatch(/try again/i);
        });

        it('a one-off write conflict is retried automatically and the accept goes through', async () => {
            const bob = createMockUser({ _id: userId1, name: 'Bob', friendRequests: [userId2] });
            const alice = createMockUser({ _id: userId2, name: 'Alice', sentFriendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(bob).mockResolvedValueOnce(alice);
            User.updateOne
                .mockRejectedValueOnce(Object.assign(new Error('Write conflict'), { code: 112 }))
                .mockResolvedValueOnce({ matchedCount: 1, modifiedCount: 1 })
                .mockResolvedValueOnce({ matchedCount: 1, modifiedCount: 1 });

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(User.updateOne).toHaveBeenCalledTimes(3);
        });

        it('a request cancelled while its notification was being saved takes the notification back', async () => {
            const alice = createMockUser({ _id: userId1, name: 'Alice' });
            const bob = createMockUser({ _id: userId2, name: 'Bob' });
            const bobAfterCancel = createMockUser({ _id: userId2, name: 'Bob', friendRequests: [] });
            User.findById
                .mockResolvedValueOnce(alice)
                .mockResolvedValueOnce(bob)
                .mockResolvedValueOnce(bobAfterCancel);
            Notification.deleteOne = jest.fn().mockResolvedValueOnce({ deletedCount: 1 });
            Notification.mockImplementationOnce((data) => ({ ...data, _id: 'notif-new', save: jest.fn().mockResolvedValue(data) }));

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(Notification).toHaveBeenCalledWith(expect.objectContaining({ type: 'friend_request', actorId: userId1 }));
            expect(Notification.deleteOne).toHaveBeenCalledWith({ _id: 'notif-new', targetUserId: userId2 });
            expect(mockIo.emit).not.toHaveBeenCalledWith('newNotification', expect.anything());
            expect(mockIo.emit).not.toHaveBeenCalledWith('friendRequestReceived', expect.anything());
        });

        it('cancel only removes friend-request notifications created before the cancel (a quick re-send keeps its own)', async () => {
            const alice = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const bob = createMockUser({ _id: userId2, friendRequests: [userId1] });
            User.findById.mockResolvedValueOnce(alice).mockResolvedValueOnce(bob);
            Notification.find = jest.fn().mockResolvedValueOnce([]);
            const before = Date.now();

            await request(app)
                .post('/api/friends/cancel')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            const filter = Notification.find.mock.calls[0][0];
            expect(filter.targetUserId).toBe(userId2);
            expect(filter.time.$lte).toBeInstanceOf(Date);
            expect(filter.time.$lte.getTime()).toBeGreaterThanOrEqual(before);
            expect(filter.$or).toEqual(expect.arrayContaining([{ type: 'friend_request', actorId: userId1 }]));
        });
    });

    describe('POST /api/friends/remove', () => {
        it('removes mutual friendship and emits friendRemoved', async () => {
            const user = createMockUser({ _id: userId1, friends: [userId2] });
            const friend = createMockUser({ _id: userId2, friends: [userId1] });

            User.findById
                .mockResolvedValueOnce(user)
                .mockResolvedValueOnce(friend);

            const res = await request(app)
                .post('/api/friends/remove')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ friendId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(res.body.message).toBe('Friend removed');
            expect(user.friends.pull).toHaveBeenCalledWith(userId2);
            expect(friend.friends.pull).toHaveBeenCalledWith(userId1);
            // One atomic write per user, no extra whole-document save.
            expect(User.updateOne).toHaveBeenCalledTimes(2);
            expect(mockIo.to).toHaveBeenCalledWith(userId1);
            expect(mockIo.to).toHaveBeenCalledWith(userId2);
            expect(mockIo.emit).toHaveBeenCalledWith('friendRemoved', { friendId: userId2 });
        });
    });

    describe('Defensive Edge Cases & Remediation', () => {
        it('GET /:userId filters out null entries in friends array', async () => {
            const mockUser = {
                friends: [null, { _id: userId2, name: 'Valid Friend' }],
                friendRequests: [null],
                sentFriendRequests: [],
            };

            User.findById.mockReturnValue({
                populate: jest.fn().mockReturnValue({
                    populate: jest.fn().mockReturnValue({
                        populate: jest.fn().mockResolvedValue(mockUser),
                    }),
                }),
            });

            const res = await request(app)
                .get(`/api/friends/${userId1}`)
                .set('Authorization', `Bearer ${tokenUser1}`);

            expect(res.statusCode).toBe(200);
            expect(res.body.friends).toHaveLength(1);
            expect(res.body.friends[0]._id).toBe(userId2);
            expect(res.body.friendRequests).toHaveLength(0);
        });

        it('POST /request prevents duplicate sentFriendRequests when ID already present', async () => {
            const requester = createMockUser({ _id: userId1, sentFriendRequests: [userId2] });
            const recipient = createMockUser({ _id: userId2, friendRequests: [] });

            User.findById
                .mockResolvedValueOnce(requester)
                .mockResolvedValueOnce(recipient);

            const res = await request(app)
                .post('/api/friends/request')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ recipientId: userId2 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Request already sent');
            expect(requester.sentFriendRequests.filter(id => id.toString() === userId2)).toHaveLength(1);
        });

        it('POST /accept clears bidirectional request queues', async () => {
            const user = createMockUser({
                _id: userId1,
                friendRequests: [userId2],
                sentFriendRequests: [userId2],
                friends: [],
            });
            const requester = createMockUser({
                _id: userId2,
                friendRequests: [userId1],
                sentFriendRequests: [userId1],
                friends: [],
            });

            User.findById
                .mockResolvedValueOnce(user)
                .mockResolvedValueOnce(requester);

            const res = await request(app)
                .post('/api/friends/accept')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ requesterId: userId2 });

            expect(res.statusCode).toBe(200);
            expect(user.friends).toContain(userId2);
            expect(requester.friends).toContain(userId1);
            expect(user.friendRequests).not.toContain(userId2);
            expect(user.sentFriendRequests).not.toContain(userId2);
            expect(requester.friendRequests).not.toContain(userId1);
            expect(requester.sentFriendRequests).not.toContain(userId1);
        });

        it('POST /decline rejects self-decline with 400', async () => {
            const res = await request(app)
                .post('/api/friends/decline')
                .set('Authorization', `Bearer ${tokenUser1}`)
                .send({ targetId: userId1 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Cannot decline yourself');
        });
    });
});
