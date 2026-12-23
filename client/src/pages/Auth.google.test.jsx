import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import Auth from './Auth';
import { AuthContext } from '../context/AuthContext';
import { ServerStatusContext } from '../context/ServerStatusContext';
import { createAppTheme } from '../theme';
import apiFetch from '../utils/api';
import loadGoogleIdentity from '../utils/loadGoogleIdentity';

vi.mock('../utils/api', () => ({
	default: vi.fn(),
}));

vi.mock('../utils/loadGoogleIdentity', () => ({
	default: vi.fn(),
}));

const okJson = (data) =>
	Promise.resolve({
		ok: true,
		status: 200,
		json: () => Promise.resolve(data),
	});

const apiError = (status, message) => {
	const err = new Error(message);
	err.status = status;
	err.data = { message };
	return Promise.reject(err);
};

function renderAuth({
	initialEntries = ['/auth'],
	login = vi.fn(),
	serverReady = true,
	mode = 'light',
} = {}) {
	const theme = createAppTheme(mode);
	const result = render(
		<ThemeProvider theme={theme}>
			<AuthContext.Provider value={{ user: null, login }}>
				<ServerStatusContext.Provider value={{ ready: serverReady }}>
					<MemoryRouter initialEntries={initialEntries}>
						<Routes>
							<Route path="/auth" element={<Auth />} />
							<Route path="/" element={<div data-testid="home-route">Home</div>} />
							<Route path="/community" element={<div data-testid="community-route">Community</div>} />
						</Routes>
					</MemoryRouter>
				</ServerStatusContext.Provider>
			</AuthContext.Provider>
		</ThemeProvider>
	);
	return { ...result, login };
}

describe('Auth Google sign-in and staging test sign-in', () => {
	let mockInitialize;
	let mockRenderButton;

	beforeEach(() => {
		vi.clearAllMocks();
		mockInitialize = vi.fn();
		mockRenderButton = vi.fn();
		window.google = {
			accounts: {
				id: {
					initialize: mockInitialize,
					renderButton: mockRenderButton,
				},
			},
		};
		loadGoogleIdentity.mockResolvedValue(window.google.accounts.id);
	});

	afterEach(() => {
		delete window.google;
	});

	it('renders no Google button or test panel when /api/auth/config says both are disabled', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: false, googleClientId: null, testLoginEnabled: false });
			}
			return okJson({});
		});

		renderAuth();

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith('/api/auth/config');
		});

		expect(screen.queryByTestId('google-signin-button')).not.toBeInTheDocument();
		expect(screen.queryByText(/^or$/i)).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /Test sign-in \(staging only\)/i })).not.toBeInTheDocument();
		expect(loadGoogleIdentity).not.toHaveBeenCalled();
	});

	it('hides Google button and test panel quietly when /api/auth/config fails', async () => {
		apiFetch.mockRejectedValueOnce(new Error('Network offline'));

		renderAuth();

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith('/api/auth/config');
		});

		expect(screen.queryByTestId('google-signin-button')).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /Test sign-in \(staging only\)/i })).not.toBeInTheDocument();
		expect(screen.queryByRole('alert')).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: /^Login$/i })).toBeInTheDocument();
	});

	it('renders Google button container and initializes Google Identity Services when enabled on both Login and Sign Up tabs', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({
					googleEnabled: true,
					googleClientId: 'gmu-test-client-id.apps.googleusercontent.com',
					testLoginEnabled: false,
				});
			}
			return okJson({});
		});

		renderAuth();

		const container = await screen.findByTestId('google-signin-button');
		expect(container).toBeInTheDocument();
		expect(screen.getByText(/^or$/i)).toBeInTheDocument();

		await waitFor(() => {
			expect(mockInitialize).toHaveBeenCalledWith(
				expect.objectContaining({
					client_id: 'gmu-test-client-id.apps.googleusercontent.com',
					ux_mode: 'popup',
					context: 'signin',
					callback: expect.any(Function),
				})
			);
			expect(mockRenderButton).toHaveBeenCalledWith(
				container,
				expect.objectContaining({
					text: 'continue_with',
					theme: 'outline',
					shape: 'rectangular',
				})
			);
		});

		// Still visible at the top of the Sign Up tab
		fireEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));
		expect(screen.getByTestId('google-signin-button')).toBeInTheDocument();
		expect(screen.getByText(/^or$/i)).toBeInTheDocument();
	});

	it('offers a reset after an unfinished Google try, and a way back to home', async () => {
		apiFetch.mockImplementation(() => okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false }));
		renderAuth({ initialEntries: ['/auth?mode=signup'] });
		await waitFor(() => expect(mockRenderButton).toHaveBeenCalled());
		expect(screen.queryByRole('button', { name: 'Reset Google sign-in' })).not.toBeInTheDocument();

		act(() => mockRenderButton.mock.calls[0][1].click_listener());
		expect(screen.getByRole('button', { name: 'Reset Google sign-in' })).toBeInTheDocument();

		fireEvent.click(screen.getByRole('link', { name: 'Back to home' }));
		expect(screen.getByTestId('home-route')).toBeInTheDocument();
	});

	it('uses the dark Google button theme when the app is in dark mode', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({
					googleEnabled: true,
					googleClientId: 'gmu-dark-client-id',
					testLoginEnabled: false,
				});
			}
			return okJson({});
		});

		renderAuth({ mode: 'dark' });

		const container = await screen.findByTestId('google-signin-button');
		await waitFor(() => {
			expect(mockRenderButton).toHaveBeenCalledWith(
				container,
				expect.objectContaining({
					theme: 'filled_black',
					text: 'continue_with',
				})
			);
		});
	});

	it('posts credential to /api/auth/google, disables submit with spinner text while in flight, calls login, and navigates', async () => {
		let resolveGooglePost;
		const mockUser = {
			id: 'u-google-1',
			name: 'Alex Patel',
			email: 'alex@gmu.edu',
			onboardingComplete: false,
			emailVerified: true,
			hasPassword: false,
		};

		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({
					googleEnabled: true,
					googleClientId: 'gmu-client-id',
					testLoginEnabled: false,
				});
			}
			if (path === '/api/auth/google') {
				return new Promise((resolve) => {
					resolveGooglePost = resolve;
				});
			}
			return okJson({});
		});

		const { login } = renderAuth({
			initialEntries: [{ pathname: '/auth', state: { from: '/community' } }],
		});

		await waitFor(() => {
			expect(mockInitialize).toHaveBeenCalled();
		});

		const { callback } = mockInitialize.mock.calls[0][0];

		act(() => {
			callback({ credential: 'google-id-token-xyz' });
		});

		// While request is in flight: email submit disabled & spinner status visible
		expect(await screen.findByText(/Signing in with Google/i)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /^Login$/i })).toBeDisabled();

		expect(apiFetch).toHaveBeenCalledWith('/api/auth/google', {
			method: 'POST',
			body: JSON.stringify({ credential: 'google-id-token-xyz' }),
		});

		await act(async () => {
			resolveGooglePost({
				ok: true,
				status: 200,
				json: () =>
					Promise.resolve({
						user: mockUser,
						accessToken: 'access-tok-1',
						refreshToken: 'refresh-tok-1',
						isNewUser: true,
					}),
			});
		});

		await waitFor(() => {
			expect(login).toHaveBeenCalledWith(
				mockUser,
				'access-tok-1',
				'refresh-tok-1',
				expect.stringContaining('Alex Patel')
			);
		});
		expect(await screen.findByTestId('community-route')).toBeInTheDocument();
	});

	it('tells an existing member when Google sign-in switched off their old password', async () => {
		const mockUser = { id: 'u1', name: 'Maya Chen', email: 'maya@gmu.edu', onboardingComplete: true, emailVerified: true, hasPassword: false };
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: true, googleClientId: 'gmu-client-id', testLoginEnabled: false });
			}
			if (path === '/api/auth/google') {
				return okJson({ user: mockUser, accessToken: 'a', refreshToken: 'r', isNewUser: false, passwordCleared: true });
			}
			return okJson({});
		});

		const { login } = renderAuth();
		await waitFor(() => expect(mockInitialize).toHaveBeenCalled());
		const { callback } = mockInitialize.mock.calls[0][0];
		await act(async () => {
			callback({ credential: 'tok' });
		});

		await waitFor(() => {
			expect(login).toHaveBeenCalledWith(
				mockUser,
				'a',
				'r',
				expect.stringMatching(/old password was switched off.*Settings/i)
			);
		});
	});

	it('shows the server error message on 409 conflict from /api/auth/google', async () => {
		const conflictMsg = 'That email belongs to an account linked to a different Google account.';
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			}
			if (path === '/api/auth/google') {
				return apiError(409, conflictMsg);
			}
			return okJson({});
		});

		const { login } = renderAuth();

		await waitFor(() => {
			expect(mockInitialize).toHaveBeenCalled();
		});

		const { callback } = mockInitialize.mock.calls[0][0];
		act(() => {
			callback({ credential: 'conflict-token' });
		});

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent(conflictMsg);
		expect(login).not.toHaveBeenCalled();
	});

	it('shows "Google sign-in is not available right now." on 404 from /api/auth/google', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			}
			if (path === '/api/auth/google') {
				return apiError(404, 'Not found');
			}
			return okJson({});
		});

		const { login } = renderAuth();

		await waitFor(() => {
			expect(mockInitialize).toHaveBeenCalled();
		});

		const { callback } = mockInitialize.mock.calls[0][0];
		act(() => {
			callback({ credential: 'disabled-token' });
		});

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('Google sign-in is not available right now.');
		expect(login).not.toHaveBeenCalled();
	});

	it('shows server message on 400 and 429 errors from /api/auth/google', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			}
			if (path === '/api/auth/google') {
				return apiError(429, 'Too many sign-in attempts. Please wait a moment.');
			}
			return okJson({});
		});

		renderAuth();

		await waitFor(() => {
			expect(mockInitialize).toHaveBeenCalled();
		});

		const { callback } = mockInitialize.mock.calls[0][0];
		act(() => {
			callback({ credential: 'rate-limited-token' });
		});

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('Too many sign-in attempts. Please wait a moment.');
	});

	it('shows the plain offline message instead of "Network offline" when /api/auth/google returns status 0', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			}
			if (path === '/api/auth/google') {
				return Promise.resolve({
					ok: false,
					status: 0,
					json: async () => ({ message: 'Network offline' }),
				});
			}
			return okJson({});
		});

		const { login } = renderAuth();

		await waitFor(() => {
			expect(mockInitialize).toHaveBeenCalled();
		});

		const { callback } = mockInitialize.mock.calls[0][0];
		act(() => {
			callback({ credential: 'offline-signin-token' });
		});

		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('You appear to be offline. Check your connection and try again.');
		expect(alert).not.toHaveTextContent('Network offline');
		expect(login).not.toHaveBeenCalled();
	});

	it('hides the Google button without breaking the page when the Google script fails to load', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			}
			return okJson({});
		});
		loadGoogleIdentity.mockRejectedValueOnce(new Error('Failed to load Google Identity Services'));

		renderAuth();

		await waitFor(() => {
			expect(loadGoogleIdentity).toHaveBeenCalled();
		});

		expect(screen.queryByTestId('google-signin-button')).not.toBeInTheDocument();
		expect(screen.queryByText(/^or$/i)).not.toBeInTheDocument();
		expect(screen.queryByRole('alert')).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: /^Login$/i })).toBeInTheDocument();
	});

	it('shows collapsible Test sign-in panel only on Login tab when testLoginEnabled is true and submits with X-Test-Login-Secret', async () => {
		const mockUser = {
			id: 'u-stage-1',
			name: 'Staging Tester',
			email: 'stage@gmu.edu',
			onboardingComplete: true,
		};

		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: false, googleClientId: null, testLoginEnabled: true });
			}
			if (path === '/api/auth/test-login') {
				return okJson({
					user: mockUser,
					accessToken: 'stage-acc',
					refreshToken: 'stage-ref',
				});
			}
			return okJson({});
		});

		const { login } = renderAuth();

		const toggleBtn = await screen.findByRole('button', { name: /Test sign-in \(staging only\)/i });
		expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

		// Hidden on Sign Up tab
		fireEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));
		expect(screen.queryByRole('button', { name: /Test sign-in \(staging only\)/i })).not.toBeInTheDocument();

		// Back to Login tab and expand
		fireEvent.click(screen.getByRole('tab', { name: 'Login' }));
		const loginToggle = await screen.findByRole('button', { name: /Test sign-in \(staging only\)/i });
		fireEvent.click(loginToggle);
		expect(loginToggle).toHaveAttribute('aria-expanded', 'true');

		const emailInput = await screen.findByLabelText(/Test email/i);
		const secretInput = screen.getByLabelText(/Test secret/i);
		expect(secretInput).toHaveAttribute('type', 'password');
		expect(secretInput).toHaveAttribute('autocomplete', 'off');

		fireEvent.change(emailInput, { target: { value: 'stage@gmu.edu' } });
		fireEvent.change(secretInput, { target: { value: 'my-stage-secret' } });
		fireEvent.click(screen.getByRole('button', { name: /Sign in as test user/i }));

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith('/api/auth/test-login', {
				method: 'POST',
				headers: { 'X-Test-Login-Secret': 'my-stage-secret' },
				body: JSON.stringify({ email: 'stage@gmu.edu' }),
			});
		});

		await waitFor(() => {
			expect(login).toHaveBeenCalledWith(
				mockUser,
				'stage-acc',
				'stage-ref',
				expect.stringContaining('Staging Tester')
			);
		});
		expect(await screen.findByTestId('home-route')).toBeInTheDocument();
	});

	it('displays 403 and 404 error messages from /api/auth/test-login', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') {
				return okJson({ googleEnabled: false, googleClientId: null, testLoginEnabled: true });
			}
			if (path === '/api/auth/test-login') {
				return apiError(403, 'Test sign-in refused.');
			}
			return okJson({});
		});

		renderAuth();

		const toggleBtn = await screen.findByRole('button', { name: /Test sign-in \(staging only\)/i });
		fireEvent.click(toggleBtn);

		fireEvent.change(await screen.findByLabelText(/Test email/i), { target: { value: 'stage@gmu.edu' } });
		fireEvent.change(screen.getByLabelText(/Test secret/i), { target: { value: 'wrong-secret' } });
		fireEvent.click(screen.getByRole('button', { name: /Sign in as test user/i }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Test sign-in refused.');

		// Now test 404
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/test-login') {
				return apiError(404, 'Not found');
			}
			return okJson({});
		});

		fireEvent.click(screen.getByRole('button', { name: /Sign in as test user/i }));
		await waitFor(() => {
			expect(screen.getByRole('alert')).toHaveTextContent(/not available|not found/i);
		});
	});
});

describe('Google sign-in for someone with no account yet', () => {
	let mockInitialize;

	beforeEach(() => {
		vi.clearAllMocks();
		mockInitialize = vi.fn();
		window.google = { accounts: { id: { initialize: mockInitialize, renderButton: vi.fn() } } };
		loadGoogleIdentity.mockResolvedValue(window.google.accounts.id);
	});

	afterEach(() => {
		delete window.google;
	});

	const noAccount = () => {
		const err = new Error("There's no account for this Google account yet. Sign up to create one.");
		err.status = 404;
		err.data = {
			code: 'NO_ACCOUNT',
			message: err.message,
			profile: { email: 'sam@gmu.edu', firstName: 'Sam', lastName: 'Lee' },
		};
		return Promise.reject(err);
	};

	it('moves them to Sign Up with their Google name filled in, without creating an account', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			if (path === '/api/auth/google') return noAccount();
			return okJson({});
		});
		const { login } = renderAuth();
		await waitFor(() => expect(mockInitialize).toHaveBeenCalled());

		act(() => {
			mockInitialize.mock.calls[0][0].callback({ credential: 'new-person-token' });
		});

		expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
		expect(screen.getByText(/No account for sam@gmu\.edu yet/i)).toBeInTheDocument();
		expect(screen.getByLabelText(/First Name/i)).toHaveValue('Sam');
		expect(screen.getByLabelText(/Last Name/i)).toHaveValue('Lee');
		expect(screen.queryByLabelText(/^Password/i)).toBeNull();
		expect(login).not.toHaveBeenCalled();
	});

	it('finishes the sign-up with Google: sends the same Google sign-in with the confirmed details', async () => {
		apiFetch.mockImplementation((path, opts) => {
			if (path === '/api/auth/config') return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			if (path === '/api/auth/google') {
				const body = JSON.parse(opts.body);
				if (body.mode !== 'signup') return noAccount();
				return okJson({
					user: { id: 'u9', name: 'Sam Lee', onboardingComplete: false },
					accessToken: 'a',
					refreshToken: 'r',
					isNewUser: true,
				});
			}
			return okJson({});
		});
		const { login } = renderAuth();
		await waitFor(() => expect(mockInitialize).toHaveBeenCalled());
		act(() => {
			mockInitialize.mock.calls[0][0].callback({ credential: 'new-person-token' });
		});

		await screen.findByRole('heading', { name: 'Create your account' });
		fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		fireEvent.click(await screen.findByRole('button', { name: /C Level/i }));
		fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

		await waitFor(() => expect(login).toHaveBeenCalled());
		const signupCall = apiFetch.mock.calls.filter(([p]) => p === '/api/auth/google').pop();
		expect(JSON.parse(signupCall[1].body)).toEqual({
			credential: 'new-person-token',
			mode: 'signup',
			firstName: 'Sam',
			lastName: 'Lee',
			skillLevel: 'C Level',
		});
		expect(login.mock.calls[0][3]).toBe('Welcome to the courts, Sam Lee!');
	});

	it('if the Google sign-in timed out, explains it, goes back to the first step and shows the Google button again', async () => {
		apiFetch.mockImplementation((path, opts) => {
			if (path === '/api/auth/config') return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			if (path === '/api/auth/google') {
				if (JSON.parse(opts.body).mode !== 'signup') return noAccount();
				const err = new Error('Google sign-in failed. Please try again.');
				err.status = 400;
				err.data = { code: 'GOOGLE_CREDENTIAL_INVALID', message: err.message };
				return Promise.reject(err);
			}
			return okJson({});
		});
		const { login } = renderAuth();
		await waitFor(() => expect(mockInitialize).toHaveBeenCalled());
		act(() => {
			mockInitialize.mock.calls[0][0].callback({ credential: 'old-token' });
		});
		await screen.findByRole('heading', { name: 'Create your account' });
		const googleBox = screen.getByTestId('google-signin-button').parentElement;
		expect(googleBox).not.toBeVisible();

		fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		fireEvent.click(await screen.findByRole('button', { name: /C Level/i }));
		fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

		expect(await screen.findByText(/Google sign-in timed out/i)).toBeInTheDocument();
		expect(googleBox).toBeVisible();
		expect(screen.getByLabelText(/^Password/i)).toBeInTheDocument();
		expect(login).not.toHaveBeenCalled();
	});

	it('going back to Login drops the Google sign-up and keeps the same Google button', async () => {
		apiFetch.mockImplementation((path) => {
			if (path === '/api/auth/config') return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			if (path === '/api/auth/google') return noAccount();
			return okJson({});
		});
		renderAuth();
		await waitFor(() => expect(mockInitialize).toHaveBeenCalled());
		const buttonBefore = screen.getByTestId('google-signin-button');
		act(() => {
			mockInitialize.mock.calls[0][0].callback({ credential: 'tok' });
		});
		await screen.findByRole('heading', { name: 'Create your account' });

		fireEvent.click(screen.getByRole('tab', { name: 'Login' }));

		expect(await screen.findByRole('heading', { name: 'Welcome Back' })).toBeInTheDocument();
		expect(screen.getByTestId('google-signin-button')).toBe(buttonBefore);
		expect(buttonBefore.parentElement).toBeVisible();
	});

	it('shows a plain message instead of a TypeError when finishing Google sign-up offline', async () => {
		apiFetch.mockImplementation((path, opts) => {
			if (path === '/api/auth/config') return okJson({ googleEnabled: true, googleClientId: 'gmu-cid', testLoginEnabled: false });
			if (path === '/api/auth/google') {
				if (JSON.parse(opts.body).mode !== 'signup') return noAccount();
				return Promise.resolve({
					ok: false,
					status: 0,
					json: async () => ({ message: 'Network offline' }),
				});
			}
			return okJson({});
		});
		const { login } = renderAuth();
		await waitFor(() => expect(mockInitialize).toHaveBeenCalled());
		act(() => {
			mockInitialize.mock.calls[0][0].callback({ credential: 'offline-token' });
		});

		await screen.findByRole('heading', { name: 'Create your account' });
		fireEvent.click(screen.getByRole('button', { name: 'Next' }));
		fireEvent.click(await screen.findByRole('button', { name: /C Level/i }));
		fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

		expect(await screen.findByText('You appear to be offline. Check your connection and try again.')).toBeInTheDocument();
		expect(login).not.toHaveBeenCalled();
	});
});
