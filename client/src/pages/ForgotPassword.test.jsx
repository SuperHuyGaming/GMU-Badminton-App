import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ForgotPassword from './ForgotPassword';
import apiFetch from '../utils/api';

vi.mock('../utils/api', () => ({ default: vi.fn() }));

const renderForgot = () =>
	render(
		<MemoryRouter initialEntries={['/forgot-password']}>
			<ForgotPassword />
		</MemoryRouter>
	);

describe('ForgotPassword page', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('submits the email and always shows the server message on success', async () => {
		const serverMsg = 'If that email has an account, a reset link is on its way.';
		apiFetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ message: serverMsg }),
		});

		renderForgot();

		const emailInput = screen.getByLabelText(/Email Address/i);
		fireEvent.change(emailInput, { target: { value: 'player@gmu.edu' } });
		fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

		expect(await screen.findByText(serverMsg)).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledTimes(1);
		expect(apiFetch).toHaveBeenCalledWith(
			'/api/auth/forgot-password',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ email: 'player@gmu.edu' }),
			})
		);
	});

	it('handles 429 rate limit responses and announces the error in an alert', async () => {
		const rateLimitErr = new Error('Too many requests. Please wait a bit before trying again.');
		rateLimitErr.status = 429;
		apiFetch.mockRejectedValueOnce(rateLimitErr);

		renderForgot();

		fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'player@gmu.edu' } });
		fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent(/Too many requests|wait/i);
	});

	it('handles a 429 response object returned directly from apiFetch', async () => {
		apiFetch.mockResolvedValueOnce({
			ok: false,
			status: 429,
			json: async () => ({ message: 'Please wait before requesting another link.' }),
		});

		renderForgot();

		fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'player@gmu.edu' } });
		fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent(/Please wait before requesting another link/i);
	});

	it('provides a link back to sign in', async () => {
		renderForgot();
		await waitFor(() => {
			expect(screen.getByRole('link', { name: /Back to sign in/i })).toHaveAttribute('href', '/auth');
		});
	});
});
