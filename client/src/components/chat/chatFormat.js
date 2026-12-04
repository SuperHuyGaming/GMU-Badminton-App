// Small text helpers shared by the Chats dropdown, the docked chat windows and the bubbles.
import { idOf } from '../../utils/chatState';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DIVIDER_GAP = 15 * MINUTE;

export const getPartner = (c) => (c && (c.friend || c.partner || c.user)) || c || {};

const toTime = (value) => {
    if (value === undefined || value === null || value === '') return NaN;
    const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
    return Number.isFinite(t) ? t : NaN;
};

const shortDate = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const clockTime = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** "now", "5m", "3h", "2d", then "Nov 20": the time next to a conversation in a list. */
export function formatShortAgo(value, now = Date.now()) {
    const t = toTime(value);
    if (Number.isNaN(t)) return '';
    const diff = Math.max(0, now - t);
    if (diff < MINUTE) return 'now';
    if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
    if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
    if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d`;
    return shortDate(t);
}

/** "Sent just now", "Sent 5m ago", "Sent Nov 20": under my own last message. */
export function formatSentAgo(value, now = Date.now()) {
    const t = toTime(value);
    if (Number.isNaN(t)) return '';
    const diff = Math.max(0, now - t);
    if (diff < MINUTE) return 'Sent just now';
    if (diff < 7 * DAY) return `Sent ${formatShortAgo(t, now)} ago`;
    return `Sent ${shortDate(t)}`;
}

/** The grey line under a name: their last message, or "You: ..." for mine. */
export function previewText(conversation, selfId) {
    const last = conversation?.lastMessage;
    if (!last) return 'No messages yet';
    if (typeof last === 'string') return last;
    const content = last.content || '';
    if (!content) return 'No messages yet';
    const mine = selfId && String(idOf(last.sender)) === String(selfId);
    return mine ? `You: ${content}` : content;
}

const messageTime = (m) => toTime(m?.createdAt || m?.timestamp);

/** A time divider goes before the first message and after a 15-minute pause. */
export function needsTimeDivider(previous, current) {
    if (!previous) return true;
    const a = messageTime(previous);
    const b = messageTime(current);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return b - a >= DIVIDER_GAP;
}

/** "9:29 AM" today, "Dec 1, 6:05 PM" on another day. */
export function formatDividerTime(value, now = Date.now()) {
    const t = toTime(value);
    if (Number.isNaN(t)) return '';
    const sameDay = new Date(t).toDateString() === new Date(now).toDateString();
    return sameDay ? clockTime(t) : `${shortDate(t)}, ${clockTime(t)}`;
}
