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
});
