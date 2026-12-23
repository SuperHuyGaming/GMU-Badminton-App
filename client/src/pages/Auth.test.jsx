// Sign-up stepper must not pass the removed MUI v9 `StepIconProps` prop to StepLabel
// (it produced a React "unknown prop" console warning during the two-bot E2E run).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Auth from './Auth';
import { AuthContext } from '../context/AuthContext';
import { ServerStatusContext } from '../context/ServerStatusContext';

describe('Auth sign-up stepper', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it('renders the sign-up steps without React unknown-prop warnings', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <MemoryRouter>
                    <Auth />
                </MemoryRouter>
            </AuthContext.Provider>
        );
        fireEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));

        // The stepper is on screen...
        expect(document.querySelectorAll('.MuiStepLabel-root').length).toBeGreaterThan(0);
        // ...and nothing complained about StepIconProps (or any other unknown prop).
        const logged = [...errorSpy.mock.calls, ...warnSpy.mock.calls].map((args) => args.map(String).join(' '));
        expect(logged.filter((line) => /StepIconProps/.test(line))).toEqual([]);
        expect(logged.filter((line) => /does not recognize the .* prop/i.test(line))).toEqual([]);
    });

    it('defaults to the Login tab on /auth without a mode query param', () => {
        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <MemoryRouter initialEntries={['/auth']}>
                    <Auth />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        expect(screen.getByRole('tab', { name: 'Login' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('tab', { name: 'Sign Up' })).toHaveAttribute('aria-selected', 'false');
        expect(screen.getByRole('heading', { name: /Welcome Back/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Login$/i })).toBeInTheDocument();
    });

    it('opens the Sign Up tab when loaded with ?mode=signup', () => {
        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <MemoryRouter initialEntries={['/auth?mode=signup']}>
                    <Auth />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        expect(screen.getByRole('tab', { name: 'Sign Up' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('tab', { name: 'Login' })).toHaveAttribute('aria-selected', 'false');
        expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^Next$/i })).toBeInTheDocument();
    });

    it('goes back to the email step when the email already has an account', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url) => String(url).includes('/register')
            ? { ok: false, status: 400, json: async () => ({ code: 'EMAIL_TAKEN', message: 'An account with this email already exists.' }) }
            : { ok: true, status: 200, json: async () => ({}) }));
        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <MemoryRouter initialEntries={['/auth?mode=signup']}>
                    <Auth />
                </MemoryRouter>
            </AuthContext.Provider>
        );
        const type = (name, value) => fireEvent.change(document.querySelector(`input[name="${name}"]`), { target: { name, value } });
        type('email', 'maya@gmu.edu');
        type('password', 'password1');
        fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
        type('firstName', 'Maya');
        type('lastName', 'Chen');
        fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
        fireEvent.click(screen.getByRole('button', { name: /Complete Setup/i }));

        expect(await screen.findByText('An account with this email already exists.')).toBeInTheDocument();
        expect(document.querySelector('input[name="email"]')).toHaveValue('maya@gmu.edu');
        vi.unstubAllGlobals();
    });

    it('switches between Sign Up and Login tabs cleanly', () => {
        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <MemoryRouter initialEntries={['/auth?mode=signup']}>
                    <Auth />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        expect(screen.getByRole('tab', { name: 'Sign Up' })).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByRole('tab', { name: 'Login' }));
        expect(screen.getByRole('tab', { name: 'Login' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { name: /Welcome Back/i })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));
        expect(screen.getByRole('tab', { name: 'Sign Up' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
    });

    describe('while the free server is still waking up', () => {
        const renderWithServer = (ready, path = '/auth') =>
            render(
                <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                    <ServerStatusContext.Provider value={{ ready }}>
                        <MemoryRouter initialEntries={[path]}>
                            <Auth />
                        </MemoryRouter>
                    </ServerStatusContext.Provider>
                </AuthContext.Provider>
            );

        it('shows the Login form at once, with the button saying "Almost ready…" until the server answers', () => {
            renderWithServer(false);
            expect(screen.getByRole('textbox', { name: /Email Address/i })).toBeInTheDocument();
            const button = screen.getByRole('button', { name: /Almost ready/i });
            expect(button).toBeDisabled();
        });

        it('turns the button back into Login once the server is ready', () => {
            renderWithServer(true);
            expect(screen.getByRole('button', { name: /^Login$/i })).not.toBeDisabled();
            expect(screen.queryByRole('button', { name: /Almost ready/i })).not.toBeInTheDocument();
        });

        it('sends nothing when Enter is pressed too early, and asks for the sign-in options again once awake', async () => {
            const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 502, json: async () => ({}) });
            const asked = (path) => fetchSpy.mock.calls.filter(([url]) => String(url).endsWith(path)).length;
            const page = (ready) => (
                <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                    <ServerStatusContext.Provider value={{ ready }}>
                        <MemoryRouter initialEntries={['/auth']}>
                            <Auth />
                        </MemoryRouter>
                    </ServerStatusContext.Provider>
                </AuthContext.Provider>
            );
            const { rerender } = render(page(false));
            fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'maya@gmu.edu' } });
            const password = document.querySelector('input[name="password"]');
            fireEvent.change(password, { target: { value: 'secret123' } });
            fireEvent.keyDown(password, { key: 'Enter' });
            await waitFor(() => expect(asked('/api/auth/config')).toBe(1));
            expect(asked('/api/auth/login')).toBe(0);
            rerender(page(true));
            await waitFor(() => expect(asked('/api/auth/config')).toBe(2));
            fetchSpy.mockRestore();
        });

        it('lets a visitor fill in the sign-up steps while waiting (only the final step needs the server)', () => {
            renderWithServer(false, '/auth?mode=signup');
            expect(screen.getByRole('button', { name: /^Next$/i })).not.toBeDisabled();
        });
    });

    it('shows the Forgot password link on Login and the Privacy notice link on both Login and Sign Up', () => {
        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <MemoryRouter initialEntries={['/auth']}>
                    <Auth />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        const forgotLink = screen.getByRole('link', { name: /Forgot password\?/i });
        expect(forgotLink).toHaveAttribute('href', '/forgot-password');

        expect(screen.getByText(/By continuing, you agree to our/i)).toBeInTheDocument();
        const privacyLink = screen.getByRole('link', { name: /^Privacy policy$/i });
        expect(privacyLink).toHaveAttribute('href', '/privacy');

        fireEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));
        expect(screen.queryByRole('link', { name: /Forgot password\?/i })).not.toBeInTheDocument();
        expect(screen.getByText(/By continuing, you agree to our/i)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /^Privacy policy$/i })).toHaveAttribute('href', '/privacy');
    });

    it('ignores composing Enter on signup name inputs and advances on normal Enter', () => {
        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <MemoryRouter initialEntries={['/auth?mode=signup']}>
                    <Auth />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'player@gmu.edu' } });
        fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'secret123' } });
        fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));

        const firstName = screen.getByRole('textbox', { name: /First Name/i });
        const lastName = screen.getByRole('textbox', { name: /Last Name/i });
        fireEvent.change(firstName, { target: { value: 'Minh' } });
        fireEvent.change(lastName, { target: { value: 'Nguyễn' } });

        const composingEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
        lastName.dispatchEvent(composingEnter);
        expect(composingEnter.defaultPrevented).toBe(false);
        expect(screen.getByRole('textbox', { name: /Last Name/i })).toBeInTheDocument();

        const safariEnter = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true, isComposing: false });
        lastName.dispatchEvent(safariEnter);
        expect(safariEnter.defaultPrevented).toBe(false);
        expect(screen.getByRole('textbox', { name: /Last Name/i })).toBeInTheDocument();

        fireEvent.keyDown(lastName, { key: 'Enter', keyCode: 13 });
        expect(screen.getByText('Skill level')).toBeInTheDocument();
    });

    it('prepends https:// to a schemeless VITE_API_URL on email login', async () => {
        vi.stubEnv('VITE_API_URL', 'gmu-badminton-api.onrender.com');
        const login = vi.fn();
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
            if (String(url).endsWith('/api/auth/login')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        user: { id: 'u1', name: 'Pat' },
                        accessToken: 'acc',
                        refreshToken: 'ref',
                    }),
                };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        });

        render(
            <AuthContext.Provider value={{ user: null, login }}>
                <ServerStatusContext.Provider value={{ ready: true }}>
                    <MemoryRouter initialEntries={['/auth']}>
                        <Auth />
                    </MemoryRouter>
                </ServerStatusContext.Provider>
            </AuthContext.Provider>
        );

        fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'pat@gmu.edu' } });
        fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'secret123' } });
        fireEvent.click(screen.getByRole('button', { name: /^Login$/i }));

        await waitFor(() => {
            expect(fetchSpy).toHaveBeenCalledWith(
                'https://gmu-badminton-api.onrender.com/api/auth/login',
                expect.objectContaining({ method: 'POST' })
            );
        });
        expect(login).toHaveBeenCalled();
    });

    it('shows a plain message instead of a SyntaxError when login returns a 502 HTML page', async () => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
            if (String(url).endsWith('/api/auth/login')) {
                return {
                    ok: false,
                    status: 502,
                    json: async () => {
                        throw new SyntaxError("Unexpected token '<'");
                    },
                };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        });

        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <ServerStatusContext.Provider value={{ ready: true }}>
                    <MemoryRouter initialEntries={['/auth']}>
                        <Auth />
                    </MemoryRouter>
                </ServerStatusContext.Provider>
            </AuthContext.Provider>
        );

        fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'pat@gmu.edu' } });
        fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'secret123' } });
        fireEvent.click(screen.getByRole('button', { name: /^Login$/i }));

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).not.toMatch(/SyntaxError|Unexpected token/i);
        expect(alert).toHaveTextContent(/try again/i);
    });

    it('shows a plain message instead of a raw TypeError when login cannot reach the server', async () => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
            if (String(url).endsWith('/api/auth/login')) {
                throw new TypeError('Failed to fetch');
            }
            return { ok: true, status: 200, json: async () => ({}) };
        });

        render(
            <AuthContext.Provider value={{ user: null, login: vi.fn() }}>
                <ServerStatusContext.Provider value={{ ready: true }}>
                    <MemoryRouter initialEntries={['/auth']}>
                        <Auth />
                    </MemoryRouter>
                </ServerStatusContext.Provider>
            </AuthContext.Provider>
        );

        fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'pat@gmu.edu' } });
        fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'secret123' } });
        fireEvent.click(screen.getByRole('button', { name: /^Login$/i }));

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).not.toMatch(/Failed to fetch|TypeError/i);
        expect(alert).toHaveTextContent(/connection|try again/i);
    });
});
