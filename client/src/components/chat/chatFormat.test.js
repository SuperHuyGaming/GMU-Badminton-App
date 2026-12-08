import { describe, it, expect } from 'vitest';
import {
    getPartner,
    formatShortAgo,
    formatSentAgo,
    previewText,
    needsTimeDivider,
    formatDividerTime,
} from './chatFormat';

const at = (y, mo, d, h, mi) => new Date(y, mo, d, h, mi).getTime();
const NOW = at(2026, 11, 3, 12, 0); // Dec 3 2026, 12:00 local

describe('getPartner', () => {
    it('reads the other person from any conversation shape', () => {
        expect(getPartner({ friend: { _id: 'a' } })).toEqual({ _id: 'a' });
        expect(getPartner({ partner: { _id: 'b' } })).toEqual({ _id: 'b' });
        expect(getPartner({ user: { _id: 'c' } })).toEqual({ _id: 'c' });
        expect(getPartner(null)).toEqual({});
    });
});

describe('formatShortAgo (list timestamps like "1m", "6h")', () => {
    it('counts up from now to minutes, hours and days, then shows the date', () => {
        expect(formatShortAgo(NOW - 20 * 1000, NOW)).toBe('now');
        expect(formatShortAgo(NOW - 5 * 60 * 1000, NOW)).toBe('5m');
        expect(formatShortAgo(NOW - 3 * 60 * 60 * 1000, NOW)).toBe('3h');
        expect(formatShortAgo(NOW - 2 * 24 * 60 * 60 * 1000, NOW)).toBe('2d');
        expect(formatShortAgo(at(2026, 10, 20, 9, 0), NOW)).toBe('Nov 20');
    });

    it('returns an empty string for a missing or bad date', () => {
        expect(formatShortAgo(undefined, NOW)).toBe('');
        expect(formatShortAgo('not a date', NOW)).toBe('');
    });
});

describe('formatSentAgo (under my last message)', () => {
    it('reads naturally', () => {
        expect(formatSentAgo(NOW - 10 * 1000, NOW)).toBe('Sent just now');
        expect(formatSentAgo(NOW - 60 * 1000, NOW)).toBe('Sent 1m ago');
        expect(formatSentAgo(NOW - 2 * 60 * 60 * 1000, NOW)).toBe('Sent 2h ago');
        expect(formatSentAgo(at(2026, 10, 20, 9, 0), NOW)).toBe('Sent Nov 20');
    });
});

describe('previewText (the grey line under a name)', () => {
    it('prefixes my own last message with "You:"', () => {
        expect(previewText({ lastMessage: { content: 'Did you sleep well?', sender: { _id: 'me' } } }, 'me'))
            .toBe('You: Did you sleep well?');
        expect(previewText({ lastMessage: { content: 'See you', sender: 'me' } }, 'me')).toBe('You: See you');
    });

    it('shows their message as is, and plain strings as is', () => {
        expect(previewText({ lastMessage: { content: 'okay', sender: { _id: 'them' } } }, 'me')).toBe('okay');
        expect(previewText({ lastMessage: 'Ready for court 3?' }, 'me')).toBe('Ready for court 3?');
    });

    it('says so when there is nothing yet', () => {
        expect(previewText({}, 'me')).toBe('No messages yet');
    });

    it('replaces single photo, link, and attachment URLs with friendly previews without doubling "You"', () => {
        const photo = 'https://res.cloudinary.com/demo/image/upload/v1/court.jpg';
        const link = 'https://recreation.gmu.edu/facilities-hours/';
        const video = 'https://res.cloudinary.com/demo/video/upload/v1/match.mp4';

        expect(previewText({ lastMessage: { content: photo, sender: { _id: 'them' } } }, 'me')).toBe('Sent a photo');
        expect(previewText({ lastMessage: { content: photo, sender: { _id: 'me' } } }, 'me')).toBe('You sent a photo');
        expect(previewText({ lastMessage: { content: link, sender: { _id: 'them' } } }, 'me')).toBe('Sent a link');
        expect(previewText({ lastMessage: { content: link, sender: { _id: 'me' } } }, 'me')).toBe('You sent a link');
        expect(previewText({ lastMessage: { content: video, sender: { _id: 'them' } } }, 'me')).toBe('Sent an attachment');
        expect(previewText({ lastMessage: { content: video, sender: { _id: 'me' } } }, 'me')).toBe('You sent an attachment');
        expect(previewText({ lastMessage: { content: `Check ${link}`, sender: { _id: 'them' } } }, 'me'))
            .toBe(`Check ${link}`);
    });
});

describe('time dividers inside a chat', () => {
    it('starts a new divider on the first message and after a 15-minute gap', () => {
        const m = (t) => ({ createdAt: new Date(t).toISOString() });
        expect(needsTimeDivider(null, m(NOW))).toBe(true);
        expect(needsTimeDivider(m(NOW - 5 * 60 * 1000), m(NOW))).toBe(false);
        expect(needsTimeDivider(m(NOW - 16 * 60 * 1000), m(NOW))).toBe(true);
    });

    it('labels today with the time and older days with the date too', () => {
        expect(formatDividerTime(at(2026, 11, 3, 9, 29), NOW)).toBe('9:29 AM');
        expect(formatDividerTime(at(2026, 11, 1, 18, 5), NOW)).toBe('Dec 1, 6:05 PM');
    });
});
