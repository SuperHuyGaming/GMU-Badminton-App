// client/src/pages/Dashboard.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import Dashboard from './Dashboard';
import { BrowserRouter } from 'react-router-dom';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../context/AuthContext', () => ({
    useAuth: () => ({
        user: {
            id: 'user-123',
            _id: 'user-123',
            name: 'Patriot Player',
            role: 'admin',
            skillLevel: 'Advanced',
            homeUniversity: 'George Mason University',
            singlesElo: 1420,
            doublesElo: 1350,
            stats: { wins: 14, losses: 6, totalMatches: 20 },
            profilePic: ''
        }
    })
}));

vi.mock('../utils/socket', () => ({
    default: {
        on: vi.fn(),
        off: vi.fn(),
        emit: vi.fn()
    }
}));

vi.mock('../utils/api', () => ({
    default: vi.fn()
}));

import apiFetch from '../utils/api';

describe('Personal Dashboard Page Component (Phase 1)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.setItem('user', JSON.stringify({
            id: 'user-123',
            name: 'Patriot Player',
            role: 'admin'
        }));

        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/announcements') {
                return {
                    ok: true,
                    json: async () => [
                        {
                            _id: 'ann-1',
                            content: 'Racquet restringing clinic this Friday at RAC!',
                            authorName: 'Coach Alan',
                            createdAt: new Date().toISOString()
                        }
                    ]
                };
            }
            return { ok: false };
        });
    });

    it('1. Renders personalized welcome header with skill level badge and action buttons', async () => {
        render(
            <BrowserRouter>
                <Dashboard />
            </BrowserRouter>
        );

        expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
        expect(screen.getByText(/Patriot Player/i)).toBeInTheDocument();
        expect(screen.getByText(/Advanced/)).toBeInTheDocument();
        expect(screen.getByText(/George Mason University/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Find Players/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Tournaments/i })).toBeInTheDocument();
    });

    it('2. Renders dynamic RAC Live Court Status hero widget', async () => {
        render(
            <BrowserRouter>
                <Dashboard />
            </BrowserRouter>
        );

        expect(screen.getByText(/Court status/i)).toBeInTheDocument();
        expect(screen.getByText(/RAC Linn Gym Court B/i)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /Check Mason Recreation/i })).toBeInTheDocument();
    });

    it('3. Does not show Elo ratings, Recent Matches, View Leaderboard, Log Match, or Pending Match Verifications', async () => {
        render(
            <BrowserRouter>
                <Dashboard />
            </BrowserRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/Racquet restringing clinic this Friday at RAC!/i)).toBeInTheDocument();
        });

        expect(screen.queryByRole('heading', { name: /Your rating/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Log Match/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: /Recent Matches/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /View Leaderboard/i })).not.toBeInTheDocument();
        expect(screen.queryByText(/Pending Match Verifications/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Singles Elo/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Doubles Elo/i)).not.toBeInTheDocument();
        expect(apiFetch).not.toHaveBeenCalledWith(expect.stringContaining('/api/matches/user/'));
        expect(apiFetch).not.toHaveBeenCalledWith('/api/matches/pending');
    });

    it('4. Renders club announcements and allows admin to publish updates', async () => {
        render(
            <BrowserRouter>
                <Dashboard />
            </BrowserRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/Racquet restringing clinic this Friday at RAC!/i)).toBeInTheDocument();
        });

        // Admin publish form
        const input = screen.getByLabelText(/Post a club announcement/i);
        fireEvent.change(input, { target: { value: 'New open drop-in hours added for Saturday!' } });

        const publishBtn = screen.getByRole('button', { name: /Publish Announcement/i });
        expect(publishBtn).not.toBeDisabled();
        fireEvent.click(publishBtn);

        expect(apiFetch).toHaveBeenCalledWith(
            '/api/announcements',
            expect.objectContaining({
                method: 'POST',
                body: expect.stringContaining('New open drop-in hours added for Saturday!')
            })
        );
    });
});
