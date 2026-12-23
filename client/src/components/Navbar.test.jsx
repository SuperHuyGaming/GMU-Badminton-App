import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Navbar from './Navbar';
import SearchResults from '../pages/SearchResults';
import FriendsTab from './profile/FriendsTab';
import apiFetch from '../utils/api';
import { AuthContext } from '../context/AuthContext';
import FeedbackContext from '../context/FeedbackContext';
import { ColorModeContext } from '../App';

// Mock apiFetch
// Group chats in the top bar: none unless a test sets some.
let mockGroups = [];
vi.mock('./messages/useGroups', () => ({ default: () => ({ groups: mockGroups, loaded: true, reload: () => {} }) }));

vi.mock('../utils/api', () => ({
    default: vi.fn(),
}));

vi.mock('../utils/socket', () => ({
    default: {
        on: vi.fn(),
        off: vi.fn(),
        emit: vi.fn(),
    },
}));

// Mock react-i18next
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key) => key,
        i18n: { changeLanguage: vi.fn(), language: 'en' },
    }),
}));

let mockNotificationState = {
    notifications: [],
    unreadCount: 0,
    unreadMessages: 0,
    markAsRead: vi.fn(),
    markSingleAsRead: vi.fn(),
    clearNotifications: vi.fn(),
};

// Mock useNotifications hook
vi.mock('../hooks/useNotifications', () => ({
    useNotifications: () => mockNotificationState,
}));

// Mock LanguageSwitcher
vi.mock('./LanguageSwitcher', () => ({
    default: () => <div data-testid="language-switcher">Lang</div>,
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

describe('Navbar Component & Global Search UI', () => {
    const mockUser = { id: 'u1', name: 'John Doe', role: 'member' };

    beforeEach(() => {
        vi.clearAllMocks();
        window.history.pushState({}, 'Test', '/');
        window.IntersectionObserver = vi.fn().mockImplementation(function () { return {
            observe: () => null,
            unobserve: () => null,
            disconnect: () => null,
        }; });
        mockNotificationState = {
            notifications: [],
            unreadCount: 0,
            unreadMessages: 0,
            markAsRead: vi.fn(),
            markSingleAsRead: vi.fn(),
            clearNotifications: vi.fn(),
        };
    });

    const renderNavbar = (user = mockUser, initialPath = '/') => {
        if (initialPath) window.history.pushState({}, 'Test', initialPath);
        return render(
            <AuthContext.Provider value={{ user, logout: vi.fn() }}>
                <ColorModeContext.Provider value={{ toggleColorMode: vi.fn() }}>
                    <BrowserRouter>
                        <Navbar />
                    </BrowserRouter>
                </ColorModeContext.Provider>
            </AuthContext.Provider>
        );
    };

    it('renders the brand title and global search input', () => {
        renderNavbar();
        expect(screen.getByText('GMU Badminton')).toBeInTheDocument();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        expect(searchInput).toBeInTheDocument();
    });

    it('shows a back arrow on screens under a main tab, and none on a main tab', () => {
        const { unmount } = renderNavbar(mockUser, '/');
        expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
        unmount();

        const own = renderNavbar(mockUser, '/profile');
        expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
        own.unmount();

        renderNavbar(mockUser, '/admin/feedback');
        fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
        // Opened straight from a link, so back goes up to the admin menu.
        expect(mockNavigate).toHaveBeenCalledWith('/admin', { replace: true });
    });

    it('fetches player search results after typing', async () => {
        const mockMatches = [
            { _id: 'player-1', name: 'Alice Smith', profilePic: '' },
            { _id: 'player-2', name: 'Bob Jones', profilePic: '' },
        ];
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: mockMatches }),
        });

        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: 'Alice' } });

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/search?q=Alice&type=user');
        }, { timeout: 1500 });

        await waitFor(() => {
            expect(screen.getByText('Alice Smith')).toBeInTheDocument();
        });
    });

    it('appends searcherHomeUniversity when user has university', async () => {
        const mockMatches = [
            { _id: 'player-1', name: 'Alice Smith', profilePic: '' },
        ];
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: mockMatches }),
        });

        renderNavbar({ id: 'u2', name: 'Bob', university: 'GMU' });
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: 'Alice' } });

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/search?q=Alice&type=user&searcherHomeUniversity=GMU');
        }, { timeout: 1500 });
    });

    it('requests player-only results and ignores post records in the search dropdown', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                results: [
                    { _id: 'post-1', _index: 'posts', title: 'String tension guide' },
                    { _id: 'player-1', _index: 'users', name: 'Alice Smith', profilePic: '' },
                ],
            }),
        });

        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: 'String' } });

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/search?q=String&type=user');
        }, { timeout: 1500 });

        await waitFor(() => {
            expect(screen.getByText('Alice Smith')).toBeInTheDocument();
        });
        expect(screen.getAllByText('Player')).toHaveLength(1);
    });

    it('does not trigger API call when input is empty or whitespace', async () => {
        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: '   ' } });

        // Wait to verify no call was made
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(apiFetch).not.toHaveBeenCalled();
    });

    it('navigates to player profile when an option is clicked', async () => {
        const mockMatches = [
            { _id: 'player-1', name: 'Alice Smith', profilePic: '' },
        ];
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: mockMatches }),
        });

        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: 'Alice' } });

        await waitFor(() => {
            expect(screen.getByText('Alice Smith')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Alice Smith'));

        expect(mockNavigate).toHaveBeenCalledWith('/profile/player-1');
    });

    it('navigates to search page when Enter is pressed with a valid query', () => {
        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: 'Alice' } });
        fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

        expect(mockNavigate).toHaveBeenCalledWith('/search?q=Alice');
    });

    it('does not navigate when Enter is pressed with whitespace or empty query', () => {
        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: '   ' } });
        fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

        expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('renders with accessible ARIA attributes and does not render redundant mobile search button', () => {
        renderNavbar();

        // Search input is rendered with accessible placeholder
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        expect(searchInput).toBeInTheDocument();

        // Hamburger button has accessible open navigation menu label and controls
        const hamburgerBtn = screen.getByLabelText('Open navigation menu');
        expect(hamburgerBtn).toHaveAttribute('aria-expanded', 'false');
        expect(hamburgerBtn).toHaveAttribute('aria-controls', 'mobile-menu');

        // Redundant mobile search button and overlay are removed
        expect(screen.queryByRole('link', { name: 'Search' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('mobile-search-bar')).not.toBeInTheDocument();
    });

    it('preserves clean toolbar layout without mobile search overlay interference', () => {
        renderNavbar();
        expect(screen.queryByTestId('mobile-search-bar')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Close search' })).not.toBeInTheDocument();
    });

    it('navigates to /community?search= when Enter is pressed while on /community', () => {
        renderNavbar(mockUser, '/community');
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.change(searchInput, { target: { value: 'Doubles' } });
        fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

        expect(mockNavigate).toHaveBeenCalledWith('/community?search=Doubles');
    });

    it('renders shortcut hint badge / in desktop search bar when empty', () => {
        renderNavbar();
        expect(screen.getByText('/')).toBeInTheDocument();
    });

    it('focuses search input when forward slash key / is pressed', () => {
        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: '/', code: 'Slash' });
        expect(document.activeElement).toBe(searchInput);
    });

    it('focuses search input when Ctrl+K or Cmd+K is pressed', () => {
        renderNavbar();
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(document.activeElement).toBe(searchInput);

        // blur and test Cmd+K (metaKey)
        searchInput.blur();
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: 'K', metaKey: true });
        expect(document.activeElement).toBe(searchInput);
    });

    it('yields keyboard search focus on /search route', () => {
        renderNavbar(mockUser, '/search');
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.keyDown(window, { key: '/', code: 'Slash' });
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(document.activeElement).not.toBe(searchInput);
    });

    it('does not special-case /leaderboard route in Navbar shortcut yield list', () => {
        renderNavbar(mockUser, '/leaderboard');
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.keyDown(window, { key: '/', code: 'Slash' });
        expect(document.activeElement).toBe(searchInput);
    });

    it('yields keyboard search focus on /matchmaking route', () => {
        renderNavbar(mockUser, '/matchmaking');
        const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
        fireEvent.keyDown(window, { key: '/', code: 'Slash' });
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(document.activeElement).not.toBe(searchInput);
    });

    it('yields keyboard search focus when data-page-search="true" is present in DOM', () => {
        const dummyInput = document.createElement('input');
        dummyInput.setAttribute('data-page-search', 'true');
        document.body.appendChild(dummyInput);

        try {
            renderNavbar(mockUser, '/');
            const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
            fireEvent.keyDown(window, { key: '/', code: 'Slash' });
            expect(document.activeElement).not.toBe(searchInput);

            fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
            expect(document.activeElement).not.toBe(searchInput);
        } finally {
            document.body.removeChild(dummyInput);
        }
    });

    it('focuses SearchResults search input and prevents Navbar focus on "/" and "Ctrl+K"', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        window.history.pushState({}, 'Search', '/search?q=Alice');
        const queryClient = new QueryClient();

        render(
            <AuthContext.Provider value={{ user: mockUser, logout: vi.fn() }}>
                <ColorModeContext.Provider value={{ toggleColorMode: vi.fn() }}>
                    <QueryClientProvider client={queryClient}>
                        <BrowserRouter>
                            <Navbar />
                            <SearchResults />
                        </BrowserRouter>
                    </QueryClientProvider>
                </ColorModeContext.Provider>
            </AuthContext.Provider>
        );

        const navSearch = screen.getByPlaceholderText('Search GMU Badminton...');
        const pageSearch = screen.getByPlaceholderText('Search players, posts, or keywords...');

        expect(document.activeElement).not.toBe(pageSearch);
        expect(document.activeElement).not.toBe(navSearch);

        // Press '/'
        fireEvent.keyDown(window, { key: '/', code: 'Slash' });
        expect(document.activeElement).toBe(pageSearch);
        expect(document.activeElement).not.toBe(navSearch);

        pageSearch.blur();

        // Press 'Ctrl+K'
        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(document.activeElement).toBe(pageSearch);
        expect(document.activeElement).not.toBe(navSearch);
    });

    it('focuses FriendsTab search input and prevents Navbar focus on "/" and "Ctrl+K"', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ friends: [], nextCursor: null }),
        });

        window.history.pushState({}, 'Profile Friends', '/profile/u1');
        const queryClient = new QueryClient();

        render(
            <AuthContext.Provider value={{ user: mockUser, logout: vi.fn() }}>
                <ColorModeContext.Provider value={{ toggleColorMode: vi.fn() }}>
                    <QueryClientProvider client={queryClient}>
                        <BrowserRouter>
                            <Navbar />
                            <FriendsTab user={mockUser} />
                        </BrowserRouter>
                    </QueryClientProvider>
                </ColorModeContext.Provider>
            </AuthContext.Provider>
        );

        const navSearch = screen.getByPlaceholderText('Search GMU Badminton...');
        const pageSearch = screen.getByPlaceholderText('Search friends...');

        expect(document.activeElement).not.toBe(pageSearch);
        expect(document.activeElement).not.toBe(navSearch);

        // Press '/'
        fireEvent.keyDown(window, { key: '/', code: 'Slash' });
        expect(document.activeElement).toBe(pageSearch);
        expect(document.activeElement).not.toBe(navSearch);

        pageSearch.blur();

        // Press 'Ctrl+K'
        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(document.activeElement).toBe(pageSearch);
        expect(document.activeElement).not.toBe(navSearch);
    });

    it('does not render the Leaderboard navigation link', () => {
        renderNavbar();

        expect(screen.queryByRole('link', { name: 'Leaderboard' })).not.toBeInTheDocument();
    });

    it('does not render the Marketplace navigation link', () => {
        renderNavbar();

        expect(screen.queryByRole('link', { name: /marketplace/i })).not.toBeInTheDocument();
        expect(screen.queryByText(/marketplace/i)).not.toBeInTheDocument();
    });

    it('shows Sign up and Login links when logged out and hides them when logged in', () => {
        const { unmount } = renderNavbar(null);

        const signUpLink = screen.getByRole('link', { name: /^Sign up$/i });
        const loginLink = screen.getByRole('link', { name: /^Login$/i });
        expect(signUpLink).toHaveAttribute('href', '/auth?mode=signup');
        expect(loginLink).toHaveAttribute('href', '/auth');

        // Sign up is hidden on xs phones (display: none at min-width: 0px) and shown from sm (600px) upward.
        const signUpCls = [...signUpLink.classList].find((c) => c.startsWith('css-'));
        const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n').replace(/\s+/g, '');
        expect(css).toMatch(new RegExp(`@media\\(min-width:0px\\)\\{\\.${signUpCls}\\{[^}]*display:none;`));
        expect(css).toMatch(new RegExp(`@media\\(min-width:600px\\)\\{\\.${signUpCls}\\{[^}]*display:inline-flex;`));

        unmount();

        renderNavbar(mockUser);
        expect(screen.queryByRole('link', { name: /^Sign up$/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /^Login$/i })).not.toBeInTheDocument();
    });

    it('on a computer, opens the report form in a new tab from the account menu', () => {
        const matchMedia = window.matchMedia;
        window.matchMedia = (query) => ({ matches: /min-width/.test(query), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
        try {
            renderNavbar(mockUser, '/tournaments');
            fireEvent.click(screen.getByRole('button', { name: /user account menu/i }));
            const item = screen.getByRole('menuitem', { name: /Feedback & Report Bug/i });
            expect(item).toHaveAttribute('href', '/feedback?from=%2Ftournaments');
            expect(item).toHaveAttribute('target', '_blank');
        } finally {
            window.matchMedia = matchMedia;
            window.history.pushState({}, '', '/');
        }
    });

    it('offers "Report a bug" in the phone side menu for signed-out and signed-in users, opening feedback and closing the menu', () => {
        for (const testUser of [null, mockUser]) {
            const openFeedbackModal = vi.fn();
            const { unmount } = render(
                <AuthContext.Provider value={{ user: testUser, logout: vi.fn() }}>
                    <FeedbackContext.Provider value={{ openFeedbackModal }}>
                        <ColorModeContext.Provider value={{ toggleColorMode: vi.fn() }}>
                            <BrowserRouter>
                                <Navbar />
                            </BrowserRouter>
                        </ColorModeContext.Provider>
                    </FeedbackContext.Provider>
                </AuthContext.Provider>
            );

            const hamburger = screen.getByRole('button', { name: /open navigation menu/i });
            expect(hamburger).toHaveAttribute('aria-expanded', 'false');

            fireEvent.click(hamburger);
            expect(hamburger).toHaveAttribute('aria-expanded', 'true');

            const reportItem = screen.getByRole('button', { name: /^Report a bug$/i });
            fireEvent.click(reportItem);

            expect(openFeedbackModal).toHaveBeenCalledWith({ type: 'bug' });
            expect(hamburger).toHaveAttribute('aria-expanded', 'false');
            unmount();
        }
    });

    // Primary destinations live in the shared side/bottom navigation (layout/SideNav.test.jsx);
    // the app bar keeps brand, search and account actions.
    it('renders the bottom navigation destinations for a signed-in user', () => {
        renderNavbar();
        for (const name of ['Home', 'Community', 'Players', 'Tournaments', 'Messages']) {
            expect(screen.getByRole('link', { name: new RegExp(`^${name}`) })).toBeInTheDocument();
        }
    });

    describe('Messages badge', () => {
        afterEach(() => {
            mockGroups = [];
        });

        it('counts unread group messages too, but not from muted groups', () => {
            mockNotificationState = { ...mockNotificationState, unreadMessages: 1 };
            mockGroups = [
                { _id: 'g1', name: 'Crew', unread: 2, muted: false },
                { _id: 'g2', name: 'Quiet', unread: 5, muted: true },
            ];
            renderNavbar();
            const messages = screen.getByLabelText(/view messages/i);
            expect(within(messages).getByText('3')).toBeInTheDocument();
        });
    });

    describe('Milestone M3: Notification Bell, Dropdown UX & Filtering', () => {
        it('renders notification bell with correct initial unread count badge', () => {
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'First unread', read: false, time: new Date().toISOString() },
                    { _id: 'n2', message: 'Second unread', read: false, time: new Date().toISOString() },
                    { _id: 'n3', message: 'Third unread', read: false, time: new Date().toISOString() },
                ],
                unreadCount: 3,
                unreadMessages: 0,
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            const notifButton = screen.getByLabelText(/view notifications/i);
            expect(notifButton).toBeInTheDocument();
            expect(screen.getByText('3')).toBeInTheDocument();
        });

        it('clicking notification bell immediately clears unread badge to 0 and calls markAsRead', () => {
            const markAsReadMock = vi.fn();
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'Alert 1', read: false, time: new Date().toISOString() },
                    { _id: 'n2', message: 'Alert 2', read: false, time: new Date().toISOString() },
                ],
                unreadCount: 2,
                unreadMessages: 0,
                markAsRead: markAsReadMock,
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            expect(screen.getByText('2')).toBeInTheDocument();

            const notifButton = screen.getByLabelText(/view notifications/i);
            fireEvent.click(notifButton);

            // Mark as read was called asynchronously
            expect(markAsReadMock).toHaveBeenCalledTimes(1);

            // Badge counter is immediately hidden via badgeContent={notifOpen ? 0 : unreadCount}
            const badge = screen.getByLabelText(/view notifications/i).querySelector('.MuiBadge-badge');
            expect(badge).toHaveClass('MuiBadge-invisible');
            expect(screen.getByRole('menu')).toBeInTheDocument();
        });

        it('does not trigger markAsRead if unreadCount is 0 when opening bell', () => {
            const markAsReadMock = vi.fn();
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'Already read item', read: true, time: new Date().toISOString() },
                ],
                unreadCount: 0,
                unreadMessages: 0,
                markAsRead: markAsReadMock,
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            const notifButton = screen.getByLabelText(/view notifications/i);
            fireEvent.click(notifButton);

            expect(markAsReadMock).not.toHaveBeenCalled();
            expect(screen.getByRole('menu')).toBeInTheDocument();
        });

        it('segmented tabs "All" and "Unread" toggle correctly and filter displayed items', () => {
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'Unread notice', read: false, time: new Date().toISOString() },
                    { _id: 'n2', message: 'Read notice', read: true, time: new Date().toISOString() },
                ],
                unreadCount: 1,
                unreadMessages: 0,
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            // Default "All" tab displays both
            expect(screen.getByText('Unread notice')).toBeInTheDocument();
            expect(screen.getByText('Read notice')).toBeInTheDocument();

            // Toggle to "Unread" tab
            const unreadTab = screen.getByTestId('notif-tab-unread');
            fireEvent.click(unreadTab);

            // Unread item remains visible, read item is filtered out
            expect(screen.getByText('Unread notice')).toBeInTheDocument();
            expect(screen.queryByText('Read notice')).not.toBeInTheDocument();

            // Toggle back to "All" tab
            const allTab = screen.getByTestId('notif-tab-all');
            fireEvent.click(allTab);

            // Both items visible again
            expect(screen.getByText('Unread notice')).toBeInTheDocument();
            expect(screen.getByText('Read notice')).toBeInTheDocument();
        });

        it('unread items have distinct visual styling with circular indicator pip', () => {
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'Active unread notice', read: false, time: new Date().toISOString() },
                    { _id: 'n2', message: 'Finished read notice', read: true, time: new Date().toISOString() },
                ],
                unreadCount: 1,
                unreadMessages: 0,
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            // Only one unread pip rendered
            const pips = screen.getAllByTestId('unread-pip');
            expect(pips).toHaveLength(1);

            const unreadItem = screen.getByLabelText(/unread: active unread notice/i);
            expect(unreadItem).toBeInTheDocument();
            expect(unreadItem.querySelector('[data-testid="unread-pip"]')).toBeInTheDocument();

            const readItem = screen.getByLabelText(/read: finished read notice/i);
            expect(readItem).toBeInTheDocument();
            expect(readItem.querySelector('[data-testid="unread-pip"]')).toBeNull();
        });

        it('"Mark all as read" bulk action triggers markAsRead', () => {
            const markAsReadMock = vi.fn();
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'Item 1', read: false, time: new Date().toISOString() },
                ],
                unreadCount: 1,
                unreadMessages: 0,
                markAsRead: markAsReadMock,
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));
            markAsReadMock.mockClear(); // Reset bell click invocation

            const markAllBtn = screen.getByRole('button', { name: /mark all as read/i });
            fireEvent.click(markAllBtn);

            expect(markAsReadMock).toHaveBeenCalledTimes(1);
        });

        it('"Clear All" bulk action triggers clearNotifications', () => {
            const clearNotificationsMock = vi.fn();
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'Item to clear', read: false, time: new Date().toISOString() },
                ],
                unreadCount: 1,
                unreadMessages: 0,
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: clearNotificationsMock,
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            const clearAllBtn = screen.getByRole('button', { name: /clear all/i });
            fireEvent.click(clearAllBtn);

            expect(clearNotificationsMock).toHaveBeenCalledTimes(1);
        });

        it('clicking a notification item closes the menu, navigates to link, and marks single item as read', () => {
            const markSingleMock = vi.fn();
            mockNotificationState = {
                notifications: [
                    {
                        _id: 'notif-456',
                        message: 'Alice commented on your post',
                        read: false,
                        link: '/community?postId=post123&highlight=comment789',
                        time: new Date().toISOString(),
                    },
                ],
                unreadCount: 1,
                unreadMessages: 0,
                markAsRead: vi.fn(),
                markSingleAsRead: markSingleMock,
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            const notifItem = screen.getByText('Alice commented on your post');
            fireEvent.click(notifItem);

            expect(markSingleMock).toHaveBeenCalledWith('notif-456');
            expect(mockNavigate).toHaveBeenCalledWith('/community?postId=post123&highlight=comment789');
        });

        it('contextual empty states render when there are no notifications ("All caught up" vs "No notifications")', () => {
            mockNotificationState = {
                notifications: [],
                unreadCount: 0,
                unreadMessages: 0,
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            // In "All" tab when notifications array is empty
            expect(screen.getByText('No notifications')).toBeInTheDocument();

            // Switch to "Unread" tab
            const unreadTab = screen.getByTestId('notif-tab-unread');
            fireEvent.click(unreadTab);

            // In "Unread" tab when unread is empty
            expect(screen.getByText('All caught up')).toBeInTheDocument();
        });

        it('renders "All caught up" in Unread tab when all existing notifications are already read', () => {
            mockNotificationState = {
                notifications: [
                    { _id: 'n1', message: 'Old read message', read: true, time: new Date().toISOString() },
                ],
                unreadCount: 0,
                unreadMessages: 0,
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            // In "All" tab, the read notification is displayed
            expect(screen.getByText('Old read message')).toBeInTheDocument();

            // Switch to "Unread" tab
            const unreadTab = screen.getByTestId('notif-tab-unread');
            fireEvent.click(unreadTab);

            // Read item is hidden, empty state is displayed
            expect(screen.queryByText('Old read message')).not.toBeInTheDocument();
            expect(screen.getByText('All caught up')).toBeInTheDocument();
        });

        it('shows loading spinner in the notifications menu while notifications are loading', () => {
            mockNotificationState = {
                notifications: [],
                unreadCount: 0,
                unreadMessages: 0,
                loading: true,
                error: false,
                retry: vi.fn(),
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            expect(screen.getByRole('progressbar', { name: /loading notifications/i })).toBeInTheDocument();
            expect(screen.queryByText('No notifications')).not.toBeInTheDocument();
        });

        it('shows "Couldn\'t load notifications" with Retry when notifications fail to load', () => {
            const retryMock = vi.fn();
            mockNotificationState = {
                notifications: [],
                unreadCount: 0,
                unreadMessages: 0,
                loading: false,
                error: true,
                retry: retryMock,
                markAsRead: vi.fn(),
                markSingleAsRead: vi.fn(),
                clearNotifications: vi.fn(),
            };
            renderNavbar();

            fireEvent.click(screen.getByLabelText(/view notifications/i));

            expect(screen.getByText("Couldn't load notifications")).toBeInTheDocument();
            expect(screen.queryByText('No notifications')).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
            expect(retryMock).toHaveBeenCalledTimes(1);
        });
    });

    describe('Top-bar Chats dropdown (desktop) & mobile link', () => {
        it('opens the Chats dropdown from the top-bar message icon, lists conversations, and shows the unread badge', async () => {
            mockNotificationState = {
                ...mockNotificationState,
                unreadMessages: 4,
            };
            apiFetch.mockResolvedValue({
                ok: true,
                json: async () => ([
                    {
                        friend: { _id: 'p1', name: 'Jordan Park', profilePic: '' },
                        lastMessage: { _id: 'm1', content: 'Court 3 at 6?', sender: { _id: 'p1' }, createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString() },
                        unreadCount: 2,
                    },
                ]),
            });

            renderNavbar();

            const msgButton = screen.getByRole('button', { name: /view messages/i });
            expect(msgButton).toBeInTheDocument();
            expect(msgButton).toHaveTextContent('4');

            fireEvent.click(msgButton);

            expect(screen.getByRole('heading', { name: 'Chats' })).toBeInTheDocument();
            expect(await screen.findByRole('button', { name: /chat with jordan park/i })).toBeInTheDocument();
            expect(screen.getByText('Court 3 at 6?')).toBeInTheDocument();
            expect(mockNavigate).not.toHaveBeenCalled();
        });

        it('clicking a conversation in the dropdown opens that person window via openChatWithUser and closes the dropdown', async () => {
            const opened = [];
            const onOpen = (e) => opened.push(e.detail);
            window.addEventListener('openChatWithUser', onOpen);

            apiFetch.mockResolvedValue({
                ok: true,
                json: async () => ([
                    {
                        friend: { _id: 'p2', name: 'Riley Chen', profilePic: '' },
                        lastMessage: { _id: 'm2', content: 'Bringing shuttles', sender: { _id: 'u1' }, createdAt: new Date().toISOString() },
                        unreadCount: 0,
                    },
                ]),
            });

            try {
                renderNavbar();
                fireEvent.click(screen.getByRole('button', { name: /view messages/i }));
                const row = await screen.findByRole('button', { name: /chat with riley chen/i });
                fireEvent.click(row);

                expect(opened).toEqual([expect.objectContaining({ _id: 'p2', name: 'Riley Chen' })]);
                await waitFor(() => {
                    expect(screen.queryByRole('heading', { name: 'Chats' })).not.toBeInTheDocument();
                });
            } finally {
                window.removeEventListener('openChatWithUser', onOpen);
            }
        });

        it('keeps the phone bottom navigation Messages item linking directly to /messages', () => {
            renderNavbar();
            const mobileMessagesLink = screen.getByRole('link', { name: /^Messages/i });
            expect(mobileMessagesLink).toHaveAttribute('href', '/messages');
        });

        it('includes a Privacy link in the signed-in user account menu', () => {
            renderNavbar();
            fireEvent.click(screen.getByRole('button', { name: /user account menu/i }));
            const privacyItem = screen.getByRole('menuitem', { name: /^Privacy$/i });
            expect(privacyItem).toHaveAttribute('href', '/privacy');
        });

        it('ignores composing Enter in global search while keeping Escape and normal Enter working', () => {
            renderNavbar();
            const searchInput = screen.getByPlaceholderText('Search GMU Badminton...');
            fireEvent.click(searchInput);
            fireEvent.change(searchInput, { target: { value: 'nguyễn' } });

            const composingEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
            searchInput.dispatchEvent(composingEnter);
            expect(mockNavigate).not.toHaveBeenCalled();

            const safariEnter = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true, isComposing: false });
            searchInput.dispatchEvent(safariEnter);
            expect(mockNavigate).not.toHaveBeenCalled();

            fireEvent.keyDown(searchInput, { key: 'Escape' });
            expect(mockNavigate).not.toHaveBeenCalled();

            fireEvent.keyDown(searchInput, { key: 'Enter', keyCode: 13 });
            expect(mockNavigate).toHaveBeenCalledWith('/search?q=nguy%E1%BB%85n');
        });
    });
});
