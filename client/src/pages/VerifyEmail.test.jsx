import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import VerifyEmail from './VerifyEmail';
import { AuthContext } from '../context/AuthContext';
import { ServerStatusContext } from '../context/ServerStatusContext';
import apiFetch from '../utils/api';

vi.mock('../utils/api', () => ({ default: vi.fn() }));

const renderVerify = (url, authValue = { user: null }) =>
	render(
		<AuthContext.Provider value={authValue}>
			<MemoryRouter initialEntries={[url]}>
				<VerifyEmail />
			</MemoryRouter>
		</AuthContext.Provider>
	);

describe('VerifyEmail page', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('POSTs the token once on load and shows "Email confirmed" on success', async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ message: 'Email confirmed.', emailVerified: true }),
		});

		renderVerify('/verify-email?token=verify-tok-1');

		expect(await screen.findByText(/Email confirmed/i)).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledTimes(1);
		expect(apiFetch).toHaveBeenCalledWith(
			'/api/auth/verify-email',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ token: 'verify-tok-1' }),
			})
		);
	});

	it('refreshes verification state when signed in and confirmation succeeds', async () => {
		const refreshAccount = vi.fn().mockResolvedValue({ emailVerified: true });
		const updateUser = vi.fn();
		const user = { id: 'u1', name: 'Alice', emailVerified: false };

		apiFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ message: 'Email confirmed.', emailVerified: true }),
		});

		renderVerify('/verify-email?token=verify-tok-2', { user, refreshAccount, updateUser });

		expect(await screen.findByText(/Email confirmed/i)).toBeInTheDocument();
		await waitFor(() => {
			expect(refreshAccount).toHaveBeenCalledTimes(1);
		});
		expect(updateUser).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1', emailVerified: true }));
	});

	it('waits for a sleeping server, and can be tried again without the link', async () => {
		const page = (ready) => (
			<AuthContext.Provider value={{ user: null }}>
				<ServerStatusContext.Provider value={{ ready }}>
					<MemoryRouter initialEntries={['/verify-email?token=tok']}>
						<VerifyEmail />
					</MemoryRouter>
				</ServerStatusContext.Provider>
			</AuthContext.Provider>
		);
		const { rerender } = render(page(false));
		expect(screen.getByText(/Confirming your email/i)).toBeInTheDocument();
		expect(apiFetch).not.toHaveBeenCalled();

		apiFetch.mockResolvedValueOnce({ ok: false, status: 0, json: async () => ({ message: 'Network offline' }) });
		rerender(page(true));
		const again = await screen.findByRole('button', { name: 'Try again' });

		apiFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ message: 'Email confirmed.' }) });
		fireEvent.click(again);
		expect(await screen.findByText('Email confirmed.')).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledTimes(2);
	});

	it('shows the invalid/expired message when the server returns 400', async () => {
		const err = new Error('This link is invalid or has expired.');
		err.status = 400;
		apiFetch.mockRejectedValueOnce(err);

		renderVerify('/verify-email?token=bad-tok');

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('This link is invalid or has expired.');
	});

	it('shows the invalid/expired message without calling the server when token is missing', async () => {
		renderVerify('/verify-email');

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('This link is invalid or has expired.');
		expect(apiFetch).not.toHaveBeenCalled();
	});
});
