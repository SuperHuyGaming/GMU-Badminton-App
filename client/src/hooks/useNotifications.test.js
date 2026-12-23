import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { useNotifications } from './useNotifications';
import { ForumRedirect } from '../App';
import { markChatVisible } from '../utils/chatState';

// Hoisted socket mock
const { mockSocketListeners, mockSocketInstance } = vi.hoisted(() => {
	const listeners = {};
	const instance = {
		emit: vi.fn(),
		on: vi.fn((event, cb) => {
			listeners[event] = cb;
		}),
		off: vi.fn((event, cb) => {
			if (cb && listeners[event] === cb) {
				delete listeners[event];
			} else if (!cb) {
				delete listeners[event];
			}
		}),
	};
	return { mockSocketListeners: listeners, mockSocketInstance: instance };
});

vi.mock('../utils/socket', () => ({
	default: mockSocketInstance,
}));

const mockSetToastMessage = vi.fn();
let mockUser = { _id: 'user_123', id: 'user_123', name: 'Test User' };
vi.mock('../context/AuthContext', () => ({
	useAuth: () => ({
		user: mockUser,
		setToastMessage: mockSetToastMessage,
	}),
}));

vi.mock('../utils/api', () => ({
	default: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({
	toast: Object.assign(vi.fn(), { dismiss: vi.fn() }),
}));

import apiFetch from '../utils/api';
import { toast } from 'react-hot-toast';

describe('useNotifications hook', () => {
	const initialNotifs = [
		{ _id: 'n1', targetUserId: 'user_123', message: 'Comment on your post', read: false, time: '2026-10-28T01:00:00Z' },
		{ _id: 'n2', targetUserId: 'user_123', message: 'Alice liked your post', read: true, time: '2026-10-28T00:50:00Z' },
		{ _id: 'n3', targetUserId: 'user_123', message: 'Bob challenged you', read: false, time: '2026-10-28T00:40:00Z' },
	];

	const initialChats = [
		{ _id: 'c1', friend: { _id: 'u2', name: 'Charlie' }, unreadCount: 2 },
		{ _id: 'c2', friend: { _id: 'u3', name: 'Dave' }, unreadCount: 1 },
	];

	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.setItem('accessToken', 'mock-token');
		mockUser = { _id: 'user_123', id: 'user_123', name: 'Test User' };

		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/forum/notifications/user_123') {
				return {
					ok: true,
					json: async () => JSON.parse(JSON.stringify(initialNotifs)),
				};
			}
			if (url === '/api/messages/recent/user_123') {
				return {
					ok: true,
					json: async () => JSON.parse(JSON.stringify(initialChats)),
				};
			}
			return {
				ok: true,
				json: async () => ({ success: true }),
			};
		});
	});

	afterEach(() => {
		localStorage.clear();
	});

	it('fetches initial notifications and computes unreadCount and unreadMessages', async () => {
		const { result } = renderHook(() => useNotifications());

		// Initially loading
		await waitFor(() => {
			expect(result.current.loading).toBe(false);
		});

		expect(mockSocketInstance.emit).toHaveBeenCalledWith('joinUserRoom', { userId: 'user_123', token: 'mock-token' });
		expect(result.current.notifications).toHaveLength(3);
		expect(result.current.unreadCount).toBe(2);
		expect(result.current.unreadMessages).toBe(3);
	});

	it('rejoins after every dropped connection, retrying a refused join each time, and recounts unread', async () => {
		const joins = () => mockSocketInstance.emit.mock.calls.filter(([event]) => event === 'joinUserRoom').length;
		const { result } = renderHook(() => useNotifications());
		await waitFor(() => expect(result.current.unreadMessages).toBe(3));

		vi.useFakeTimers();
		try {
			for (let drop = 1; drop <= 2; drop += 1) {
				initialChats[0].unreadCount = 2 + drop;
				const before = joins();
				act(() => {
					mockSocketListeners['disconnect']();
					mockSocketListeners['connect']();
					mockSocketListeners['joinUserRoomError']();
				});
				await act(() => vi.advanceTimersByTimeAsync(3000));
				expect(joins()).toBe(before + 2); // the join, and one retry
				expect(result.current.unreadMessages).toBe(3 + drop);
			}
		} finally {
			vi.useRealTimers();
			initialChats[0].unreadCount = 2;
		}
	});

	it('keeps trying to join when it is refused more than once, waiting longer each time, and stops when done', async () => {
		const joins = () => mockSocketInstance.emit.mock.calls.filter(([event]) => event === 'joinUserRoom').length;
		const { result, unmount } = renderHook(() => useNotifications());
		await waitFor(() => expect(result.current.loading).toBe(false));
		vi.useFakeTimers();
		try {
			for (const wait of [3000, 6000, 12000]) {
				const before = joins();
				act(() => mockSocketListeners['joinUserRoomError']());
				await act(() => vi.advanceTimersByTimeAsync(wait - 1));
				expect(joins()).toBe(before);
				await act(() => vi.advanceTimersByTimeAsync(1));
				expect(joins()).toBe(before + 1);
			}
			act(() => mockSocketListeners['joinUserRoomError']());
			const before = joins();
			unmount();
			await act(() => vi.advanceTimersByTimeAsync(60000));
			expect(joins()).toBe(before);
		} finally {
			vi.useRealTimers();
		}
	});

	it('loads what it missed once the connection is there, when the app was opened offline', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const online = apiFetch.getMockImplementation();
		apiFetch.mockRejectedValue(new TypeError('Failed to fetch'));
		const { result } = renderHook(() => useNotifications());
		await waitFor(() => expect(result.current.loading).toBe(false));
		apiFetch.mockImplementation(online);
		act(() => mockSocketListeners['connect']());
		await waitFor(() => expect(result.current.unreadMessages).toBe(3));
		expect(result.current.notifications).toHaveLength(3);
	});

	it('retries initial load on connect when apiFetch resolves with an offline response ({ ok: false, status: 0 })', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const online = apiFetch.getMockImplementation();
		apiFetch.mockResolvedValue({
			ok: false,
			status: 0,
			json: async () => ({ message: 'Network offline' }),
		});

		const { result } = renderHook(() => useNotifications());
		await waitFor(() => expect(result.current.loading).toBe(false));
		expect(result.current.notifications).toHaveLength(0);

		apiFetch.mockImplementation(online);
		act(() => mockSocketListeners['connect']());

		await waitFor(() => expect(result.current.unreadMessages).toBe(3));
		expect(result.current.notifications).toHaveLength(3);
	});

	it.each([
		['resolved 401', () => apiFetch.mockResolvedValue({ ok: false, status: 401, json: async () => ({ message: 'Unauthorized' }) })],
		['resolved 403', () => apiFetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: 'Forbidden' }) })],
		['resolved 404', () => apiFetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({ message: 'Not found' }) })],
		['resolved 500', () => apiFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: 'Server error' }) })],
	])('does not retry startup load on timer or reconnect after a %s response', async (_label, setupFailure) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		setupFailure();

		vi.useFakeTimers();
		try {
			const { result } = renderHook(() => useNotifications());
			await act(async () => { await Promise.resolve(); });
			expect(result.current.loading).toBe(false);
			expect(result.current.error).toBe(true);

			apiFetch.mockClear();
			await act(() => vi.advanceTimersByTimeAsync(120000));
			act(() => mockSocketListeners['connect']());
			act(() => mockSocketListeners['connect']());

			expect(apiFetch).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it.each([429, 502, 503, 504])('retries first load with growing waits on %i until the server wakes up', async (status) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const online = apiFetch.getMockImplementation();
		let failuresLeft = 2;
		apiFetch.mockImplementation(async (url) => {
			if (failuresLeft > 0) {
				const err = new Error(`HTTP ${status}`);
				err.status = status;
				throw err;
			}
			return online(url);
		});

		vi.useFakeTimers();
		try {
			const { result } = renderHook(() => useNotifications());
			await act(async () => { await Promise.resolve(); });
			expect(result.current.loading).toBe(true);
			expect(result.current.error).toBe(false);

			// First retry after 3000ms (still fails)
			failuresLeft = 1;
			const callsAfterFirst = apiFetch.mock.calls.length;
			await act(() => vi.advanceTimersByTimeAsync(2999));
			expect(apiFetch.mock.calls.length).toBe(callsAfterFirst);
			await act(() => vi.advanceTimersByTimeAsync(1));
			expect(apiFetch.mock.calls.length).toBeGreaterThan(callsAfterFirst);
			expect(result.current.loading).toBe(true);

			// Second retry after 6000ms (succeeds)
			failuresLeft = 0;
			const callsAfterSecond = apiFetch.mock.calls.length;
			await act(() => vi.advanceTimersByTimeAsync(5999));
			expect(apiFetch.mock.calls.length).toBe(callsAfterSecond);
			await act(() => vi.advanceTimersByTimeAsync(1));

			expect(result.current.loading).toBe(false);
			expect(result.current.error).toBe(false);
			expect(result.current.notifications).toHaveLength(3);
			expect(result.current.unreadMessages).toBe(3);
		} finally {
			vi.useRealTimers();
		}
	});

	it('stops after at most 5 retries on 503, marks error, and supports manual retry', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const online = apiFetch.getMockImplementation();
		apiFetch.mockRejectedValue(Object.assign(new Error('Service Unavailable'), { status: 503 }));

		vi.useFakeTimers();
		try {
			const { result } = renderHook(() => useNotifications());
			await act(async () => { await Promise.resolve(); });

			const notifCalls = () => apiFetch.mock.calls.filter(([url]) => url === '/api/forum/notifications/user_123').length;
			expect(notifCalls()).toBe(1);

			for (const [idx, wait] of [3000, 6000, 12000, 24000, 48000].entries()) {
				await act(() => vi.advanceTimersByTimeAsync(wait - 1));
				expect(notifCalls()).toBe(1 + idx);
				await act(() => vi.advanceTimersByTimeAsync(1));
				expect(notifCalls()).toBe(2 + idx);
			}

			// Exhausted after 5 retries (6 total attempts): no more automatic retries
			expect(result.current.loading).toBe(false);
			expect(result.current.error).toBe(true);
			await act(() => vi.advanceTimersByTimeAsync(120000));
			expect(notifCalls()).toBe(6);

			// Manual retry recovers
			apiFetch.mockImplementation(online);
			await act(async () => {
				result.current.retry();
				await Promise.resolve();
			});
			expect(result.current.loading).toBe(false);
			expect(result.current.error).toBe(false);
			expect(result.current.notifications).toHaveLength(3);
			expect(result.current.unreadMessages).toBe(3);
		} finally {
			vi.useRealTimers();
		}
	});

	it('keeps the answer of one startup request when the other fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const online = apiFetch.getMockImplementation();

		// 1) Notifications succeed while recent chats fail with 503
		let failChats = true;
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/messages/recent/user_123' && failChats) {
				throw Object.assign(new Error('Service Unavailable'), { status: 503 });
			}
			return online(url);
		});

		vi.useFakeTimers();
		try {
			const { result, unmount } = renderHook(() => useNotifications());
			await act(async () => { await Promise.resolve(); });

			expect(result.current.loading).toBe(false);
			expect(result.current.error).toBe(false);
			expect(result.current.notifications).toHaveLength(3);
			expect(result.current.unreadMessages).toBe(0);

			// Only chats are retried after 3000ms
			const notifCountBefore = apiFetch.mock.calls.filter(([u]) => u.includes('/notifications/')).length;
			failChats = false;
			await act(() => vi.advanceTimersByTimeAsync(3000));
			expect(result.current.unreadMessages).toBe(3);
			expect(apiFetch.mock.calls.filter(([u]) => u.includes('/notifications/')).length).toBe(notifCountBefore);
			unmount();

			// 2) Notifications fail with 404 while recent chats succeed
			apiFetch.mockClear();
			apiFetch.mockImplementation(async (url) => {
				if (url === '/api/forum/notifications/user_123') {
					return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
				}
				return online(url);
			});

			const second = renderHook(() => useNotifications());
			await act(async () => { await Promise.resolve(); });
			expect(second.result.current.loading).toBe(false);
			expect(second.result.current.error).toBe(true);
			expect(second.result.current.unreadMessages).toBe(3);
			expect(second.result.current.notifications).toHaveLength(0);
			second.unmount();
		} finally {
			vi.useRealTimers();
		}
	});

	it('stops scheduled first-load retries on unmount', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		apiFetch.mockRejectedValue(Object.assign(new Error('Bad Gateway'), { status: 502 }));

		vi.useFakeTimers();
		try {
			const { unmount } = renderHook(() => useNotifications());
			await act(async () => { await Promise.resolve(); });
			expect(vi.getTimerCount()).toBeGreaterThan(0);
			const callsBeforeUnmount = apiFetch.mock.calls.length;

			unmount();
			await act(() => vi.advanceTimersByTimeAsync(120000));
			expect(apiFetch.mock.calls.length).toBe(callsBeforeUnmount);
		} finally {
			vi.useRealTimers();
		}
	});

	it('handles incoming socket newNotification: prepends item, deduplicates by _id, increments unreadCount, and fires toast', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.notifications).toHaveLength(3);
		});

		// 1. Receive new unread notification
		act(() => {
			mockSocketListeners['newNotification']({
				_id: 'n4',
				targetUserId: 'user_123',
				message: 'New match challenge received',
				read: false,
			});
		});

		expect(result.current.notifications).toHaveLength(4);
		expect(result.current.notifications[0]._id).toBe('n4');
		expect(result.current.unreadCount).toBe(3);
		expect(toast).toHaveBeenCalledWith('New match challenge received', expect.objectContaining({ icon: '🔔' }));

		// 2. Receive duplicate notification with same _id (should update, not duplicate)
		act(() => {
			mockSocketListeners['newNotification']({
				_id: 'n4',
				targetUserId: 'user_123',
				message: 'New match challenge received (updated)',
				read: false,
			});
		});

		expect(result.current.notifications).toHaveLength(4);
		expect(result.current.notifications[0].message).toBe('New match challenge received (updated)');
		expect(result.current.unreadCount).toBe(3);

		// 3. Ignore notification for another user
		act(() => {
			mockSocketListeners['newNotification']({
				_id: 'n5',
				targetUserId: 'other_user_999',
				message: 'Not for this user',
				read: false,
			});
		});

		expect(result.current.notifications).toHaveLength(4);
	});

	it('handles multi-tab sync: socket notificationsMarkedRead sets unreadCount to 0 and all items to read', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.unreadCount).toBe(2);
		});

		act(() => {
			mockSocketListeners['notificationsMarkedRead']({
				userId: 'user_123',
				unreadCount: 0,
			});
		});

		expect(result.current.unreadCount).toBe(0);
		expect(result.current.notifications.every((n) => n.read === true)).toBe(true);

		// Does not affect current user if payload is for different userId
		act(() => {
			mockSocketListeners['notificationsMarkedRead']({
				userId: 'someone_else',
				unreadCount: 0,
			});
		});
		expect(result.current.notifications).toHaveLength(3);
	});

	it('handles multi-tab sync: socket notificationsCleared clears notifications array and unreadCount', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.notifications).toHaveLength(3);
		});

		act(() => {
			mockSocketListeners['notificationsCleared']({
				userId: 'user_123',
			});
		});

		expect(result.current.notifications).toHaveLength(0);
		expect(result.current.unreadCount).toBe(0);
	});

	it('handles multi-tab sync: socket notificationRead marks matching notification read and recomputes unreadCount', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.unreadCount).toBe(2);
		});

		act(() => {
			mockSocketListeners['notificationRead']({
				notifId: 'n1',
				read: true,
			});
		});

		const n1 = result.current.notifications.find((n) => n._id === 'n1');
		expect(n1.read).toBe(true);
		expect(result.current.unreadCount).toBe(1);
	});

	it('drops a notification the server took back (cancelled friend request) and recomputes unreadCount', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.unreadCount).toBe(2);
		});

		act(() => {
			mockSocketListeners['notificationRemoved']({ notifId: 'n1' });
		});

		expect(result.current.notifications.find((n) => n._id === 'n1')).toBeUndefined();
		expect(result.current.notifications).toHaveLength(2);
		expect(result.current.unreadCount).toBe(1);
	});

	it('closes the pop-up for a notification the server took back', async () => {
		renderHook(() => useNotifications());
		await waitFor(() => expect(mockSocketListeners['newNotification']).toBeDefined());

		act(() => {
			mockSocketListeners['newNotification']({ _id: 'n9', targetUserId: 'user_123', message: 'Alice sent you a friend request.', read: false });
		});
		expect(toast).toHaveBeenCalledWith('Alice sent you a friend request.', expect.objectContaining({ id: 'notif-n9' }));

		act(() => {
			mockSocketListeners['notificationRemoved']({ notifId: 'n9' });
		});
		expect(toast.dismiss).toHaveBeenCalledWith('notif-n9');
	});

	it('action markAsRead optimistically updates local notifications to read, zeroes unreadCount, and calls PUT endpoint', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.unreadCount).toBe(2);
		});

		await act(async () => {
			await result.current.markAsRead();
		});

		expect(result.current.unreadCount).toBe(0);
		expect(result.current.notifications.every((n) => n.read === true)).toBe(true);
		expect(apiFetch).toHaveBeenCalledWith('/api/forum/notifications/user_123/read', {
			method: 'PUT',
		});
	});

	it('action clearNotifications optimistically clears notifications, zeroes unreadCount, and calls DELETE endpoint', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.notifications).toHaveLength(3);
		});

		await act(async () => {
			await result.current.clearNotifications();
		});

		expect(result.current.notifications).toHaveLength(0);
		expect(result.current.unreadCount).toBe(0);
		expect(apiFetch).toHaveBeenCalledWith('/api/forum/notifications/user_123', {
			method: 'DELETE',
		});
	});

	it('action markSingleAsRead optimistically sets notification read: true and calls single read PUT endpoint', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.unreadCount).toBe(2);
		});

		await act(async () => {
			await result.current.markSingleAsRead('n3');
		});

		const n3 = result.current.notifications.find((n) => n._id === 'n3');
		expect(n3.read).toBe(true);
		expect(result.current.unreadCount).toBe(1);
		expect(apiFetch).toHaveBeenCalledWith('/api/forum/notifications/single/n3/read', {
			method: 'PUT',
		});
	});

	it('handles privateMessage socket event by incrementing unreadMessages and firing toast', async () => {
		const { result } = renderHook(() => useNotifications());

		await waitFor(() => {
			expect(result.current.unreadMessages).toBe(3);
		});

		act(() => {
			mockSocketListeners['privateMessage']({
				receiver: 'user_123',
				sender: { name: 'Alice' },
			});
		});

		expect(result.current.unreadMessages).toBe(4);
		expect(toast).toHaveBeenCalledWith('New message from Alice', { icon: '💬' });
	});

	it('formats incoming privateMessage toast previews without raw photo/link/attachment URLs', async () => {
		renderHook(() => useNotifications());

		await waitFor(() => expect(mockSocketListeners['privateMessage']).toBeDefined());

		act(() => {
			mockSocketListeners['privateMessage']({
				_id: 'pm-photo',
				receiver: 'user_123',
				sender: { _id: 'u9', name: 'Alice' },
				content: 'https://res.cloudinary.com/demo/image/upload/v1/court.jpg',
			});
		});
		expect(toast).toHaveBeenLastCalledWith('Alice sent a photo', { icon: '💬' });

		act(() => {
			mockSocketListeners['privateMessage']({
				_id: 'pm-link',
				receiver: 'user_123',
				sender: { _id: 'u9', name: 'Alice' },
				content: 'https://recreation.gmu.edu/facilities-hours/',
			});
		});
		expect(toast).toHaveBeenLastCalledWith('Alice sent a link', { icon: '💬' });

		act(() => {
			mockSocketListeners['privateMessage']({
				_id: 'pm-video',
				receiver: 'user_123',
				sender: { _id: 'u9', name: 'Alice' },
				content: 'https://res.cloudinary.com/demo/video/upload/v1/rally.mp4',
			});
		});
		expect(toast).toHaveBeenLastCalledWith('Alice sent an attachment', { icon: '💬' });

		act(() => {
			mockSocketListeners['privateMessage']({
				_id: 'pm-text-url',
				receiver: 'user_123',
				sender: { _id: 'u9', name: 'Alice' },
				content: 'See https://recreation.gmu.edu/facilities-hours/',
			});
		});
		expect(toast).toHaveBeenLastCalledWith('New message from Alice', { icon: '💬' });
	});

	it('cleans up all socket listeners and window event listeners on unmount', async () => {
		const { unmount } = renderHook(() => useNotifications());

		expect(mockSocketInstance.on).toHaveBeenCalledWith('newNotification', expect.any(Function));
		expect(mockSocketInstance.on).toHaveBeenCalledWith('notificationsMarkedRead', expect.any(Function));
		expect(mockSocketInstance.on).toHaveBeenCalledWith('notificationsCleared', expect.any(Function));
		expect(mockSocketInstance.on).toHaveBeenCalledWith('notificationRead', expect.any(Function));
		expect(mockSocketInstance.on).toHaveBeenCalledWith('privateMessage', expect.any(Function));

		unmount();

		expect(mockSocketInstance.off).toHaveBeenCalledWith('newNotification', expect.any(Function));
		expect(mockSocketInstance.off).toHaveBeenCalledWith('notificationsMarkedRead', expect.any(Function));
		expect(mockSocketInstance.off).toHaveBeenCalledWith('notificationsCleared', expect.any(Function));
		expect(mockSocketInstance.off).toHaveBeenCalledWith('notificationRead', expect.any(Function));
		expect(mockSocketInstance.off).toHaveBeenCalledWith('privateMessage', expect.any(Function));
	});

	it('does not join socket room or make API calls when unauthenticated (no token)', async () => {
		localStorage.clear();

		const { result } = renderHook(() => useNotifications());

		expect(mockSocketInstance.emit).not.toHaveBeenCalled();
		expect(apiFetch).not.toHaveBeenCalled();
		expect(result.current.notifications).toEqual([]);
		expect(result.current.unreadCount).toBe(0);
	});

	describe('unread messages badge clears when a conversation is read', () => {
		it('optimistic chatRead clears only that partner immediately without re-fetching', async () => {
			const { result } = renderHook(() => useNotifications());
			await waitFor(() => expect(result.current.unreadMessages).toBe(3));
			const recentCalls = () => apiFetch.mock.calls.filter(([url]) => url === '/api/messages/recent/user_123').length;
			const before = recentCalls();

			act(() => {
				window.dispatchEvent(new CustomEvent('chatRead', { detail: { partnerId: 'u2', optimistic: true } }));
			});

			expect(result.current.unreadMessages).toBe(1); // Dave's 1 remains
			expect(recentCalls()).toBe(before);
		});

		it('confirmed chatRead re-syncs the count from the server', async () => {
			const { result } = renderHook(() => useNotifications());
			await waitFor(() => expect(result.current.unreadMessages).toBe(3));

			apiFetch.mockImplementation(async (url) => {
				if (url === '/api/messages/recent/user_123') {
					return { ok: true, json: async () => [{ friend: { _id: 'u2' }, unreadCount: 0 }, { friend: { _id: 'u3' }, unreadCount: 0 }] };
				}
				return { ok: true, json: async () => ({}) };
			});
			act(() => {
				window.dispatchEvent(new CustomEvent('chatRead', { detail: { partnerId: 'u3' } }));
			});
			await waitFor(() => expect(result.current.unreadMessages).toBe(0));
		});

		it('does not count a message in the conversation currently on screen', async () => {
			const { result } = renderHook(() => useNotifications());
			await waitFor(() => expect(result.current.unreadMessages).toBe(3));

			const release = markChatVisible('u9');
			act(() => {
				mockSocketListeners['privateMessage']({
					_id: 'live-1', receiver: { _id: 'user_123' }, sender: { _id: 'u9', name: 'Bob' },
				});
			});
			release();

			expect(result.current.unreadMessages).toBe(3);
			expect(toast).not.toHaveBeenCalled();
		});

		it('counts the same message only once', async () => {
			const { result } = renderHook(() => useNotifications());
			await waitFor(() => expect(result.current.unreadMessages).toBe(3));
			const msg = { _id: 'live-2', receiver: { _id: 'user_123' }, sender: { _id: 'u9', name: 'Bob' } };
			act(() => { mockSocketListeners['privateMessage'](msg); });
			act(() => { mockSocketListeners['privateMessage'](msg); });
			expect(result.current.unreadMessages).toBe(4);
		});
	});
});

describe('ForumRedirect deep-link parameter and hash preservation', () => {
	const LocationDisplay = () => {
		const location = useLocation();
		return React.createElement(
			'div',
			null,
			React.createElement('span', { 'data-testid': 'pathname' }, location.pathname),
			React.createElement('span', { 'data-testid': 'search' }, location.search),
			React.createElement('span', { 'data-testid': 'hash' }, location.hash)
		);
	};

	it('preserves query parameters and hash fragments during /forum redirect to /community', () => {
		const { getByTestId } = render(
			React.createElement(
				MemoryRouter,
				{ initialEntries: ['/forum?postId=post_123&highlight=comm_456#comment-comm_456'] },
				React.createElement(
					Routes,
					null,
					React.createElement(Route, { path: '/forum', element: React.createElement(ForumRedirect) }),
					React.createElement(Route, { path: '/community', element: React.createElement(LocationDisplay) })
				)
			)
		);

		expect(getByTestId('pathname').textContent).toBe('/community');
		expect(getByTestId('search').textContent).toBe('?postId=post_123&highlight=comm_456');
		expect(getByTestId('hash').textContent).toBe('#comment-comm_456');
	});

	it('redirects cleanly when no query parameters or hash are present', () => {
		const { getByTestId } = render(
			React.createElement(
				MemoryRouter,
				{ initialEntries: ['/forum'] },
				React.createElement(
					Routes,
					null,
					React.createElement(Route, { path: '/forum', element: React.createElement(ForumRedirect) }),
					React.createElement(Route, { path: '/community', element: React.createElement(LocationDisplay) })
				)
			)
		);

		expect(getByTestId('pathname').textContent).toBe('/community');
		expect(getByTestId('search').textContent).toBe('');
		expect(getByTestId('hash').textContent).toBe('');
	});
});

