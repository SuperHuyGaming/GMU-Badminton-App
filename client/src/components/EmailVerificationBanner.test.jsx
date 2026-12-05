import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EmailVerificationBanner from './EmailVerificationBanner';
import { AuthContext, AuthProvider } from '../context/AuthContext';
import apiFetch from '../utils/api';

vi.mock('../utils/api', () => ({ default: vi.fn() }));

describe('EmailVerificationBanner', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
		sessionStorage.clear();
	});

	it('is never shown and does not call /api/auth/account when signed out', async () => {
		render(
			<AuthContext.Provider value={{ user: null }}>
				<EmailVerificationBanner />
			</AuthContext.Provider>
		);

		await new Promise((r) => setTimeout(r, 30));
		expect(screen.queryByText(/Confirm your email to secure your account/i)).not.toBeInTheDocument();
		expect(apiFetch).not.toHaveBeenCalled();
	});

	it('is hidden when GET /api/auth/account returns emailVerified: true', async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ email: 'a@gmu.edu', hasPassword: true, emailVerified: true, googleLinked: false }),
		});

		render(
			<AuthContext.Provider value={{ user: { id: 'u1', name: 'Alice' } }}>
				<EmailVerificationBanner />
			</AuthContext.Provider>
		);

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith('/api/auth/account');
		});
		expect(screen.queryByText(/Confirm your email to secure your account/i)).not.toBeInTheDocument();
	});

	it('shows the banner when emailVerified: false and resends confirmation link via POST /api/auth/verify-email/send', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/auth/account') {
				return {
					ok: true,
					status: 200,
					json: async () => ({ email: 'a@gmu.edu', hasPassword: true, emailVerified: false, googleLinked: false }),
				};
			}
			if (url === '/api/auth/verify-email/send') {
				return {
					ok: true,
					status: 200,
					json: async () => ({ message: 'Confirmation email sent.' }),
				};
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		render(
			<AuthContext.Provider value={{ user: { id: 'u1', name: 'Alice' } }}>
				<EmailVerificationBanner />
			</AuthContext.Provider>
		);

		expect(await screen.findByText(/Confirm your email to secure your account/i)).toBeInTheDocument();

		fireEvent.click(screen.getByRole('button', { name: /Resend link/i }));

		expect(await screen.findByText('Confirmation email sent.')).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith(
			'/api/auth/verify-email/send',
			expect.objectContaining({ method: 'POST', body: JSON.stringify({}) })
		);
	});

	it('handles 429 rate limit on resend and announces it via role="alert"', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/auth/account') {
				return {
					ok: true,
					status: 200,
					json: async () => ({ email: 'a@gmu.edu', hasPassword: true, emailVerified: false, googleLinked: false }),
				};
			}
			if (url === '/api/auth/verify-email/send') {
				const err = new Error('Please wait before asking for another link.');
				err.status = 429;
				throw err;
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		render(
			<AuthContext.Provider value={{ user: { id: 'u1', name: 'Alice' } }}>
				<EmailVerificationBanner />
			</AuthContext.Provider>
		);

		expect(await screen.findByText(/Confirm your email to secure your account/i)).toBeInTheDocument();
		fireEvent.click(screen.getByRole('button', { name: /Resend link/i }));

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('Please wait before asking for another link.');
	});

	it('can be dismissed for the session and stays hidden on re-mount', async () => {
		apiFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({ email: 'a@gmu.edu', hasPassword: true, emailVerified: false, googleLinked: false }),
		});

		const { unmount } = render(
			<AuthContext.Provider value={{ user: { id: 'u1', name: 'Alice' } }}>
				<EmailVerificationBanner />
			</AuthContext.Provider>
		);

		expect(await screen.findByText(/Confirm your email to secure your account/i)).toBeInTheDocument();
		fireEvent.click(screen.getByRole('button', { name: /Dismiss/i }));

		await waitFor(() => {
			expect(screen.queryByText(/Confirm your email to secure your account/i)).not.toBeInTheDocument();
		});

		unmount();

		render(
			<AuthContext.Provider value={{ user: { id: 'u1', name: 'Alice' } }}>
				<EmailVerificationBanner />
			</AuthContext.Provider>
		);

		await new Promise((r) => setTimeout(r, 30));
		expect(screen.queryByText(/Confirm your email to secure your account/i)).not.toBeInTheDocument();
	});

	it('loads GET /api/auth/account only once per session inside AuthProvider', async () => {
		localStorage.setItem('user', JSON.stringify({ id: 'u-session', name: 'Session Player' }));
		apiFetch.mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({ email: 's@gmu.edu', hasPassword: true, emailVerified: false, googleLinked: false }),
		});

		const { rerender } = render(
			<AuthProvider>
				<EmailVerificationBanner />
			</AuthProvider>
		);

		expect(await screen.findByText(/Confirm your email to secure your account/i)).toBeInTheDocument();

		rerender(
			<AuthProvider>
				<EmailVerificationBanner />
			</AuthProvider>
		);

		await new Promise((r) => setTimeout(r, 30));
		const accountCalls = apiFetch.mock.calls.filter(([url]) => url === '/api/auth/account');
		expect(accountCalls).toHaveLength(1);
	});
});
