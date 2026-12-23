const webpush = require('web-push');
const User = require('../models/User');
const { sendPushToUser, sendPushToAllUsers } = require('../utils/pushNotifications');

jest.mock('web-push', () => ({
	setVapidDetails: jest.fn(),
	sendNotification: jest.fn().mockResolvedValue({ statusCode: 201 })
}));

jest.mock('../models/User');

describe('Targeted Web Push Notifications Suite (sendPushToUser)', () => {
	const mockUserId = '660000000000000000000055';

	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('returns error when userId is missing', async () => {
		const result = await sendPushToUser(null, { title: 'Test', body: 'Message' });
		expect(result.success).toBe(false);
		expect(result.reason).toBe('missing_user_id');
		expect(webpush.sendNotification).not.toHaveBeenCalled();
	});

	it('returns error when user has no active push subscriptions', async () => {
		User.findById.mockResolvedValue({
			_id: mockUserId,
			name: 'No Sub User',
			pushSubscriptions: []
		});

		const result = await sendPushToUser(mockUserId, { title: 'Test', body: 'Message' });
		expect(result.success).toBe(false);
		expect(result.reason).toBe('no_active_subscriptions');
		expect(webpush.sendNotification).not.toHaveBeenCalled();
	});

	it('delivers targeted notification to user subscriptions and handles object payload', async () => {
		const mockSub1 = { endpoint: 'https://fcm.googleapis.com/fcm/send/sub1', keys: { p256dh: 'k1', auth: 'a1' } };
		const mockSub2 = { endpoint: 'https://fcm.googleapis.com/fcm/send/sub2', keys: { p256dh: 'k2', auth: 'a2' } };

		const mockUser = {
			_id: mockUserId,
			name: 'Subscribed User',
			pushSubscriptions: [mockSub1, mockSub2],
			save: jest.fn().mockResolvedValue(true)
		};

		User.findById.mockResolvedValue(mockUser);
		webpush.sendNotification.mockResolvedValue({ statusCode: 201 });

		const payload = {
			title: '🏸 Rally Confirmed!',
			body: 'You have been promoted to confirmed!',
			url: '/community?postId=123'
		};

		const result = await sendPushToUser(mockUserId, payload);
		expect(result.success).toBe(true);
		expect(result.sentCount).toBe(2);
		expect(webpush.sendNotification).toHaveBeenCalledTimes(2);
		expect(webpush.sendNotification).toHaveBeenCalledWith(
			mockSub1,
			expect.stringContaining('Rally Confirmed!'),
			expect.objectContaining({ timeout: expect.any(Number) })
		);
	});

	it('accepts title, body, url as positional arguments', async () => {
		const mockSub = { endpoint: 'https://fcm.googleapis.com/fcm/send/sub1', keys: { p256dh: 'k1', auth: 'a1' } };
		const mockUser = {
			_id: mockUserId,
			pushSubscriptions: [mockSub],
			save: jest.fn().mockResolvedValue(true)
		};

		User.findById.mockResolvedValue(mockUser);
		webpush.sendNotification.mockResolvedValue({ statusCode: 201 });

		const result = await sendPushToUser(mockUserId, 'Match Challenge Accepted', 'Opponent accepted', '/community');
		expect(result.success).toBe(true);
		expect(webpush.sendNotification).toHaveBeenCalledWith(
			mockSub,
			JSON.stringify({
				title: 'Match Challenge Accepted',
				body: 'Opponent accepted',
				url: '/community'
			}),
			expect.objectContaining({ timeout: expect.any(Number) })
		);
	});

	it('prunes expired 410 Gone subscriptions automatically', async () => {
		const validSub = { endpoint: 'https://fcm.googleapis.com/fcm/send/valid', keys: { p256dh: 'k1', auth: 'a1' } };
		const expiredSub = { endpoint: 'https://fcm.googleapis.com/fcm/send/expired', keys: { p256dh: 'k2', auth: 'a2' } };

		const mockUser = {
			_id: mockUserId,
			pushSubscriptions: [validSub, expiredSub],
			save: jest.fn().mockResolvedValue(true)
		};

		User.findById.mockResolvedValue(mockUser);

		webpush.sendNotification.mockImplementation((sub) => {
			if (sub.endpoint.includes('expired')) {
				const err = new Error('Subscription expired');
				err.statusCode = 410;
				return Promise.reject(err);
			}
			return Promise.resolve({ statusCode: 201 });
		});

		const result = await sendPushToUser(mockUserId, { title: 'Update', body: 'Hi' });
		expect(result.success).toBe(true);
		expect(result.sentCount).toBe(1);
		// Cleanup must be an atomic $pull, never a whole-document save
		expect(mockUser.save).not.toHaveBeenCalled();
		expect(User.updateOne).toHaveBeenCalledWith(
			{ _id: mockUserId },
			{ $pull: { pushSubscriptions: { endpoint: { $in: ['https://fcm.googleapis.com/fcm/send/expired'] } } } }
		);
	});
});

describe("sendPushToAllUsers", () => {
	const member = (n) => ({ _id: `u${n}`, pushSubscriptions: [{ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: {} }] });
	let sendPushToAll;
	let push;
	beforeEach(() => {
		jest.resetModules();
		process.env.VAPID_PUBLIC_KEY = "public";
		process.env.VAPID_PRIVATE_KEY = "private";
		push = require("web-push");
		const members = Array.from({ length: 45 }, (_, i) => member(i));
		require("../models/User").find.mockReturnValue({ select: () => ({ lean: () => ({ cursor: () => members }) }) });
		sendPushToAll = require("../utils/pushNotifications").sendPushToAllUsers;
	});
	afterEach(() => {
		delete process.env.VAPID_PUBLIC_KEY;
		delete process.env.VAPID_PRIVATE_KEY;
	});

	it("reaches every member, several at a time but never all at once, also when one fails", async () => {
		let open = 0;
		let most = 0;
		push.sendNotification.mockImplementation(async (sub) => {
			most = Math.max(most, ++open);
			await new Promise((resolve) => setTimeout(resolve, 5));
			open--;
			if (sub.endpoint.endsWith("/7")) throw new Error("no answer");
		});
		await sendPushToAll("Deadline", "Registration closes tonight", "/events");
		const reached = new Set(push.sendNotification.mock.calls.map(([sub]) => sub.endpoint));
		expect(reached.size).toBe(45);
		expect(push.sendNotification).toHaveBeenCalledTimes(45);
		expect(most).toBeGreaterThan(1);
		expect(most).toBeLessThanOrEqual(20);
	});

	it("does not wait forever for a service that stops answering", async () => {
		push.sendNotification.mockResolvedValue({ statusCode: 201 });
		await sendPushToAll("Deadline", "Registration closes tonight");
		expect(push.sendNotification.mock.calls[0][2].timeout).toBeLessThanOrEqual(15000);
	});
});
