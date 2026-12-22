import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import apiFetch from './api';

const res = (status, body = {}) => ({ ok: status < 400, status, json: async () => body });

describe('apiFetch token refresh', () => {
	const realFetch = globalThis.fetch;
	beforeEach(() => {
		localStorage.setItem('accessToken', 'old');
		localStorage.setItem('refreshToken', 'r1');
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});
	afterEach(() => {
		globalThis.fetch = realFetch;
		localStorage.clear();
		vi.restoreAllMocks();
	});

	it('recovers after the connection drops during a refresh', async () => {
		globalThis.fetch = vi.fn()
			.mockResolvedValueOnce(res(401))
			.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		expect(await apiFetch('/api/x')).toMatchObject({ ok: false, status: 0 });
		expect(localStorage.getItem('refreshToken')).toBe('r1');

		globalThis.fetch = vi.fn()
			.mockResolvedValueOnce(res(401))
			.mockResolvedValueOnce(res(200, { accessToken: 'new', refreshToken: 'r1' }))
			.mockResolvedValueOnce(res(200));
		expect((await apiFetch('/api/x')).status).toBe(200);
		expect(localStorage.getItem('accessToken')).toBe('new');
	});

	describe('when the session is over', () => {
		let subscription;
		beforeEach(() => {
			vi.spyOn(console, 'error').mockImplementation(() => {}); // jsdom can't open another page
			localStorage.setItem('user', JSON.stringify({ id: 'anna' }));
			subscription = { endpoint: 'https://push.example/1', unsubscribe: vi.fn(async () => true) };
			const registration = { pushManager: { getSubscription: async () => subscription } };
			Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
			window.PushManager = class {};
			window.Notification = { permission: 'granted' };
		});
		afterEach(() => {
			delete navigator.serviceWorker;
			delete window.PushManager;
			delete window.Notification;
		});

		it.each([
			['the server rejects it', 'r1'],
			['there is nothing to renew it with', null],
		])('stops this browser getting the account\'s notifications (%s)', async (_name, refreshToken) => {
			if (!refreshToken) localStorage.removeItem('refreshToken');
			globalThis.fetch = vi.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(403));
			await expect(apiFetch('/api/x')).rejects.toThrow('Session expired');
			expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
			expect(localStorage.getItem('user')).toBeNull();
		});

		it('leaves the notifications of someone who just signed in in another tab', async () => {
			const registration = await navigator.serviceWorker.getRegistration();
			registration.pushManager.getSubscription = async () => {
				localStorage.setItem('user', JSON.stringify({ id: 'ben' }));
				return subscription;
			};
			globalThis.fetch = vi.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(403));
			await expect(apiFetch('/api/x')).rejects.toThrow('Session expired');
			expect(subscription.unsubscribe).not.toHaveBeenCalled();
		});

		it('keeps notifications when the server is only having trouble', async () => {
			globalThis.fetch = vi.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(503));
			await expect(apiFetch('/api/x')).rejects.toThrow();
			expect(subscription.unsubscribe).not.toHaveBeenCalled();
		});
	});
});
