import { describe, it, expect } from 'vitest';
import { dockReducer, initialDockState, MAX_WINDOWS, MAX_BUBBLES, NEW_MESSAGE_ID } from './dockReducer';

const person = (n) => ({ _id: `u${n}`, name: `Player ${n}`, avatarUrl: '' });
const open = (state, n, now) => dockReducer(state, { type: 'open', user: person(n), now });
const ids = (list) => list.map((x) => x._id);

describe('dock limits', () => {
    it('keeps at most 2 chat windows and 5 bubbles', () => {
        expect(MAX_WINDOWS).toBe(2);
        expect(MAX_BUBBLES).toBe(5);
    });
});

describe('opening chats', () => {
    it('opens one window per person, side by side', () => {
        let s = open(initialDockState, 1, 1);
        s = open(s, 2, 2);
        expect(ids(s.windows)).toEqual(['u1', 'u2']);
        expect(s.bubbles).toEqual([]);
    });

    it('opening a third minimizes the oldest into a bubble', () => {
        let s = open(initialDockState, 1, 1);
        s = open(s, 2, 2);
        s = open(s, 3, 3);
        expect(ids(s.windows).sort()).toEqual(['u2', 'u3']);
        expect(ids(s.bubbles)).toEqual(['u1']);
    });

    it('opening someone already open does not duplicate their window', () => {
        let s = open(initialDockState, 1, 1);
        s = open(s, 1, 5);
        expect(ids(s.windows)).toEqual(['u1']);
        expect(s.windows[0].lastActive).toBe(5);
    });

    it('opening someone from a bubble moves them out of the bubbles', () => {
        let s = open(initialDockState, 1, 1);
        s = dockReducer(s, { type: 'minimize', id: 'u1' });
        s = open(s, 1, 2);
        expect(ids(s.windows)).toEqual(['u1']);
        expect(s.bubbles).toEqual([]);
    });
});

describe('minimize (-) and close (x)', () => {
    it('minimize turns the window into a bubble', () => {
        let s = open(initialDockState, 1, 1);
        s = dockReducer(s, { type: 'minimize', id: 'u1' });
        expect(s.windows).toEqual([]);
        expect(s.bubbles).toEqual([expect.objectContaining({ _id: 'u1', name: 'Player 1' })]);
    });

    it('close removes the chat completely, with no bubble left behind', () => {
        let s = open(initialDockState, 1, 1);
        s = dockReducer(s, { type: 'close', id: 'u1' });
        expect(s.windows).toEqual([]);
        expect(s.bubbles).toEqual([]);
    });

    it('the newest bubble goes on top and at most 5 are kept', () => {
        let s = initialDockState;
        for (let n = 1; n <= 7; n++) {
            s = open(s, n, n);
            s = dockReducer(s, { type: 'minimize', id: `u${n}` });
        }
        expect(ids(s.bubbles)).toEqual(['u7', 'u6', 'u5', 'u4', 'u3']);
    });

    it("a bubble's x removes it completely", () => {
        let s = open(initialDockState, 1, 1);
        s = dockReducer(s, { type: 'minimize', id: 'u1' });
        s = dockReducer(s, { type: 'dismissBubble', id: 'u1' });
        expect(s.bubbles).toEqual([]);
        expect(s.windows).toEqual([]);
    });
});

describe('new message window', () => {
    it('opens a "To:" window that takes a window slot', () => {
        let s = dockReducer(initialDockState, { type: 'openComposer', now: 1 });
        expect(s.windows).toEqual([expect.objectContaining({ _id: NEW_MESSAGE_ID, isNewMessage: true })]);
        s = dockReducer(s, { type: 'openComposer', now: 2 });
        expect(s.windows).toHaveLength(1);
    });

    it('picking a person turns it into their chat', () => {
        let s = dockReducer(initialDockState, { type: 'openComposer', now: 1 });
        s = dockReducer(s, { type: 'pickRecipient', user: person(4), now: 2 });
        expect(ids(s.windows)).toEqual(['u4']);
    });

    it('picking someone whose chat is already open just closes the composer', () => {
        let s = open(initialDockState, 4, 1);
        s = dockReducer(s, { type: 'openComposer', now: 2 });
        s = dockReducer(s, { type: 'pickRecipient', user: person(4), now: 3 });
        expect(ids(s.windows)).toEqual(['u4']);
    });

    it('minimizing or displacing the composer never makes a bubble', () => {
        let s = dockReducer(initialDockState, { type: 'openComposer', now: 1 });
        s = dockReducer(s, { type: 'minimize', id: NEW_MESSAGE_ID });
        expect(s.bubbles).toEqual([]);
        s = dockReducer(s, { type: 'openComposer', now: 2 });
        s = open(s, 1, 3);
        s = open(s, 2, 4);
        expect(ids(s.bubbles)).toEqual([]);
        expect(ids(s.windows).sort()).toEqual(['u1', 'u2']);
    });
});

describe('incoming messages', () => {
    it('a message from someone not open adds a bubble with an unread count and preview', () => {
        const s = dockReducer(initialDockState, {
            type: 'incoming',
            partner: person(9),
            preview: 'You up for doubles?',
        });
        expect(s.bubbles).toEqual([expect.objectContaining({ _id: 'u9', unreadCount: 1, preview: 'You up for doubles?' })]);
    });

    it('another message bumps the same bubble', () => {
        let s = dockReducer(initialDockState, { type: 'incoming', partner: person(9), preview: 'a' });
        s = dockReducer(s, { type: 'incoming', partner: person(9), preview: 'b' });
        expect(s.bubbles).toEqual([expect.objectContaining({ _id: 'u9', unreadCount: 2, preview: 'b' })]);
    });

    it('a message for an open window changes nothing in the dock', () => {
        const s0 = open(initialDockState, 9, 1);
        const s = dockReducer(s0, { type: 'incoming', partner: person(9), preview: 'hi' });
        expect(s).toBe(s0);
    });

    it('reading a chat clears its bubble count', () => {
        let s = dockReducer(initialDockState, { type: 'incoming', partner: person(9), preview: 'a' });
        s = dockReducer(s, { type: 'clearUnread', id: 'u9' });
        expect(s.bubbles[0].unreadCount).toBe(0);
    });
});
