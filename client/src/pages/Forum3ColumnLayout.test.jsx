import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import Forum from './Forum';
import { AuthContext } from '../context/AuthContext';
import apiFetch from '../utils/api';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate
    };
});

vi.mock('../utils/api', () => ({
    default: vi.fn()
}));

vi.mock('../utils/socket', () => ({
    default: {
        emit: vi.fn(),
        on: vi.fn(),
        off: vi.fn()
    }
}));

const mockPlayer = {
    _id: 'user-huy-1',
    name: 'Truong Ngoc Minh Huy',
    email: 'huy@gmu.edu',
    skillLevel: 'Advanced',
    profilePic: 'https://example.com/huy.png',
    role: 'user'
};

const mockFeedResponse = {
    feed: [
        {
            _id: 'post-1',
            referenceId: 'post-1',
            type: 'post',
            title: 'Who is going to GMU Open?',
            content: 'Looking for a competitive mixed partner for this weekend.',
            authorId: 'user-huy-1',
            authorName: 'Truong Ngoc Minh Huy',
            category: 'general',
            createdAt: new Date().toISOString(),
            reactions: [{ type: 'like', count: 1 }],
            comments: []
        }
    ],
    hasMore: false,
    nextCursor: null
};

describe('Forum 3-Column Facebook Layout & Ecosystem Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        apiFetch.mockImplementation(async (url) => {
            if (url.includes('/api/feed')) {
                return {
                    ok: true,
                    json: async () => mockFeedResponse
                };
            }
            if (url.includes('/api/feed/trending-tags')) {
                return {
                    ok: true,
                    json: async () => [{ tag: 'Tournament', count: 5 }, { tag: 'RAC', count: 3 }]
                };
            }
            return { ok: true, json: async () => ({}) };
        });
    });

    const renderForum = (user = mockPlayer) => {
        return render(
            <AuthContext.Provider value={{ user, token: 'mock-token' }}>
                <BrowserRouter>
                    <Forum />
                </BrowserRouter>
            </AuthContext.Provider>
        );
    };

    it('renders the wide feed with the right rail and no duplicate shortcuts column', async () => {
        renderForum();

        await waitFor(() => {
            expect(screen.getByTestId('facebook-composer-card')).toBeInTheDocument();
        });

        // The app's side menu already has Community, Players and Tournaments, so the page has no second
        // shortcuts column; Saved posts lives on the feed's filter chip at every screen size.
        expect(screen.queryByTestId('facebook-left-rail')).not.toBeInTheDocument();
        expect(screen.queryByText('Quick Shortcuts')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^saved$/i })).toBeInTheDocument();

        // Right rail widgets
        expect(screen.getByTestId('facebook-right-rail')).toBeInTheDocument();
        expect(screen.getByText('Upcoming Tournaments')).toBeInTheDocument();
        // No real tournaments in this mock, so the widget shows its empty state (never placeholder events)
        expect(await screen.findByText('No upcoming tournaments')).toBeInTheDocument();
        expect(screen.queryByText('Mason Fall Open 2026')).not.toBeInTheDocument();
        // Badminton Buddies widget was removed from the community right rail
        expect(screen.queryByText('Badminton Buddies')).not.toBeInTheDocument();
        expect(screen.queryByTestId('buddies-empty-state')).not.toBeInTheDocument();
        expect(apiFetch).not.toHaveBeenCalledWith('/api/matchmaking/discover');
        // RAC court check-in widget must be gone from the community page
        expect(screen.queryByText(/RAC Court Occupancy/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Check In to RAC Courts/i)).not.toBeInTheDocument();
    });

    it('navigates to /tournaments from the Upcoming Tournaments See All link', async () => {
        renderForum();

        const rightRail = await screen.findByTestId('facebook-right-rail');
        fireEvent.click(within(rightRail).getByRole('button', { name: /see all/i }));

        expect(mockNavigate).toHaveBeenCalledWith('/tournaments');
    });
});
