const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const JWT_SECRET = process.env.JWT_SECRET || "gmu_badminton_super_secret_key_2026";

const userToken = jwt.sign(
    { id: "650000000000000000000001", userId: "650000000000000000000001", role: "user", name: "Regular Player" },
    JWT_SECRET
);
const otherUserToken = jwt.sign(
    { id: "650000000000000000000002", userId: "650000000000000000000002", role: "user", name: "Other Player" },
    JWT_SECRET
);
const adminToken = jwt.sign(
    { id: "650000000000000000000099", userId: "650000000000000000000099", role: "admin", name: "Club Admin" },
    JWT_SECRET
);

jest.mock('natural', () => ({
    BayesClassifier: jest.fn().mockImplementation(() => ({
        addDocument: jest.fn(),
        train: jest.fn(),
        classify: jest.fn().mockReturnValue('ham')
    }))
}));
jest.mock('../utils/aiModeration', () => ({
    analyzeContent: jest.fn().mockResolvedValue({ isFlagged: false, reason: "", score: 0 })
}));

// Mocks
jest.mock('../models/Announcement');
jest.mock('../models/Message');
jest.mock('../models/Post');
jest.mock('../models/User');
jest.mock('../models/Match');
jest.mock('../models/CoachChat');
jest.mock('../models/EquipmentListing');
jest.mock('../models/ActivityFeed');
jest.mock('../models/RefreshToken');
jest.mock('../utils/aiCoach', () => ({
    chat: jest.fn().mockResolvedValue({ response: "Practice your footwork!", error: false }),
    initializeGemini: jest.fn().mockReturnValue(true)
}));

const Announcement = require('../models/Announcement');
const Message = require('../models/Message');
const Post = require('../models/Post');
const User = require('../models/User');
const Match = require('../models/Match');
const EquipmentListing = require('../models/EquipmentListing');
const ActivityFeed = require('../models/ActivityFeed');
const RefreshToken = require('../models/RefreshToken');

const announcementRoutes = require('../routes/announcements');
const messageRoutes = require('../routes/messages');
const forumRoutes = require('../routes/forum');
const matchesRoutes = require('../routes/matches');
const scrapeRoutes = require('../routes/scrape');
const { router: profileRoutes } = require('../routes/profile');
const marketplaceRoutes = require('../routes/marketplace');
const feedRoutes = require('../routes/feed');
const adminRoutes = require('../routes/admin');
const friendsRoutes = require('../routes/friends');
const coachRoutes = require('../routes/coach');
const authRoutes = require('../routes/auth');
const errorHandler = require('../middleware/errorHandler');

const app = express();
app.use(express.json());
app.set('io', { emit: jest.fn(), to: () => ({ emit: jest.fn() }) });
app.use('/api/announcements', announcementRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/forum', forumRoutes);
app.use('/api/matches', matchesRoutes);
app.use('/api/scrape', scrapeRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/friends', friendsRoutes);
app.use('/api/coach', coachRoutes);
app.use('/api/auth', authRoutes);
app.use(errorHandler);

describe('Backend Security & Validation Tests', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('Announcements Authorization & Privilege Escalation', () => {
        it('should reject announcement creation without token', async () => {
            const res = await request(app)
                .post('/api/announcements')
                .send({ content: 'Test Announcement', role: 'admin' });

            expect(res.statusCode).toBe(401);
        });

        it('should reject announcement creation with non-admin token even if body has role admin', async () => {
            const res = await request(app)
                .post('/api/announcements')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ content: 'Malicious announcement', role: 'admin' });

            expect(res.statusCode).toBe(403);
            expect(res.body.message).toContain('Admins only');
        });

        it('should reject announcement deletion with non-admin token even with ?role=admin', async () => {
            const res = await request(app)
                .delete('/api/announcements/650000000000000000000010?role=admin')
                .set('Authorization', `Bearer ${userToken}`);

            expect(res.statusCode).toBe(403);
        });
    });

    describe('Messages IDOR & Sender Spoofing Prevention', () => {
        it('should reject fetching recent messages of another user', async () => {
            const res = await request(app)
                .get('/api/messages/recent/650000000000000000000002')
                .set('Authorization', `Bearer ${userToken}`);

            expect(res.statusCode).toBe(403);
            expect(res.body.message).toContain('Unauthorized');
        });

        it('should reject fetching conversation between two other users', async () => {
            const res = await request(app)
                .get('/api/messages/650000000000000000000002/650000000000000000000003')
                .set('Authorization', `Bearer ${userToken}`);

            expect(res.statusCode).toBe(403);
        });

        it('should reject sending a message to oneself', async () => {
            const res = await request(app)
                .post('/api/messages')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    receiverId: '650000000000000000000001',
                    content: 'Hello self'
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Cannot send message to yourself');
        });
    });

    describe('Forum Stored XSS Prevention in /share/:postId', () => {
        it('should HTML entity encode malicious payloads in share preview', async () => {
            Post.findById = jest.fn().mockResolvedValue({
                _id: new mongoose.Types.ObjectId('650000000000000000000055'),
                authorName: '<script>alert("xss")</script>',
                content: '<img src=x onerror=alert(1)>',
                imageUrls: ['https://example.com/pic.jpg']
            });

            const res = await request(app)
                .get('/api/forum/share/650000000000000000000055');

            expect(res.statusCode).toBe(200);
            expect(res.text).not.toContain('<script>alert("xss")</script>');
            expect(res.text).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
            expect(res.text).not.toContain('<img src=x onerror=alert(1)>');
            expect(res.text).toContain('&lt;img src=x onerror=alert(1)&gt;');
        });

        it('should return 404 for invalid post ID format', async () => {
            const res = await request(app).get('/api/forum/share/invalid-id');
            expect(res.statusCode).toBe(404);
        });
    });

    describe('Profile Route Privacy & IDOR', () => {
        it('should exclude email and password from public profile', async () => {
            const mockSelect = jest.fn().mockResolvedValue({
                _id: '650000000000000000000002',
                name: 'Other Player',
                skillLevel: 'B Level',
                email: 'other@gmu.edu',
                password: 'hash'
            });
            User.findById = jest.fn().mockReturnValue({ select: mockSelect });

            const res = await request(app)
                .get('/api/profile/650000000000000000000002')
                .set('Authorization', `Bearer ${userToken}`);

            expect(res.statusCode).toBe(200);
            expect(mockSelect.mock.calls[0][0]).not.toMatch(/password|email|pushSubscriptions/);
            expect(res.body).toEqual({ _id: '650000000000000000000002', name: 'Other Player', skillLevel: 'B Level', friendshipStatus: 'none' });
        });
    });

    describe('Match Validation & Participant Authorization', () => {
        it('should reject match where submitter is not a participant', async () => {
            const res = await request(app)
                .post('/api/matches')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    type: 'singles',
                    team1: ['650000000000000000000003'],
                    team2: ['650000000000000000000004'],
                    team1Score: 21,
                    team2Score: 19
                });

            expect(res.statusCode).toBe(403);
            expect(res.body.message).toContain('You must be a player in the match');
        });

        it('should reject match with duplicate player', async () => {
            const res = await request(app)
                .post('/api/matches')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    type: 'singles',
                    team1: ['650000000000000000000001'],
                    team2: ['650000000000000000000001'],
                    team1Score: 21,
                    team2Score: 19
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Duplicate player detected');
        });

        it('should reject match with tied or negative scores', async () => {
            const res = await request(app)
                .post('/api/matches')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    type: 'singles',
                    team1: ['650000000000000000000001'],
                    team2: ['650000000000000000000002'],
                    team1Score: 21,
                    team2Score: 21
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('distinct non-negative integers');
        });
    });

    describe('Instagram Scraper URL Validation', () => {
        it('should reject non-https or non-instagram URLs', async () => {
            const res = await request(app)
                .post('/api/scrape/instagram')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ url: 'http://evil.com/instagram.com' });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('https://instagram.com');
        });
    });

    describe('Marketplace Validation & Authorization', () => {
        it('should reject fetching listing with invalid ID format', async () => {
            const res = await request(app).get('/api/marketplace/invalid-id');
            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Invalid listing ID format');
        });

        it('should reject listing creation with missing title or description', async () => {
            const res = await request(app)
                .post('/api/marketplace')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    price: 50,
                    condition: 'Good',
                    category: 'Racket'
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Listing title is required');
        });

        it('should reject listing creation with negative or invalid price', async () => {
            const res = await request(app)
                .post('/api/marketplace')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    title: 'Yonex Astrox 88D',
                    description: 'Great condition racket',
                    price: -10,
                    condition: 'Good',
                    category: 'Racket'
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('valid non-negative price');
        });

        it('should reject listing creation with invalid condition or category', async () => {
            const res = await request(app)
                .post('/api/marketplace')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    title: 'Yonex Astrox 88D',
                    description: 'Great condition racket',
                    price: 80,
                    condition: 'Broken',
                    category: 'Racket'
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Invalid condition');
        });

        it('should reject updating listing when user is not the seller or admin', async () => {
            EquipmentListing.findById = jest.fn().mockResolvedValue({
                _id: '650000000000000000000020',
                sellerId: '650000000000000000000002' // Different user
            });

            const res = await request(app)
                .put('/api/marketplace/650000000000000000000020')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ price: 100 });

            expect(res.statusCode).toBe(403);
            expect(res.body.message).toContain('Not authorized to update');
        });
    });

    describe('Feed Validation & Bounds', () => {
        it('should reject feed request with invalid cursor ID format', async () => {
            const res = await request(app)
                .get('/api/feed?cursor=malicious-or-invalid-id')
                .set('Authorization', `Bearer ${userToken}`);

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Invalid cursor ID format');
        });
    });

    describe('Forum Post Creation Validation & Comment/Reply IDs', () => {
        it('should reject post creation with whitespace or empty title/content', async () => {
            const res = await request(app)
                .post('/api/forum')
                .set('Authorization', `Bearer ${userToken}`)
                .send({
                    title: '   ',
                    content: 'Valid content'
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Post title is required');
        });

        it('should reject comment update with invalid commentId format', async () => {
            const res = await request(app)
                .put('/api/forum/650000000000000000000010/comments/not-an-id')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ content: 'Updated comment' });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Invalid post or comment ID format');
        });

        it('should reject reply update with invalid replyId format', async () => {
            const res = await request(app)
                .put('/api/forum/650000000000000000000010/comments/650000000000000000000011/replies/not-an-id')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ content: 'Updated reply' });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Invalid post, comment, or reply ID format');
        });
    });

    describe('Admin Protection & Validation', () => {
        it('should prevent admin from deleting their own account', async () => {
            const res = await request(app)
                .delete('/api/admin/users/650000000000000000000099')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Cannot delete your own admin account');
        });

        it('should reject admin operations with invalid ObjectId format', async () => {
            const res = await request(app)
                .delete('/api/admin/users/invalid-id')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Invalid user ID format');
        });
    });

    describe('Error Handling Middleware', () => {
        it('should return 400 for CastError and ValidationError', () => {
            const req = {};
            const res = {
                statusCode: 200,
                status: jest.fn().mockReturnThis(),
                json: jest.fn()
            };
            const next = jest.fn();

            const castError = new Error('Cast to ObjectId failed');
            castError.name = 'CastError';

            errorHandler(castError, req, res, next);
            expect(res.status).toHaveBeenCalledWith(400);
            expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
                message: 'Cast to ObjectId failed'
            }));
        });

        it('should return 403 for Not allowed by CORS', () => {
            const req = {};
            const res = {
                statusCode: 200,
                status: jest.fn().mockReturnThis(),
                json: jest.fn()
            };
            const next = jest.fn();

            const corsError = new Error('Not allowed by CORS');
            errorHandler(corsError, req, res, next);
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
                message: 'Not allowed by CORS'
            }));
        });
    });

    describe('Friends System IDOR Protection', () => {
        it('should reject non-owner and non-admin from viewing another user friend requests', async () => {
            const res = await request(app)
                .get('/api/friends/650000000000000000000002')
                .set('Authorization', `Bearer ${userToken}`);

            expect(res.statusCode).toBe(403);
            expect(res.body.message).toContain("Unauthorized to access this user's friend requests");
        });

        it('should allow user to view their own friend requests', async () => {
            User.findById.mockReturnValue({
                populate: jest.fn().mockReturnValue({
                    populate: jest.fn().mockReturnValue({
                        populate: jest.fn().mockResolvedValue({
                            friends: [],
                            friendRequests: [],
                            sentFriendRequests: []
                        })
                    })
                })
            });

            const res = await request(app)
                .get('/api/friends/650000000000000000000001')
                .set('Authorization', `Bearer ${userToken}`);

            expect(res.statusCode).toBe(200);
            expect(res.body).toHaveProperty('friendRequests');
        });
    });

    describe('Profile Validation & Privacy Leak Prevention', () => {
        it('should reject non-string first name with 400', async () => {
            const res = await request(app)
                .put('/api/profile')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ firstName: 12345 });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('First name cannot be empty');
        });

        it('should reject non-string bio with 400', async () => {
            const res = await request(app)
                .put('/api/profile')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ bio: { invalid: true } });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Bio must be a string');
        });

        it('should sanitize broadcasted profile so email and pushSubscriptions are not leaked', async () => {
            const mockUpdatedUser = {
                _id: "650000000000000000000001",
                name: "Updated Name",
                email: "secret@gmu.edu",
                pushSubscriptions: [{ endpoint: "https://push.example.com" }],
                toObject: () => ({
                    _id: "650000000000000000000001",
                    name: "Updated Name",
                    email: "secret@gmu.edu",
                    pushSubscriptions: [{ endpoint: "https://push.example.com" }]
                })
            };

            User.findByIdAndUpdate.mockReturnValue({
                select: jest.fn().mockResolvedValue(mockUpdatedUser)
            });

            const emitSpy = jest.fn();
            app.set('io', { emit: emitSpy });

            const res = await request(app)
                .put('/api/profile')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ name: "Updated Name" });

            expect(res.statusCode).toBe(200);
            expect(emitSpy).toHaveBeenCalledWith(
                "profileUpdated",
                expect.not.objectContaining({ email: expect.anything(), pushSubscriptions: expect.anything() })
            );
        });
    });

    describe('AI Coach Input Validation & Limits', () => {
        it('should reject empty message to coach with 400', async () => {
            const res = await request(app)
                .post('/api/coach/message')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ message: '   ' });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('A valid message is required');
        });

        it('should reject excessively long message to coach with 400', async () => {
            const longMessage = 'x'.repeat(2001);
            const res = await request(app)
                .post('/api/coach/message')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ message: longMessage });

            expect(res.statusCode).toBe(400);
            expect(res.body.message).toContain('Message cannot exceed 2000 characters');
        });
    });

    describe('Auth Refresh Token Validation', () => {
        it('should reject non-string or missing refresh token with 403', async () => {
            const res = await request(app)
                .post('/api/auth/refreshtoken')
                .send({ refreshToken: 12345 });

            expect(res.statusCode).toBe(403);
            expect(res.body.message).toContain('Refresh Token is required');
        });
    });

    describe('Forum Comments Validation & Profile 404 Guard', () => {
        it('should return 400 for invalid postId format when fetching comments', async () => {
            const res = await request(app).get('/api/forum/not-a-valid-id/comments');
            expect(res.statusCode).toBe(400);
            expect(res.body.message).toBe('Invalid post ID format.');
        });

        it('should return 404 if profile update target user does not exist', async () => {
            User.findByIdAndUpdate = jest.fn().mockReturnValue({
                select: jest.fn().mockResolvedValue(null)
            });

            const res = await request(app)
                .put('/api/profile')
                .set('Authorization', `Bearer ${userToken}`)
                .send({ name: 'Ghost Player' });

            expect(res.statusCode).toBe(404);
            expect(res.body.message).toBe('User not found');
        });
    });

    describe('Match Confirmation Elo Persistence', () => {
        it('should save updated Elo on user documents during match confirmation', async () => {
            const mockUser1 = {
                _id: '650000000000000000000001',
                name: 'Player 1',
                singlesElo: 1200,
                save: jest.fn().mockResolvedValue(true)
            };
            const mockUser2 = {
                _id: '650000000000000000000002',
                name: 'Player 2',
                singlesElo: 1200,
                save: jest.fn().mockResolvedValue(true)
            };

            const mockMatch = {
                _id: new mongoose.Types.ObjectId(),
                type: 'singles',
                status: 'pending',
                team1: ['650000000000000000000001'],
                team2: ['650000000000000000000002'],
                team1Score: 21,
                team2Score: 18,
                winner: 'team1',
                submittedBy: '650000000000000000000001',
                eloChanges: [],
                save: jest.fn().mockResolvedValue(true)
            };

            Match.findById = jest.fn().mockResolvedValue(mockMatch);
            User.find = jest.fn()
                .mockImplementationOnce(() => Promise.resolve([mockUser1]))
                .mockImplementationOnce(() => Promise.resolve([mockUser2]));
            User.findById = jest.fn().mockImplementation((id) => Promise.resolve({
                _id: id,
                badges: [],
                stats: { totalMatches: 0, winStreak: 0, highestWinStreak: 0 },
                save: jest.fn().mockResolvedValue(true)
            }));

            const res = await request(app)
                .put(`/api/matches/${mockMatch._id}/confirm`)
                .set('Authorization', `Bearer ${otherUserToken}`);

            expect(res.statusCode).toBe(200);
            expect(mockUser1.save).toHaveBeenCalled();
            expect(mockUser2.save).toHaveBeenCalled();
            expect(mockUser1.singlesElo).toBeGreaterThan(1200);
            expect(mockUser2.singlesElo).toBeLessThan(1200);
        });
    });
});
