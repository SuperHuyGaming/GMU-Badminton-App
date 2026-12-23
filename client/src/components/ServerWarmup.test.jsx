// Everyone goes straight into the app while the free API wakes in the background.
// Signed-in members see a slim non-blocking "Connecting..." bar until /api/status answers,
// and failed requests during wake-up must never sign them out.
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ServerWarmup from './ServerWarmup';
import { useServerStatus } from '../context/ServerStatusContext';
import { AuthContext } from '../context/AuthContext';
import apiFetch from '../utils/api';
import { setInbox, getInbox, clear as clearChatCache } from '../utils/chatCache';

const CONNECTING = 'Connecting...';
const OLD_BLOCKER = 'Waking up the server, this can take up to a minute';

const renderAs = (user, children = <div data-testid="app-content">Ready</div>) =>
	render(
		<AuthContext.Provider value={{ user }}>
			<ServerWarmup>{children}</ServerWarmup>
		</AuthContext.Provider>
	);

function StatusProbe() {
	const { ready } = useServerStatus();
	return <span data-testid="server-status">{ready ? 'ready' : 'waking'}</span>;
}

describe('ServerWarmup', () => {
	const originalFetch = globalThis.fetch;

	afterEach(() => {
		globalThis.fetch = originalFetch;
		clearChatCache();
		localStorage.clear();
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	});

	it('shows public pages to a signed-out visitor at once without a connecting bar', () => {
		globalThis.fetch = vi.fn(() => new Promise(() => {}));

		renderAs(null);

		expect(screen.getByTestId('app-content')).toBeInTheDocument();
		expect(screen.queryByText(CONNECTING)).not.toBeInTheDocument();
		expect(screen.queryByText(OLD_BLOCKER)).not.toBeInTheDocument();
		expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/status'), expect.anything());
	});

	it('lets a signed-in member straight into the app with a slim non-blocking Connecting bar', () => {
		globalThis.fetch = vi.fn(() => new Promise(() => {}));

		renderAs({ id: 'u1', name: 'Pat' });

		expect(screen.getByTestId('app-content')).toBeInTheDocument();
		expect(screen.getByRole('status')).toHaveTextContent(CONNECTING);
		expect(screen.queryByText(OLD_BLOCKER)).not.toBeInTheDocument();
	});

	it('hides the Connecting bar and marks server ready once /api/status responds ok', async () => {
		let answer;
		globalThis.fetch = vi.fn(() => new Promise((resolve) => { answer = resolve; }));

		renderAs(
			{ id: 'u1', name: 'Pat' },
			<>
				<div data-testid="app-content">App</div>
				<StatusProbe />
			</>
		);

		expect(screen.getByTestId('app-content')).toBeInTheDocument();
		expect(screen.getByRole('status')).toHaveTextContent(CONNECTING);
		expect(screen.getByTestId('server-status')).toHaveTextContent('waking');

		answer({ ok: true });

		await waitFor(() => {
			expect(screen.queryByText(CONNECTING)).not.toBeInTheDocument();
			expect(screen.getByTestId('server-status')).toHaveTextContent('ready');
		});
		expect(screen.getByTestId('app-content')).toBeInTheDocument();
	});

	it('tells the page when the server is ready for signed-out visitors too', async () => {
		let answer;
		globalThis.fetch = vi.fn(() => new Promise((resolve) => { answer = resolve; }));

		renderAs(null, <StatusProbe />);
		expect(screen.getByTestId('server-status')).toHaveTextContent('waking');

		answer({ ok: true });
		await waitFor(() => expect(screen.getByTestId('server-status')).toHaveTextContent('ready'));
	});

	it('does not sign a member out when requests fail with 502/503 or network error while waking', async () => {
		localStorage.setItem('accessToken', 'expired-tok');
		localStorage.setItem('refreshToken', 'valid-refresh');
		localStorage.setItem('user', JSON.stringify({ id: 'u1', name: 'Pat' }));

		// 1) Direct 503 while waking
		globalThis.fetch = vi.fn().mockResolvedValueOnce({
			ok: false,
			status: 503,
			json: async () => ({ message: 'Service Unavailable' }),
		});
		await expect(apiFetch('/api/messages/recent/u1')).rejects.toThrow();
		expect(localStorage.getItem('accessToken')).toBe('expired-tok');
		expect(localStorage.getItem('user')).toBeTruthy();

		// 2) 401 followed by 502 on /api/auth/refreshtoken while waking
		globalThis.fetch = vi.fn()
			.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: 'Token expired' }) })
			.mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ message: 'Bad Gateway' }) });
		await expect(apiFetch('/api/messages/recent/u1')).rejects.toThrow();
		expect(localStorage.getItem('accessToken')).toBe('expired-tok');
		expect(localStorage.getItem('refreshToken')).toBe('valid-refresh');
		expect(localStorage.getItem('user')).toBeTruthy();

		// 3) 401 followed by network error on /api/auth/refreshtoken while waking
		globalThis.fetch = vi.fn()
			.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: 'Token expired' }) })
			.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		const res = await apiFetch('/api/messages/recent/u1');
		expect(res.ok).toBe(false);
		expect(res.status).toBe(0);
		expect(localStorage.getItem('accessToken')).toBe('expired-tok');
		expect(localStorage.getItem('refreshToken')).toBe('valid-refresh');
		expect(localStorage.getItem('user')).toBeTruthy();
	});

	it('clears the chat cache when session refresh fails with 403', async () => {
		localStorage.setItem('accessToken', 'expired-tok');
		localStorage.setItem('refreshToken', 'revoked-refresh');
		localStorage.setItem('user', JSON.stringify({ id: 'u1', name: 'Pat' }));
		setInbox('u1', [
			{
				friend: { _id: 'p1', name: 'Alice' },
				lastMessage: { _id: 'm1', sender: 'p1', receiver: 'u1', content: 'Hi', timestamp: '2026-12-07T10:00:00Z', read: false },
				unreadCount: 1,
			},
		]);
		expect(getInbox('u1')).toHaveLength(1);

		globalThis.fetch = vi.fn()
			.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: 'Token expired' }) })
			.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ message: 'Refresh token expired' }) });

		await expect(apiFetch('/api/messages/recent/u1')).rejects.toThrow('Session expired');
		expect(getInbox('u1')).toBeNull();
		expect(localStorage.getItem('accessToken')).toBeNull();
	});

	it('prepends https:// when VITE_API_URL is a bare host without a scheme', () => {
		vi.stubEnv('VITE_API_URL', 'gmu-badminton-api.onrender.com');
		globalThis.fetch = vi.fn(() => new Promise(() => {}));

		renderAs(null);

		expect(globalThis.fetch).toHaveBeenCalledWith(
			'https://gmu-badminton-api.onrender.com/api/status',
			expect.anything()
		);
	});
});
