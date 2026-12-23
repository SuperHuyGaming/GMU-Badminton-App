const fs = require('fs');
const path = require('path');
const { scanForSpam } = require('../services/spamScan');

function makeCursorQuery(docs) {
	return {
		lean: jest.fn().mockReturnValue({
			cursor: jest.fn().mockImplementation(async function* () {
				for (const d of docs) yield d;
			}),
		}),
	};
}

function makeArrayQuery(docs) {
	return {
		lean: jest.fn().mockResolvedValue(docs),
	};
}

describe('scanForSpam service', () => {
	it('flags crypto, nsfw, link-spam, bot-account, and suspicious-name content across posts, comments, and replies', async () => {
		const users = [
			{
				_id: 'u1',
				name: 'Real Player',
				email: 'real@gmu.edu',
				createdAt: '2026-01-10T10:00:00.000Z',
				role: 'user',
				hideFromSearch: false,
			},
			{
				_id: 'u2',
				name: 'Bot Alice',
				email: 'alice.bot.123@gmu.edu',
				createdAt: '2026-02-01T12:00:00.000Z',
				role: 'user',
				hideFromSearch: true,
			},
			{
				_id: 'u3',
				name: 'retfgb rgfbhn',
				email: 'mash@gmu.edu',
				createdAt: '2026-02-05T15:00:00.000Z',
				role: 'user',
				hideFromSearch: false,
			},
		];

		const longCryptoText = `Sell bitcoin fast DM me on telegram ${'extra '.repeat(30)}`;
		const posts = [
			{
				_id: 'p1',
				title: 'Buy BTC now',
				content: longCryptoText,
				authorId: 'u1',
				authorName: 'Real Player',
				createdAt: '2026-03-01T10:00:00.000Z',
				visibility: 'PUBLIC',
				status: 'active',
				comments: [
					{
						_id: 'c1',
						authorId: 'u1',
						authorName: 'Real Player',
						content: 'check https://a.com https://b.com https://c.com',
						timestamp: '2026-03-01T11:00:00.000Z',
					},
					{
						_id: 'c2',
						authorId: 'u1',
						authorName: 'Real Player',
						content: 'Anyone playing doubles at RAC tonight?',
						timestamp: '2026-03-01T11:05:00.000Z',
					},
				],
			},
			{
				_id: 'p2',
				title: 'Deleted spam post',
				content: 'Send nudes and buy bitcoin',
				authorId: 'u2',
				authorName: 'Bot Alice',
				createdAt: '2026-03-02T10:00:00.000Z',
				visibility: 'PUBLIC',
				status: 'deleted',
				comments: [
					{
						_id: 'c3',
						authorId: 'u2',
						authorName: 'Bot Alice',
						content: 'comment on deleted post',
						timestamp: '2026-03-02T11:00:00.000Z',
					},
				],
			},
			{
				_id: 'p3',
				title: 'Normal badminton meetup',
				content: 'Courts 1-3 at 6pm!',
				authorId: 'u1',
				authorName: 'Real Player',
				createdAt: '2026-03-03T10:00:00.000Z',
				visibility: 'PUBLIC',
				status: 'active',
				comments: [],
			},
			{
				_id: 'p4',
				title: 'Hello',
				content: 'Just checking in',
				authorId: 'u3',
				authorName: 'retfgb rgfbhn',
				createdAt: '2026-03-04T10:00:00.000Z',
				visibility: 'FRIENDS_ONLY',
				status: 'active',
				comments: [],
			},
		];

		const replies = [
			{
				_id: 'r1',
				postId: 'p3',
				authorId: 'u1',
				authorName: 'Real Player',
				content: 'check my OnlyFans for nudes',
				timestamp: '2026-03-05T09:00:00.000Z',
			},
			{
				_id: 'r2',
				postId: 'p3',
				authorId: 'u1',
				authorName: 'Real Player',
				content: 'See you on court 2!',
				timestamp: '2026-03-05T09:05:00.000Z',
			},
		];

		const User = { find: jest.fn().mockReturnValue(makeArrayQuery(users)) };
		const Post = { find: jest.fn().mockReturnValue(makeCursorQuery(posts)) };
		const Reply = { find: jest.fn().mockReturnValue(makeCursorQuery(replies)) };

		const result = await scanForSpam({ User, Post, Reply });

		expect(result.skippedDeleted).toBe(1);
		expect(result.items).toHaveLength(4);

		// Sorted newest first
		expect(result.items.map((i) => i.id)).toEqual(['r1', 'p4', 'c1', 'p1']);

		const cryptoPost = result.items.find((i) => i.id === 'p1');
		expect(cryptoPost).toEqual({
			kind: 'post',
			id: 'p1',
			postId: 'p1',
			authorId: 'u1',
			authorName: 'Real Player',
			reasons: ['crypto-spam'],
			excerpt: expect.any(String),
			createdAt: '2026-03-01T10:00:00.000Z',
			visibility: 'PUBLIC',
			status: 'active',
		});
		expect(cryptoPost.excerpt.length).toBeLessThanOrEqual(120);
		expect(cryptoPost).not.toHaveProperty('authorEmail');
		expect(cryptoPost).not.toHaveProperty('email');

		const linkComment = result.items.find((i) => i.id === 'c1');
		expect(linkComment).toMatchObject({
			kind: 'comment',
			id: 'c1',
			postId: 'p1',
			authorId: 'u1',
			authorName: 'Real Player',
			reasons: ['link-spam'],
			visibility: 'PUBLIC',
			status: 'active',
		});

		const nsfwReply = result.items.find((i) => i.id === 'r1');
		expect(nsfwReply).toMatchObject({
			kind: 'reply',
			id: 'r1',
			postId: 'p3',
			authorId: 'u1',
			authorName: 'Real Player',
			reasons: ['nsfw'],
		});

		const suspPost = result.items.find((i) => i.id === 'p4');
		expect(suspPost).toMatchObject({
			kind: 'post',
			id: 'p4',
			postId: 'p4',
			authorId: 'u3',
			authorName: 'retfgb rgfbhn',
			reasons: ['suspicious-name'],
			visibility: 'FRIENDS_ONLY',
			status: 'active',
		});

		// Candidate bot/suspicious accounts with hidden flag and no emails
		expect(result.accounts).toHaveLength(2);
		const botAcc = result.accounts.find((a) => a.id === 'u2');
		expect(botAcc).toEqual({
			id: 'u2',
			name: 'Bot Alice',
			reasons: ['bot-account'],
			hidden: true,
			createdAt: '2026-02-01T12:00:00.000Z',
		});
		expect(botAcc).not.toHaveProperty('email');

		const suspAcc = result.accounts.find((a) => a.id === 'u3');
		expect(suspAcc).toEqual({
			id: 'u3',
			name: 'retfgb rgfbhn',
			reasons: ['suspicious-name'],
			hidden: false,
			createdAt: '2026-02-05T15:00:00.000Z',
		});
		expect(suspAcc).not.toHaveProperty('email');
	});

	it('works when mocked Post.find().lean() and Reply.find().lean() resolve to plain arrays', async () => {
		const User = {
			find: jest.fn().mockReturnValue(
				makeArrayQuery([{ _id: 'u9', name: 'Test User', email: 'test@example.com', hideFromSearch: false }])
			),
		};
		const Post = {
			find: jest.fn().mockReturnValue(
				makeArrayQuery([
					{
						_id: 'p9',
						title: 'Hello',
						content: 'World',
						authorId: 'u9',
						authorName: 'Test User',
						timestamp: '2026-04-01T00:00:00.000Z',
						status: 'active',
						comments: [],
					},
				])
			),
		};
		const Reply = { find: jest.fn().mockReturnValue(makeArrayQuery([])) };

		const result = await scanForSpam({ User, Post, Reply });
		expect(result.skippedDeleted).toBe(0);
		expect(result.items).toHaveLength(1);
		expect(result.items[0].reasons).toEqual(['bot-account']);
		expect(result.accounts).toHaveLength(1);
		expect(result.accounts[0]).toMatchObject({ id: 'u9', name: 'Test User', hidden: false });
	});

	it('returns empty collections when no spam exists', async () => {
		const User = { find: jest.fn().mockReturnValue(makeArrayQuery([])) };
		const Post = { find: jest.fn().mockReturnValue(makeArrayQuery([])) };
		const Reply = { find: jest.fn().mockReturnValue(makeArrayQuery([])) };

		const result = await scanForSpam({ User, Post, Reply });
		expect(result).toEqual({ items: [], total: 0, accounts: [], skippedDeleted: 0 });
	});

	it('returns the newest 300 and says how many there are', async () => {
		const posts = Array.from({ length: 320 }, (_, i) => ({ _id: `p${i}`, title: 'Hi', content: 'check my OnlyFans for nudes', authorName: 'x', createdAt: new Date(2026, 0, 1, 0, i) }));
		const User = { find: jest.fn().mockReturnValue(makeArrayQuery([])) };
		const Post = { find: jest.fn().mockReturnValue(makeArrayQuery(posts)) };
		const Reply = { find: jest.fn().mockReturnValue(makeArrayQuery([])) };
		const result = await scanForSpam({ User, Post, Reply });
		expect(result.total).toBe(320);
		expect(result.items).toHaveLength(300);
		expect(result.items[0].id).toBe('p319');
	});
});

describe('spamScan service is strictly read-only', () => {
	it('contains no database write calls of any kind', () => {
		const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'spamScan.js'), 'utf8');
		expect(src).not.toMatch(
			/\.(updateOne|updateMany|deleteOne|deleteMany|findOneAndUpdate|findByIdAndUpdate|findOneAndDelete|findByIdAndDelete|findOneAndReplace|replaceOne|insertMany|bulkWrite|save|remove|create)\s*\(/
		);
		expect(src).not.toMatch(/\$set|\$unset|\$pull|\$push|\$addToSet/);
	});
});
