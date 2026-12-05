import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ResetPassword from './ResetPassword';
import apiFetch from '../utils/api';

vi.mock('../utils/api', () => ({ default: vi.fn() }));

const renderReset = (url = '/reset-password?token=valid-tok') =>
	render(
		<MemoryRouter initialEntries={[url]}>
			<ResetPassword />
		</MemoryRouter>
	);

describe('ResetPassword page', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('shows the invalid/expired message and a link to request a new one when the token is missing', async () => {
		renderReset('/reset-password');

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('This link is invalid or has expired.');
		const requestNewLink = screen.getByRole('link', { name: /Request a new/i });
		expect(requestNewLink).toHaveAttribute('href', '/forgot-password');
		expect(screen.queryByLabelText(/^New password/i)).not.toBeInTheDocument();
		expect(apiFetch).not.toHaveBeenCalled();
	});

	it('validates minimum password length (6) and matching confirmation before submitting', async () => {
		renderReset('/reset-password?token=tok123');

		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: '12345' } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: '12345' } });
		fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

		expect(await screen.findByRole('alert')).toHaveTextContent(/at least 6 characters/i);
		expect(apiFetch).not.toHaveBeenCalled();

		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'secret123' } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'different123' } });
		fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

		expect(await screen.findByRole('alert')).toHaveTextContent(/do not match/i);
		expect(apiFetch).not.toHaveBeenCalled();
	});

	it('submits token and new password, then shows the server message and a Sign in button on success', async () => {
		apiFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ message: 'Password updated. Please sign in.' }),
		});

		renderReset('/reset-password?token=tok-ok');

		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'newpass123' } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'newpass123' } });
		fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

		expect(await screen.findByText('Password updated. Please sign in.')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /^Sign in$/i })).toHaveAttribute('href', '/auth');
		expect(apiFetch).toHaveBeenCalledWith(
			'/api/auth/reset-password',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ token: 'tok-ok', password: 'newpass123' }),
			})
		);
	});

	it('shows "This link is invalid or has expired." and a link to request a new one on 400 error', async () => {
		const badTokenErr = new Error('This link is invalid or has expired.');
		badTokenErr.status = 400;
		apiFetch.mockRejectedValueOnce(badTokenErr);

		renderReset('/reset-password?token=expired-tok');

		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'newpass123' } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'newpass123' } });
		fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('This link is invalid or has expired.');
		expect(screen.getByRole('link', { name: /Request a new/i })).toHaveAttribute('href', '/forgot-password');
	});

	it('keeps the form and shows the reason when the server refuses the password (the link was not used up)', async () => {
		const tooLong = new Error('Password must be at most 72 characters.');
		tooLong.status = 400;
		apiFetch.mockRejectedValueOnce(tooLong);

		renderReset('/reset-password?token=tok-ok');
		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'newpass123' } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'newpass123' } });
		fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Password must be at most 72 characters.');
		expect(screen.getByLabelText(/^New password/i)).toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /Request a new/i })).not.toBeInTheDocument();
	});

	it('refuses passwords over 72 characters before sending', async () => {
		renderReset('/reset-password?token=tok-ok');
		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'x'.repeat(73) } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'x'.repeat(73) } });
		fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
		expect(await screen.findByRole('alert')).toHaveTextContent(/at most 72 characters/i);
		expect(apiFetch).not.toHaveBeenCalled();
	});
});
