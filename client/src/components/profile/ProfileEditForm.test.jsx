import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ProfileEditForm from './ProfileEditForm';
import { AuthContext } from '../../context/AuthContext';
import apiFetch from '../../utils/api';

vi.mock('../../utils/api', () => ({ default: vi.fn() }));

const defaultFormData = {
	firstName: 'Maya',
	lastName: 'Chen',
	bio: 'Doubles player',
	skillLevel: 'C Level',
	preferredPlay: 'Doubles',
	racket: 'Yonex Astrox',
	homeUniversity: 'George Mason University',
};

const renderSettings = (authValue = { user: { id: 'u1', name: 'Maya Chen' } }) =>
	render(
		<AuthContext.Provider value={authValue}>
			<ProfileEditForm
				formData={defaultFormData}
				handleChange={vi.fn()}
				handleSubmit={vi.fn((e) => e.preventDefault())}
				isSaving={false}
				error={null}
			/>
		</AuthContext.Provider>
	);

describe('Settings - Password section in ProfileEditForm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('shows "Set a password" when GET /api/auth/account returns hasPassword: false and posts to /api/auth/set-password', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/auth/account') {
				return {
					ok: true,
					status: 200,
					json: async () => ({
						email: 'maya@gmu.edu',
						hasPassword: false,
						emailVerified: true,
						googleLinked: true,
					}),
				};
			}
			if (url === '/api/auth/set-password') {
				return {
					ok: true,
					status: 200,
					json: async () => ({ message: 'Password set.', hasPassword: true }),
				};
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		renderSettings();

		fireEvent.click(screen.getByRole('button', { name: /Password/i }));

		expect(await screen.findByRole('heading', { name: /Set a password/i })).toBeInTheDocument();
		expect(screen.queryByLabelText(/Current password/i)).not.toBeInTheDocument();

		// Validation: short password
		fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: '123' } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: '123' } });
		fireEvent.click(screen.getByRole('button', { name: /Set password/i }));
		expect(await screen.findByRole('alert')).toHaveTextContent(/at least 6 characters/i);

		// Valid submission
		fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'newsecret1' } });
		fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'newsecret1' } });
		fireEvent.click(screen.getByRole('button', { name: /Set password/i }));

		expect(await screen.findByText('Password set.')).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith(
			'/api/auth/set-password',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ password: 'newsecret1', pushEndpoint: '' }),
			})
		);
		// Transitions to Change password form after setting password
		await waitFor(() => {
			expect(screen.getByRole('heading', { name: /Change password/i })).toBeInTheDocument();
		});
	});

	it('shows "Change password" when hasPassword: true, posts to /api/auth/change-password, and displays server success/error messages', async () => {
		let attempt = 0;
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/auth/account') {
				return {
					ok: true,
					status: 200,
					json: async () => ({
						email: 'maya@gmu.edu',
						hasPassword: true,
						emailVerified: true,
						googleLinked: false,
					}),
				};
			}
			if (url === '/api/auth/change-password') {
				attempt += 1;
				if (attempt === 1) {
					const err = new Error('Current password is incorrect.');
					err.status = 400;
					throw err;
				}
				return {
					ok: true,
					status: 200,
					json: async () => ({ message: 'Password changed.' }),
				};
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		// Which browser this is, so its notifications stay on.
		localStorage.setItem('pushOwner', JSON.stringify({ userId: 'u1', endpoint: 'https://push/here', saved: true }));
		renderSettings();

		fireEvent.click(screen.getByRole('button', { name: /Password/i }));

		expect(await screen.findByRole('heading', { name: /Change password/i })).toBeInTheDocument();

		// First attempt fails with server error
		fireEvent.change(screen.getByLabelText(/Current password/i), { target: { value: 'wrongpass' } });
		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'updated123' } });
		fireEvent.change(screen.getByLabelText(/Confirm new password/i), { target: { value: 'updated123' } });
		fireEvent.click(screen.getByRole('button', { name: /Change password/i }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect.');

		// Second attempt succeeds
		fireEvent.change(screen.getByLabelText(/Current password/i), { target: { value: 'oldpass123' } });
		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'updated123' } });
		fireEvent.change(screen.getByLabelText(/Confirm new password/i), { target: { value: 'updated123' } });
		fireEvent.click(screen.getByRole('button', { name: /Change password/i }));

		expect(await screen.findByText('Password changed.')).toBeInTheDocument();
		expect(apiFetch).toHaveBeenCalledWith(
			'/api/auth/change-password',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ currentPassword: 'oldpass123', newPassword: 'updated123', pushEndpoint: 'https://push/here' }),
			})
		);
	});

	it('stores the fresh session the server returns (other devices were signed out) and refuses passwords over 72 characters', async () => {
		localStorage.setItem('accessToken', 'old-access');
		localStorage.setItem('refreshToken', 'old-refresh');
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/auth/account') {
				return { ok: true, status: 200, json: async () => ({ email: 'maya@gmu.edu', hasPassword: true, emailVerified: true, googleLinked: false }) };
			}
			if (url === '/api/auth/change-password') {
				return { ok: true, status: 200, json: async () => ({ message: 'Password changed.', accessToken: 'new-access', refreshToken: 'new-refresh' }) };
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		renderSettings();
		fireEvent.click(screen.getByRole('button', { name: /Password/i }));
		expect(await screen.findByRole('heading', { name: /Change password/i })).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText(/Current password/i), { target: { value: 'oldsecret1' } });
		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'x'.repeat(73) } });
		fireEvent.change(screen.getByLabelText(/Confirm/i), { target: { value: 'x'.repeat(73) } });
		fireEvent.click(screen.getByRole('button', { name: /Change password/i }));
		expect(await screen.findByRole('alert')).toHaveTextContent(/at most 72 characters/i);
		expect(apiFetch).not.toHaveBeenCalledWith('/api/auth/change-password', expect.anything());

		fireEvent.change(screen.getByLabelText(/^New password/i), { target: { value: 'newsecret1' } });
		fireEvent.change(screen.getByLabelText(/Confirm/i), { target: { value: 'newsecret1' } });
		fireEvent.click(screen.getByRole('button', { name: /Change password/i }));

		expect(await screen.findByText('Password changed.')).toBeInTheDocument();
		expect(localStorage.getItem('accessToken')).toBe('new-access');
		expect(localStorage.getItem('refreshToken')).toBe('new-refresh');
	});

	it('renders Home University without Search Radius in Preferences', () => {
		renderSettings();
		fireEvent.click(screen.getByRole('button', { name: /Preferences/i }));
		expect(screen.getByLabelText(/Home University/i)).toBeInTheDocument();
		expect(screen.queryByLabelText(/Search Radius/i)).not.toBeInTheDocument();
	});

	it('requests data export through apiFetch and announces failures in an alert', async () => {
		const origCreateObjectURL = window.URL.createObjectURL;
		const origRevokeObjectURL = window.URL.revokeObjectURL;
		window.URL.createObjectURL = vi.fn(() => 'blob:export-zip');
		window.URL.revokeObjectURL = vi.fn();
		const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

		let exportCalls = 0;
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/auth/account') {
				return { ok: true, status: 200, json: async () => ({ email: 'maya@gmu.edu', hasPassword: true }) };
			}
			if (url === '/api/profile/export') {
				exportCalls += 1;
				if (exportCalls === 1) {
					const err = new Error('Export service unavailable');
					err.status = 503;
					throw err;
				}
				return { ok: true, status: 200, blob: async () => new Blob(['zip-data']) };
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		try {
			renderSettings();
			fireEvent.click(screen.getByRole('button', { name: /Data & Privacy/i }));

			const exportBtn = await screen.findByRole('button', { name: /Request Data Export/i });
			fireEvent.click(exportBtn);

			expect(await screen.findByRole('alert')).toHaveTextContent('Export service unavailable');
			expect(apiFetch).toHaveBeenCalledWith('/api/profile/export');

			fireEvent.click(exportBtn);
			await waitFor(() => {
				expect(anchorClick).toHaveBeenCalledTimes(1);
				expect(screen.queryByRole('alert')).not.toBeInTheDocument();
			});
			expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:export-zip');
		} finally {
			anchorClick.mockRestore();
			window.URL.createObjectURL = origCreateObjectURL;
			window.URL.revokeObjectURL = origRevokeObjectURL;
		}
	});
});
