const mongoose = require('mongoose');

jest.mock('../utils/kafkaProducer', () => ({
	isKafkaEnabled: jest.fn(() => true),
	publishEventInBackground: jest.fn(),
	publishEvent: jest.fn().mockResolvedValue(),
}));

const kafkaProducer = require('../utils/kafkaProducer');
const User = require('../models/User');

describe('User user-events sanitization (Issue C1)', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		kafkaProducer.isKafkaEnabled.mockReturnValue(true);
	});

	const buildUserDoc = () =>
		new User({
			name: 'Alice Player',
			email: 'alice@gmu.edu',
			password: 'hashed-password-secret',
			pushSubscriptions: [{ endpoint: 'https://push.example/sub1' }],
			bookmarkedPosts: [new mongoose.Types.ObjectId()],
			savedPosts: [new mongoose.Types.ObjectId()],
			friendRequests: [new mongoose.Types.ObjectId()],
			sentFriendRequests: [new mongoose.Types.ObjectId()],
			rsvpedTournaments: [new mongoose.Types.ObjectId()],
		});

	it('strips bookmarkedPosts and savedPosts alongside password, email, and pushSubscriptions on user.updated', async () => {
		const doc = buildUserDoc();

		await User.schema.s.hooks.execPost('save', doc, [doc]);

		expect(kafkaProducer.publishEventInBackground).toHaveBeenCalledWith(
			'user-events',
			expect.objectContaining({ type: 'user.updated' })
		);
		const [, event] = kafkaProducer.publishEventInBackground.mock.calls[0];
		expect(event.payload.password).toBeUndefined();
		expect(event.payload.email).toBeUndefined();
		expect(event.payload.pushSubscriptions).toBeUndefined();
		expect(event.payload.bookmarkedPosts).toBeUndefined();
		expect(event.payload.savedPosts).toBeUndefined();
		expect(event.payload.friendRequests).toBeUndefined();
		expect(event.payload.sentFriendRequests).toBeUndefined();
		expect(event.payload.rsvpedTournaments).toBeUndefined();
		expect(event.payload.name).toBe('Alice Player');
	});

	it('strips bookmarkedPosts and savedPosts on user.deleted', async () => {
		const doc = buildUserDoc();

		await User.schema.s.hooks.execPost('findOneAndDelete', null, [doc]);

		expect(kafkaProducer.publishEventInBackground).toHaveBeenCalledWith(
			'user-events',
			expect.objectContaining({ type: 'user.deleted' })
		);
		const [, event] = kafkaProducer.publishEventInBackground.mock.calls[0];
		expect(event.payload.password).toBeUndefined();
		expect(event.payload.email).toBeUndefined();
		expect(event.payload.pushSubscriptions).toBeUndefined();
		expect(event.payload.bookmarkedPosts).toBeUndefined();
		expect(event.payload.savedPosts).toBeUndefined();
		expect(event.payload.friendRequests).toBeUndefined();
		expect(event.payload.sentFriendRequests).toBeUndefined();
		expect(event.payload.rsvpedTournaments).toBeUndefined();
	});
});
