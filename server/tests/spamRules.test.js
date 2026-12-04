const fs = require('fs');
const path = require('path');
const {
	matchCrypto,
	matchNsfw,
	countExternalLinks,
	botAccountReason,
	isSuspiciousName,
	classifyText,
	classifyAuthor,
	maskEmail,
} = require('../utils/spamRules');

describe('crypto-spam', () => {
	it.each([
		'sell bitcoin fast DM me',
		'Buy BTC now, prices going up',
		'Best crypto signals in town',
		'Earn $500 per day with Ethereum',
		'Send USDT to my wallet and I will double it',
		'Guaranteed profit, investment opportunity, contact me on Telegram',
		'message me on whatsapp for trading signals',
		'join t.me/fastmoney',
	])('flags %p', (text) => {
		expect(matchCrypto(text)).toBe(true);
	});

	it.each([
		'the shuttle cost 12 bucks',
		'I lost my wallet at the RAC, has anyone seen it?',
		'Anyone want to play doubles tonight?',
		'Bit of a slow game but fun',
		'Selling my old Yonex racket, $40',
	])('does not flag %p', (text) => {
		expect(matchCrypto(text)).toBe(false);
	});
});

describe('nsfw', () => {
	it.each(['send nudes', 'check my OnlyFans', 'XXX videos here', 'looking for a hookup tonight', 'this is fucking great'])('flags %p', (text) => {
		expect(matchNsfw(text)).toBe(true);
	});

	it.each(['new shuttlecock tube for sale', 'Sussex vs Essex rematch', 'great smash, nice footwork', 'Dickinson courts are open'])(
		'does not flag %p',
		(text) => {
			expect(matchNsfw(text)).toBe(false);
		}
	);
});

describe('link-spam', () => {
	it('counts external links, ignoring the app and its own domains', () => {
		expect(countExternalLinks('see https://a.com and http://b.org and www.c.net')).toBe(3);
		expect(countExternalLinks('court map https://gmubadmintonschedule.bentruong.dev/post/1')).toBe(0);
	});

	it('flags three or more external links', () => {
		expect(classifyText('https://a.com https://b.com https://c.com')).toContain('link-spam');
		expect(classifyText('one link https://a.com')).not.toContain('link-spam');
	});
});

describe('bot-account', () => {
	it.each([
		[{ name: 'Bot Alice', email: 'alice.bot.123@gmu.edu' }],
		[{ name: 'Bot Bob', email: 'someone@gmu.edu' }],
		[{ name: 'Real Name', email: 'bob.bot.1700000000@gmu.edu' }],
		[{ name: 'Test User', email: 'x@gmu.edu' }],
		[{ name: 'Demo Player', email: 'x@gmu.edu' }],
		[{ name: 'User 3', email: 'x@gmu.edu' }],
		[{ name: 'Pat', email: 'pat@example.com' }],
		[{ name: 'Pat', email: 'pat@mail.test' }],
	])('flags %p', (author) => {
		expect(botAccountReason(author)).toBeTruthy();
	});

	it.each([
		[{ name: 'Nolan Nguyen', email: 'nolan@gmu.edu' }],
		[{ name: 'Botond Kiss', email: 'bkiss@gmu.edu' }],
		[{ name: 'Abbott Lee', email: 'alee@utah.edu' }],
	])('does not flag %p', (author) => {
		expect(botAccountReason(author)).toBeNull();
	});
});

describe('suspicious-name', () => {
	it.each(['retfgb rgfbhn', 'fregrdsf vgaresgdsg', '11', '1 1', 'asdf qwer'])('flags keyboard-mash or digit-only names: %p', (name) => {
		expect(isSuspiciousName(name)).toBe(true);
	});

	it.each(['Ken Nguyen', 'Thanh Trinh', 'Nhung Pham', 'Wynn', 'Chloe', 'Huy Ngoc Minh Truong', 'Ng'])('keeps real names: %p', (name) => {
		expect(isSuspiciousName(name)).toBe(false);
	});
});

describe('classifyAuthor and classifyText', () => {
	it('combines reasons and lists each once', () => {
		expect(classifyText('sell bitcoin and send nudes')).toEqual(expect.arrayContaining(['crypto-spam', 'nsfw']));
		expect(classifyAuthor({ name: 'Bot Alice', email: 'alice.bot.1@gmu.edu' })).toEqual(['bot-account']);
		expect(classifyAuthor({ name: 'retfgb rgfbhn', email: 'a@gmu.edu' })).toEqual(['suspicious-name']);
		expect(classifyAuthor(null)).toEqual([]);
	});
});

describe('maskEmail', () => {
	it('never shows an address in full', () => {
		expect(maskEmail('nolan.nguyen@utah.edu')).toBe('n***n@utah.edu');
		expect(maskEmail('ab@gmu.edu')).toBe('a***@gmu.edu');
		expect(maskEmail('')).toBe('');
	});
});

describe('spam report is read-only', () => {
	it('contains no write calls of any kind', () => {
		const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'spam-report.js'), 'utf8');
		expect(src).not.toMatch(/\.(updateOne|updateMany|deleteOne|deleteMany|findOneAndUpdate|findByIdAndUpdate|findOneAndDelete|findByIdAndDelete|findOneAndReplace|replaceOne|insertMany|bulkWrite|save|remove|create)\s*\(/);
		expect(src).not.toMatch(/\$set|\$unset|\$pull|\$push|\$addToSet/);
	});
});
