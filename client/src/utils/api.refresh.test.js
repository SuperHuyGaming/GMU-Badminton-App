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

		describe('and someone else signed in in another tab meanwhile', () => {
			const benSignsIn = () => {
				localStorage.setItem('user', JSON.stringify({ id: 'ben' }));
				localStorage.setItem('accessToken', 'ben-access');
				localStorage.setItem('refreshToken', 'ben-refresh');
			};
			const benIsUntouched = () => {
				expect(localStorage.getItem('user')).toBe(JSON.stringify({ id: 'ben' }));
				expect(localStorage.getItem('accessToken')).toBe('ben-access');
				expect(localStorage.getItem('refreshToken')).toBe('ben-refresh');
				expect(subscription.unsubscribe).not.toHaveBeenCalled();
			};

			it.each([
				['is refused', () => res(403)],
				['works', () => res(200, { accessToken: 'anna-new', refreshToken: 'r1' })],
			])('leaves them alone when renewing the old session %s', async (_name, answer) => {
				globalThis.fetch = vi.fn()
					.mockResolvedValueOnce(res(401))
					.mockImplementationOnce(async () => { benSignsIn(); return answer(); });
				expect((await apiFetch('/api/x')).status).toBe(401);
				benIsUntouched();
				expect(globalThis.fetch).toHaveBeenCalledTimes(2); // not sent again as the wrong person
			});

			it('does not repeat a request from the old session as the new person', async () => {
				globalThis.fetch = vi.fn().mockImplementationOnce(async () => { benSignsIn(); return res(401); });
				expect((await apiFetch('/api/x', { method: 'POST' })).status).toBe(401);
				benIsUntouched();
				expect(globalThis.fetch).toHaveBeenCalledTimes(1);
			});

			it('leaves them alone when the old session had nothing to renew it with', async () => {
				localStorage.removeItem('refreshToken');
				globalThis.fetch = vi.fn().mockImplementationOnce(async () => { benSignsIn(); return res(401); });
				expect((await apiFetch('/api/x')).status).toBe(401);
				benIsUntouched();
			});
		});

		it('does not bring a session back when renewing it finishes after sign-out', async () => {
			globalThis.fetch = vi.fn()
				.mockResolvedValueOnce(res(401))
				.mockImplementationOnce(async () => { localStorage.clear(); return res(200, { accessToken: 'new', refreshToken: 'r1' }); });
			expect((await apiFetch('/api/x')).status).toBe(401);
			expect(localStorage.length).toBe(0);
		});

		it('keeps notifications when the server is only having trouble', async () => {
			globalThis.fetch = vi.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(503));
			await expect(apiFetch('/api/x')).rejects.toThrow();
			expect(subscription.unsubscribe).not.toHaveBeenCalled();
		});
	});
});
