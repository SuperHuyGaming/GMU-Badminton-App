import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import SearchResults from './SearchResults';
import apiFetch from '../utils/api';
import analytics from '../utils/analytics';
import { useAuth } from '../context/AuthContext';

// Mock API fetch
vi.mock('../utils/api', () => ({
    default: vi.fn(),
}));

// Mock the analytics wrapper (it lazy-loads PostHog)
vi.mock('../utils/analytics', () => ({
    default: {
        capture: vi.fn(),
    },
}));

// Mock AuthContext
vi.mock('../context/AuthContext', () => ({
    useAuth: vi.fn(),
}));

describe('SearchResults Page Component', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        const mockIntersectionObserver = vi.fn();
        mockIntersectionObserver.mockImplementation(function () { return {
            observe: () => null,
            unobserve: () => null,
            disconnect: () => null,
        }; });
        window.IntersectionObserver = mockIntersectionObserver;
        
        useAuth.mockReturnValue({
            user: { _id: 'u1', name: 'Test User', university: 'GMU' }
        });
    });

    const renderSearchResults = (query = 'Alice') => {
        return render(
            <MemoryRouter initialEntries={[`/search?q=${encodeURIComponent(query)}`]}>
                <SearchResults />
            </MemoryRouter>
        );
    };

    it('renders the search results header and filter controls', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Alice');
        expect(screen.getByRole('heading', { level: 1, name: 'Search results' })).toBeInTheDocument();
        expect(screen.getByText('for "Alice"')).toBeInTheDocument();
        expect(screen.getByText('Filters')).toBeInTheDocument();
        expect(screen.getByLabelText('Players')).toBeInTheDocument();
        expect(screen.getByLabelText('Posts')).toBeInTheDocument();
        expect(screen.getByLabelText('Beginner')).toBeInTheDocument();
        expect(screen.getByLabelText('Intermediate')).toBeInTheDocument();
        expect(screen.getByLabelText('Advanced')).toBeInTheDocument();

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalled();
        });
    });

    it('appends searcherHomeUniversity to search API call when user has university', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Alice');

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/search?q=Alice&type=user&searcherHomeUniversity=GMU');
        });
    });

    it('captures PostHog search_executed event', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Alice');
        expect(analytics.capture).toHaveBeenCalledWith('search_executed', {
            query: 'Alice',
            type: 'players',
        });

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalled();
        });
    });

    it('displays player results when API returns matches', async () => {
        const mockPlayers = [
            {
                _id: 'p1',
                name: 'Alice Cooper',
                skillLevel: 'Intermediate',
                university: 'GMU',
                bio: 'Love playing singles!',
            },
        ];

        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: mockPlayers }),
        });

        renderSearchResults('Alice');

        await waitFor(() => {
            expect(screen.getByText('Alice Cooper')).toBeInTheDocument();
            expect(screen.getByText(/Intermediate • GMU/)).toBeInTheDocument();
            expect(screen.getByText('Love playing singles!')).toBeInTheDocument();
        });
    });

    it('displays no results found message when result set is empty', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('NonExistentUser');

        await waitFor(() => {
            expect(screen.getByText('No results found for "NonExistentUser".')).toBeInTheDocument();
        });
    });

    it('switches search type to posts and renders post results', async () => {
        // First call for players
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Tournament');

        // Setup mock for posts
        const mockPosts = [
            {
                _id: 'post-1',
                title: 'Mock post result 1 for "Tournament"',
                content: 'Some content',
                authorName: 'User',
                timestamp: new Date().toISOString()
            }
        ];
        
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ results: mockPosts }),
        });

        const postsRadio = screen.getByLabelText('Posts');
        fireEvent.click(postsRadio);

        await waitFor(() => {
            expect(screen.getByText(/Mock post result 1 for "Tournament"/i)).toBeInTheDocument();
        }, { timeout: 2000 });
    });

    it('renders with semantic h1 and accessible landmarks', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ matches: [] }),
        });

        renderSearchResults('Badminton');

        // Verify primary h1 heading for screen readers
        const heading = screen.getByRole('heading', { level: 1 });
        expect(heading).toHaveTextContent('Search results');
        expect(screen.getByText('for "Badminton"')).toBeInTheDocument();

        // Verify aside landmark for filters
        expect(screen.getByRole('complementary', { name: 'Search filters' })).toBeInTheDocument();

        // Verify main landmark for results
        expect(screen.getByRole('region', { name: 'Search results list' })).toBeInTheDocument();

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalled();
        });
    });

    it('filters player results by skill level and home university', async () => {
        const mockPlayers = [
            { _id: 'p1', name: 'Alice Beginner', skillLevel: 'Beginner', university: 'GMU' },
            { _id: 'p2', name: 'Bob Advanced', skillLevel: 'Advanced', university: 'VT' },
        ];

        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: mockPlayers }),
        });

        renderSearchResults('Player');

        await waitFor(() => {
            expect(screen.getByText('Alice Beginner')).toBeInTheDocument();
            expect(screen.getByText('Bob Advanced')).toBeInTheDocument();
        });

        // Filter by Beginner skill
        const beginnerCheckbox = screen.getByLabelText('Beginner');
        fireEvent.click(beginnerCheckbox);

        await waitFor(() => {
            expect(screen.getByText('Alice Beginner')).toBeInTheDocument();
            expect(screen.queryByText('Bob Advanced')).not.toBeInTheDocument();
        });

        // Also filter by VT university (should result in 0 matches because Alice is GMU)
        const vtCheckbox = screen.getByLabelText('VT');
        fireEvent.click(vtCheckbox);

        await waitFor(() => {
            expect(screen.queryByText('Alice Beginner')).not.toBeInTheDocument();
            expect(screen.queryByText('Bob Advanced')).not.toBeInTheDocument();
            expect(screen.getByText('No results found for "Player".')).toBeInTheDocument();
        });
    });

    it('verifies player card accessible article semantics and View Profile button', async () => {
        const mockPlayers = [
            {
                _id: 'p99',
                name: 'Elena Rostova',
                skillLevel: 'Advanced',
                university: 'GMU',
                bio: 'Competitive doubles player',
            },
        ];

        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: mockPlayers }),
        });

        renderSearchResults('Elena');

        await waitFor(() => {
            expect(screen.getByText('Elena Rostova')).toBeInTheDocument();
        });

        // Player article landmark
        const playerArticle = screen.getByRole('article', { name: 'Player: Elena Rostova, Advanced, GMU' });
        expect(playerArticle).toBeInTheDocument();

        // Action button for keyboard users
        const viewProfileBtn = screen.getByRole('link', { name: 'View profile for Elena Rostova' });
        expect(viewProfileBtn).toBeInTheDocument();
        expect(viewProfileBtn).toHaveAttribute('href', '/profile/p99');
    });

    it('verifies post card accessible article label without undefined values', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Smash');

        const mockPosts = [
            {
                _id: 'post-99',
                title: 'Mastering the Backhand Smash',
                content: 'Keep your elbow high and snap the wrist.',
                authorName: 'Coach Carter',
                timestamp: '2026-09-28T12:00:00Z',
            },
        ];

        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ results: mockPosts }),
        });

        const postsRadio = screen.getByLabelText('Posts');
        fireEvent.click(postsRadio);

        await waitFor(() => {
            expect(screen.getByText('Mastering the Backhand Smash')).toBeInTheDocument();
        });

        // Verify post article accessible name has no 'undefined'
        const postArticle = screen.getByRole('article', {
            name: 'Post: Mastering the Backhand Smash by Coach Carter',
        });
        expect(postArticle).toBeInTheDocument();
        expect(postArticle.getAttribute('aria-label')).not.toContain('undefined');
    });

    it('focuses search input on "/" and "Ctrl+K" or "Cmd+K" key shortcuts', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Player');
        const searchInput = screen.getByPlaceholderText('Search players, posts, or keywords...');
        expect(searchInput).toHaveAttribute('data-page-search', 'true');
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: '/', code: 'Slash' });
        expect(document.activeElement).toBe(searchInput);

        searchInput.blur();
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(document.activeElement).toBe(searchInput);

        searchInput.blur();
        expect(document.activeElement).not.toBe(searchInput);

        fireEvent.keyDown(window, { key: 'K', metaKey: true });
        expect(document.activeElement).toBe(searchInput);
    });

    it('has data-page-search="true" and stops keyboard event propagation on "/" and "Ctrl+K"', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Player');
        const searchInput = screen.getByPlaceholderText('Search players, posts, or keywords...');
        expect(searchInput).toHaveAttribute('data-page-search', 'true');

        let bubbleListenerFired = false;
        const bubbleListener = () => {
            bubbleListenerFired = true;
        };
        window.addEventListener('keydown', bubbleListener, false);

        try {
            fireEvent.keyDown(window, { key: '/', code: 'Slash' });
            expect(document.activeElement).toBe(searchInput);
            expect(bubbleListenerFired).toBe(false);
        } finally {
            window.removeEventListener('keydown', bubbleListener, false);
        }
    });

    it('does not hijack typing when focus is already inside an input or textarea', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Player');
        const otherInput = document.createElement('input');
        document.body.appendChild(otherInput);
        otherInput.focus();
        expect(document.activeElement).toBe(otherInput);

        try {
            const slashEvent = new window.KeyboardEvent('keydown', { key: '/', bubbles: true });
            const preventDefaultSpy = vi.spyOn(slashEvent, 'preventDefault');
            window.dispatchEvent(slashEvent);

            expect(preventDefaultSpy).not.toHaveBeenCalled();
            expect(document.activeElement).toBe(otherInput);
        } finally {
            document.body.removeChild(otherInput);
        }
    });

    it('renders shortcut hint pill "/" when empty and clears input with clear button', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('');
        const searchInput = screen.getByPlaceholderText('Search players, posts, or keywords...');
        expect(screen.getByText('/')).toBeInTheDocument();

        // Type in input
        fireEvent.change(searchInput, { target: { value: 'Badminton' } });
        expect(screen.queryByText('/')).not.toBeInTheDocument();

        const clearBtn = screen.getByRole('button', { name: 'Clear search' });
        expect(clearBtn).toBeInTheDocument();

        fireEvent.click(clearBtn);
        expect(searchInput.value).toBe('');
    });

    it('renders "Reset All Filters" buttons and clears active filters', async () => {
        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        renderSearchResults('Player');

        // Initially no reset button
        expect(screen.queryByText('Reset All Filters')).not.toBeInTheDocument();

        // Check Beginner filter
        const beginnerCheckbox = screen.getByLabelText('Beginner');
        fireEvent.click(beginnerCheckbox);
        expect(beginnerCheckbox).toBeChecked();

        // Both reset buttons (filter panel and above results) should now appear
        const resetButtons = screen.getAllByRole('button', { name: 'Reset All Filters' });
        expect(resetButtons.length).toBe(2);

        // Click Reset All Filters
        fireEvent.click(resetButtons[0]);

        // Beginner checkbox should now be unchecked and buttons disappear
        expect(beginnerCheckbox).not.toBeChecked();
        expect(screen.queryByText('Reset All Filters')).not.toBeInTheDocument();
    });

    it('shows a Filters button that opens a bottom drawer on small screens', async () => {
        const originalMatchMedia = window.matchMedia;
        window.matchMedia = vi.fn().mockImplementation((query) => ({
            matches: true,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }));

        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: [] }),
        });

        try {
            renderSearchResults('Alice');

            // Desktop sidebar is not rendered on mobile; Filters button opens drawer
            expect(screen.queryByRole('complementary', { name: 'Search filters' })).not.toBeInTheDocument();
            const filtersButton = screen.getByRole('button', { name: 'Filters' });
            fireEvent.click(filtersButton);

            await waitFor(() => {
                expect(screen.getByLabelText('Beginner')).toBeInTheDocument();
                expect(screen.getByLabelText('Posts')).toBeInTheDocument();
            });
        } finally {
            window.matchMedia = originalMatchMedia;
        }
    });

    it('navigates to /post/:id when clicking a post card or pressing Enter/Space while focused', async () => {
        const PostRouteProbe = () => {
            const { postId } = useParams();
            return <div data-testid="post-route">{`/post/${postId}`}</div>;
        };

        const renderWithPostRoute = () =>
            render(
                <MemoryRouter initialEntries={['/search?q=Smash']}>
                    <Routes>
                        <Route path="/search" element={<SearchResults />} />
                        <Route path="/post/:postId" element={<PostRouteProbe />} />
                    </Routes>
                </MemoryRouter>
            );

        const mockPost = {
            _id: 'post-42',
            title: 'Backhand Clear Guide',
            content: 'Footwork tips for deep clears.',
            authorName: 'Coach Lee',
            timestamp: '2026-09-28T12:00:00Z',
        };

        const openPostCard = async () => {
            apiFetch.mockImplementation(async (url) => ({
                ok: true,
                json: async () => ({ results: url.includes('type=post') ? [mockPost] : [] }),
            }));
            const rendered = renderWithPostRoute();
            fireEvent.click(screen.getByLabelText('Posts'));
            const card = await screen.findByRole('article', {
                name: 'Post: Backhand Clear Guide by Coach Lee',
            });
            return { ...rendered, card };
        };

        // 1. Click
        const first = await openPostCard();
        fireEvent.click(first.card);
        expect(await screen.findByTestId('post-route')).toHaveTextContent('/post/post-42');
        first.unmount();

        // 2. Enter while focused
        const second = await openPostCard();
        second.card.focus();
        expect(document.activeElement).toBe(second.card);
        fireEvent.keyDown(second.card, { key: 'Enter' });
        expect(await screen.findByTestId('post-route')).toHaveTextContent('/post/post-42');
        second.unmount();

        // 3. Space while focused
        const third = await openPostCard();
        third.card.focus();
        expect(document.activeElement).toBe(third.card);
        fireEvent.keyDown(third.card, { key: ' ' });
        expect(await screen.findByTestId('post-route')).toHaveTextContent('/post/post-42');
        third.unmount();
    });

    it('matches Home University filters against full homeUniversity names and avoids mislabeling players as GMU', async () => {
        const mockPlayers = [
            { _id: 'p1', name: 'Mason Player', skillLevel: 'Intermediate', homeUniversity: 'George Mason University' },
            { _id: 'p2', name: 'Hokie Player', skillLevel: 'Advanced', homeUniversity: 'Virginia Tech' },
            { _id: 'p3', name: 'Independent Player', skillLevel: 'Beginner' },
        ];

        apiFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ results: mockPlayers, total: 3, limit: 20 }),
        });

        renderSearchResults('Player');

        await waitFor(() => {
            expect(screen.getByText('Mason Player')).toBeInTheDocument();
            expect(screen.getByText('Hokie Player')).toBeInTheDocument();
            expect(screen.getByText('Independent Player')).toBeInTheDocument();
        });

        expect(screen.getByText('Advanced • Virginia Tech')).toBeInTheDocument();
        expect(screen.getByRole('article', { name: 'Player: Hokie Player, Advanced, Virginia Tech' })).toBeInTheDocument();
        expect(screen.getByRole('article', { name: 'Player: Independent Player, Beginner' })).toBeInTheDocument();
        expect(screen.queryByText(/Beginner • GMU/)).not.toBeInTheDocument();

        const vtCheckbox = screen.getByLabelText('VT');
        fireEvent.click(vtCheckbox);

        await waitFor(() => {
            expect(screen.getByText('Hokie Player')).toBeInTheDocument();
            expect(screen.queryByText('Mason Player')).not.toBeInTheDocument();
            expect(screen.queryByText('Independent Player')).not.toBeInTheDocument();
        });

        fireEvent.click(vtCheckbox);
        fireEvent.click(screen.getByLabelText('GMU'));

        await waitFor(() => {
            expect(screen.getByText('Mason Player')).toBeInTheDocument();
            expect(screen.queryByText('Hokie Player')).not.toBeInTheDocument();
        });
    });

    it('passes page=2 when more results exist and stops once all results are loaded', async () => {
        let observerCallback = null;
        window.IntersectionObserver = vi.fn().mockImplementation(function (cb) {
            observerCallback = cb;
            return {
                observe: vi.fn(),
                unobserve: vi.fn(),
                disconnect: vi.fn(),
            };
        });

        apiFetch.mockImplementation(async (url) => {
            if (url.includes('page=2')) {
                return {
                    ok: true,
                    json: async () => ({
                        results: [{ _id: 'p2', name: 'Page Two Player', skillLevel: 'Advanced', homeUniversity: 'Virginia Tech' }],
                        total: 40,
                        limit: 20,
                    }),
                };
            }
            return {
                ok: true,
                json: async () => ({
                    results: [{ _id: 'p1', name: 'Page One Player', skillLevel: 'Beginner', homeUniversity: 'George Mason University' }],
                    total: 40,
                    limit: 20,
                }),
            };
        });

        renderSearchResults('Player');

        await waitFor(() => {
            expect(screen.getByText('Page One Player')).toBeInTheDocument();
        });

        expect(apiFetch).toHaveBeenCalledTimes(1);
        act(() => {
            observerCallback([{ isIntersecting: true }]);
        });

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('&page=2'));
            expect(screen.getByText('Page Two Player')).toBeInTheDocument();
        });

        expect(apiFetch).toHaveBeenCalledTimes(2);
        act(() => {
            observerCallback([{ isIntersecting: true }]);
        });
        await new Promise((r) => setTimeout(r, 50));
        expect(apiFetch).toHaveBeenCalledTimes(2);
    });

    it('shows an error alert with retry instead of an empty state when search fails', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            apiFetch.mockRejectedValueOnce(new Error('Search is not available right now.'));

            renderSearchResults('Alice');

            const alert = await screen.findByRole('alert');
            expect(alert).toHaveTextContent('Search is not available right now.');
            expect(screen.queryByText(/No results found/i)).not.toBeInTheDocument();

            apiFetch.mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    results: [{ _id: 'p1', name: 'Alice Retry', skillLevel: 'Intermediate', homeUniversity: 'George Mason University' }],
                    total: 1,
                    limit: 20,
                }),
            });

            fireEvent.click(screen.getByRole('button', { name: /retry/i }));

            await waitFor(() => {
                expect(screen.getByText('Alice Retry')).toBeInTheDocument();
                expect(screen.queryByRole('alert')).not.toBeInTheDocument();
            });
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('keeps loading later pages when a skill filter has no matches on earlier pages', async () => {
        const pageOf = (prefix, count, skillLevel, homeUniversity = 'George Mason University') =>
            Array.from({ length: count }, (_, i) => ({
                _id: `${prefix}-${i}`,
                name: `${prefix} Player ${i}`,
                skillLevel,
                homeUniversity,
            }));

        apiFetch.mockImplementation(async (url) => {
            if (url.includes('page=3')) {
                return {
                    ok: true,
                    json: async () => ({
                        results: [
                            { _id: 'p3-pro', name: 'Page Three Pro', skillLevel: 'A Level', homeUniversity: 'George Mason University' },
                            ...pageOf('p3', 19, 'D Level'),
                        ],
                        total: 60,
                        limit: 20,
                    }),
                };
            }
            if (url.includes('page=2')) {
                return {
                    ok: true,
                    json: async () => ({ results: pageOf('p2', 20, 'C Level'), total: 60, limit: 20 }),
                };
            }
            return {
                ok: true,
                json: async () => ({ results: pageOf('p1', 20, 'D Level'), total: 60, limit: 20 }),
            };
        });

        renderSearchResults('Player');
        await waitFor(() => expect(screen.getByText('p1 Player 0')).toBeInTheDocument());

        fireEvent.click(screen.getByLabelText('Advanced'));

        await waitFor(() => {
            expect(screen.getByText('Page Three Pro')).toBeInTheDocument();
        });
        expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('&page=2'));
        expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('&page=3'));
        expect(screen.queryByText(/No results found/i)).not.toBeInTheDocument();
    });

    it('keeps loading later pages when a university filter matches on page 2', async () => {
        apiFetch.mockImplementation(async (url) => {
            if (url.includes('page=2')) {
                return {
                    ok: true,
                    json: async () => ({
                        results: [{ _id: 'vt-1', name: 'Hokie Later Page', skillLevel: 'C Level', homeUniversity: 'Virginia Tech' }],
                        total: 40,
                        limit: 20,
                    }),
                };
            }
            return {
                ok: true,
                json: async () => ({
                    results: [{ _id: 'gmu-1', name: 'Mason Page One', skillLevel: 'C Level', homeUniversity: 'George Mason University' }],
                    total: 40,
                    limit: 20,
                }),
            };
        });

        renderSearchResults('Player');
        await waitFor(() => expect(screen.getByText('Mason Page One')).toBeInTheDocument());

        fireEvent.click(screen.getByLabelText('VT'));

        await waitFor(() => {
            expect(screen.getByText('Hokie Later Page')).toBeInTheDocument();
        });
        expect(screen.queryByText('Mason Page One')).not.toBeInTheDocument();
    });

    it('stops after checking all pages and says plainly when no players match the filter', async () => {
        apiFetch.mockImplementation(async (url) => {
            if (url.includes('page=2')) {
                return {
                    ok: true,
                    json: async () => ({
                        results: [{ _id: 'p2', name: 'Mason Two', skillLevel: 'C Level', homeUniversity: 'George Mason University' }],
                        total: 40,
                        limit: 20,
                    }),
                };
            }
            return {
                ok: true,
                json: async () => ({
                    results: [{ _id: 'p1', name: 'Mason One', skillLevel: 'D Level', homeUniversity: 'George Mason University' }],
                    total: 40,
                    limit: 20,
                }),
            };
        });

        renderSearchResults('Mason');
        await waitFor(() => expect(screen.getByText('Mason One')).toBeInTheDocument());
        apiFetch.mockClear();

        fireEvent.click(screen.getByLabelText('UVA'));

        await waitFor(() => {
            expect(screen.getByText('No results found for "Mason".')).toBeInTheDocument();
            expect(screen.getByText(/No players match those filters/i)).toBeInTheDocument();
        });
        expect(apiFetch).toHaveBeenCalledTimes(2);
        expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('&page=2'));
    });

    it('loads the next unfetched page on scroll after a multi-page filtered batch', async () => {
        let observerCallback = null;
        window.IntersectionObserver = vi.fn().mockImplementation(function (cb) {
            observerCallback = cb;
            return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
        });

        const makeBatch = (prefix, count, skillLevel) =>
            Array.from({ length: count }, (_, i) => ({
                _id: `${prefix}-${i}`,
                name: `${prefix} Pro ${i}`,
                skillLevel,
                homeUniversity: 'George Mason University',
            }));

        apiFetch.mockImplementation(async (url) => {
            if (url.includes('page=3')) {
                return {
                    ok: true,
                    json: async () => ({
                        results: [{ _id: 'p3-adv', name: 'Page Three Advanced', skillLevel: 'A Level', homeUniversity: 'George Mason University' }],
                        total: 60,
                        limit: 20,
                    }),
                };
            }
            if (url.includes('page=2')) {
                return {
                    ok: true,
                    json: async () => ({
                        results: [...makeBatch('p2-adv', 10, 'A Level'), ...makeBatch('p2-beg', 10, 'D Level')],
                        total: 60,
                        limit: 20,
                    }),
                };
            }
            return {
                ok: true,
                json: async () => ({
                    results: [...makeBatch('p1-adv', 10, 'A Level'), ...makeBatch('p1-beg', 10, 'D Level')],
                    total: 60,
                    limit: 20,
                }),
            };
        });

        renderSearchResults('Pro');
        await waitFor(() => expect(screen.getByText('p1-adv Pro 0')).toBeInTheDocument());
        apiFetch.mockClear();

        fireEvent.click(screen.getByLabelText('Advanced'));

        // Pages 1 and 2 together yield 20 matches (>= limit), so auto-loading stops before page 3
        await waitFor(() => {
            expect(screen.getByText('p2-adv Pro 9')).toBeInTheDocument();
        });
        expect(apiFetch).toHaveBeenCalledTimes(2);
        expect(apiFetch).not.toHaveBeenCalledWith(expect.stringContaining('&page=3'));

        // Scrolling now must request page 3, not page 2 again
        act(() => {
            observerCallback([{ isIntersecting: true }]);
        });

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('&page=3'));
            expect(screen.getByText('Page Three Advanced')).toBeInTheDocument();
        });
    });
});
