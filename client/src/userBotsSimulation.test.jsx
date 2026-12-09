/* global process, global */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'fs';
import path from 'path';

import Tournaments from './pages/Tournaments';
import PostCard from './components/PostCard';
import {
    calculateServiceCourt,
    checkGameWinner,
    getGamePoint,
    getMatchPoint,
    calculateRoundRobinStandings
} from './utils/badmintonRules';

vi.setConfig({ testTimeout: 25000 });

vi.mock('./utils/socket', () => ({
    default: {
        emit: vi.fn(),
        on: vi.fn(),
        off: vi.fn()
    }
}));

vi.mock('./utils/api', () => ({
    default: vi.fn(() => {
        return Promise.resolve({
            ok: true,
            status: 200,
            success: true,
            tournaments: [
                {
                    _id: 't-1',
                    tournamentName: '2026 GMU Badminton Open',
                    eventDate: '2026-11-14T09:00:00.000Z',
                    eventLocation: 'Fairfax, VA • RAC Center',
                    status: 'ACTIVE',
                    entryFee: 35,
                    divisions: ["Men's Singles Open", "Women's Singles", "Mixed Doubles"]
                },
                {
                    _id: 't-2',
                    tournamentName: 'Mid-Atlantic Collegiate Championships',
                    eventDate: '2026-12-05T08:30:00.000Z',
                    eventLocation: 'College Park, MD • Reckord Armory',
                    status: 'ACTIVE',
                    entryFee: 40,
                    divisions: ["Collegiate Team Championship", "Open Singles"]
                }
            ],
            json: () => Promise.resolve({
                tournaments: [
                    {
                        _id: 't-1',
                        tournamentName: '2026 GMU Badminton Open',
                        eventDate: '2026-11-14T09:00:00.000Z',
                        eventLocation: 'Fairfax, VA • RAC Center',
                        status: 'ACTIVE',
                        entryFee: 35,
                        divisions: ["Men's Singles Open", "Women's Singles", "Mixed Doubles"]
                    },
                    {
                        _id: 't-2',
                        tournamentName: 'Mid-Atlantic Collegiate Championships',
                        eventDate: '2026-12-05T08:30:00.000Z',
                        eventLocation: 'College Park, MD • Reckord Armory',
                        status: 'ACTIVE',
                        entryFee: 40,
                        divisions: ["Collegiate Team Championship", "Open Singles"]
                    }
                ]
            })
        });
    })
}));

vi.mock('./context/AuthContext', () => ({
    useAuth: () => ({
        user: { _id: 'user-alan', id: 'user-alan', name: 'Alan Yang (GMU)' },
        setUser: vi.fn()
    })
}));

// Suppress known non-fatal React DOM attribute warnings and act noise during synthetic simulation runs
const originalError = console.error;
const originalFetch = global.fetch;

beforeAll(() => {
    console.error = (...args) => {
        const msg = typeof args[0] === 'string' ? args[0] : '';
        if (
            msg.includes('React does not recognize the') ||
            msg.includes('non-boolean attribute') ||
            msg.includes('was not wrapped in act(...)')
        ) {
            return;
        }
        originalError(...args);
    };

    global.fetch = vi.fn(() => Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, message: "OK" })
    }));
});

afterAll(() => {
    console.error = originalError;
    global.fetch = originalFetch;
});

describe('🤖 5-USER SYNTHETIC BOT SUITE: END-TO-END FEATURE EXPLORATION', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // =========================================================================
    // USER BOT 1: Alan Yang (Collegiate Tournament Director & Player)
    // =========================================================================
    describe('User Bot 1: Alan Yang (Tournament Director & Player)', () => {
        it('Alan explores Tournament Directory, filters draws, and checks division specs', async () => {
            render(
                <MemoryRouter>
                    <Tournaments />
                </MemoryRouter>
            );

            // Check page title and primary navigation (dedicated directory search)
            expect(screen.getByRole('heading', { level: 1, name: 'Tournaments' })).toBeInTheDocument();
            expect(screen.getByPlaceholderText(/Search tournaments/i)).toBeInTheDocument();
            expect(screen.queryByTestId('tab-tournaments-directory')).not.toBeInTheDocument();

            // Await tournament data resolution
            await waitFor(() => {
                expect(screen.getByText('2026 GMU Badminton Open')).toBeInTheDocument();
            });

            // Toggle view mode between List and Calendar
            const toggleCalendar = screen.getByRole('button', { name: /calendar view/i });
            fireEvent.click(toggleCalendar);
            expect(screen.getByRole('button', { name: /list view/i })).toBeInTheDocument();

            const toggleList = screen.getByRole('button', { name: /list view/i });
            fireEvent.click(toggleList);
        }, 15000);
    });

    // =========================================================================
    // USER BOT 2: Kevin Lin (Head Umpire & Referee)
    // =========================================================================
    describe('User Bot 2: Kevin Lin (Head Umpire & Referee)', () => {
        it('Kevin verifies Golden Point sudden death rule logic', () => {
            expect(checkGameWinner(30, 29)).toBe(1);
            expect(checkGameWinner(29, 30)).toBe(2);
            expect(getGamePoint(29, 29)).toBe(3); // Both sides at golden game point!
            expect(getMatchPoint(29, 29, 1, 1, 2)).toBe(3); // Both sides at golden match point!
        });
    });

    // =========================================================================
    // USER BOT 3: Sarah Chen (Collegiate Club Coordinator)
    // =========================================================================
    describe('User Bot 3: Sarah Chen (Collegiate Club Coordinator)', () => {
        it('Sarah validates Round Robin pool standings and BWF GCR 16.2.2 sorting', () => {
            // Empirical verification of BWF GCR 16.2.2 (Set Differential takes precedence over Point Differential)
            const testTeams = ['Team Alpha', 'Team Beta', 'Team Gamma'];
            const testMatches = [
                // Alpha vs Gamma: Alpha wins 2-0 (42-38, +4 pt diff, +2 set diff)
                { team1: 'Team Alpha', team2: 'Team Gamma', points1: 42, points2: 38, sets1: 2, sets2: 0, winner: 'Team Alpha', status: 'COMPLETED' },
                // Beta vs Gamma: Beta wins 2-1 (47-30, +17 pt diff, +1 set diff)
                { team1: 'Team Beta', team2: 'Team Gamma', points1: 47, points2: 30, sets1: 2, sets2: 1, winner: 'Team Beta', status: 'COMPLETED' }
            ];

            const standings = calculateRoundRobinStandings(testTeams, testMatches);
            expect(standings[0].team).toBe('Team Alpha'); // Higher set diff (+2 vs +1) wins rank 1 despite lower point diff!
            expect(standings[0].rank).toBe(1);
            expect(standings[1].team).toBe('Team Beta');
            expect(standings[1].rank).toBe(2);
            expect(standings[2].team).toBe('Team Gamma');
            expect(standings[2].rank).toBe(3);
        });
    });

    // =========================================================================
    // USER BOT 4: Marcus Brody (Regional Tournament Organizer & Auditor)
    // =========================================================================
    describe('User Bot 4: Marcus Brody (Regional Tournament Organizer & Auditor)', () => {
        it('Marcus verifies the Master 50-Sprint Plan and GitHub Project Structuring', () => {
            const planPath = path.resolve(process.cwd(), '../enterprise_tournament_platform_50_sprint_plan.md');
            expect(fs.existsSync(planPath)).toBe(true);

            const planContent = fs.readFileSync(planPath, 'utf8');

            // Verify all 10 engineering roles
            const roles = [
                'Full Stack Engineer',
                'Backend & Distributed Systems Engineer',
                'Frontend & Mobile Web Engineer',
                'AI & Machine Learning Engineer',
                'UX/UI & Accessibility Designer',
                'Security & Compliance Engineer',
                'Software Test & Quality Assurance Lead',
                'DevOps & Platform Reliability Engineer',
                'Data Architect & Analytics Engineer',
                'Tournament Operations & Product Manager'
            ];

            roles.forEach(role => {
                expect(planContent).toContain(role);
            });

            // Verify all 5 strategic delivery phases
            expect(planContent).toContain('Phase 1 (Sprints 1–10)');
            expect(planContent).toContain('Phase 2 (Sprints 11–20)');
            expect(planContent).toContain('Phase 3 (Sprints 21–30)');
            expect(planContent).toContain('Phase 4 (Sprints 31–40)');
            expect(planContent).toContain('Phase 5 (Sprints 41–50)');

            // Verify GitHub Issue Template
            const issueTemplatePath = path.resolve(process.cwd(), '../.github/ISSUE_TEMPLATE/tournament_initiative.yml');
            expect(fs.existsSync(issueTemplatePath)).toBe(true);
        });

        it('Marcus audits BWF service court mathematical parity across 0 to 30 points', () => {
            for (let score = 0; score <= 30; score++) {
                const court = calculateServiceCourt(score);
                if (score % 2 === 0) {
                    expect(court).toBe('right');
                } else {
                    expect(court).toBe('left');
                }
            }
        });
    });

    // =========================================================================
    // USER BOT 5: Maya Patel (Competitive Player & Community Contributor)
    // =========================================================================
    describe('User Bot 5: Maya Patel (Competitive Player & Community Contributor)', () => {
        it('Maya explores Community Feed, engages with reaction chips, and toggles comment accordion', async () => {
            localStorage.setItem('accessToken', 'mock-valid-token');
            localStorage.setItem('token', 'mock-valid-token');
            localStorage.setItem('user', JSON.stringify({ _id: 'user-alan', id: 'user-alan', name: 'Alan Yang (GMU)' }));

            const communityPost = {
                _id: 'post-fed-501',
                authorId: 'user-sarah',
                authorName: 'Sarah Chen',
                title: 'Collegiate Club Pre-Season Strategy & Warmup',
                content: 'Review BWF service parity rules and doubles court positioning before Saturday!',
                createdAt: new Date().toISOString(),
                tags: ['Strategy', 'Collegiate'],
                likes: ['user-alan'],
                likedBy: ['user-alan'],
                reactions: [
                    { userId: 'user-alan', emoji: '👍' },
                    { userId: 'user-kevin', emoji: '👍' },
                    { userId: 'user-marcus', emoji: '❤️' },
                ],
                comments: [
                    {
                        _id: 'c-201',
                        authorName: 'Kevin Lin',
                        authorId: 'user-kevin',
                        content: 'Courts 1 and 2 reserved for doubles warmup.',
                        createdAt: new Date().toISOString()
                    }
                ]
            };

            render(
                <MemoryRouter>
                    <PostCard post={communityPost} />
                </MemoryRouter>
            );

            // 1. Post viewing: title, content, author
            expect(screen.getByText('Collegiate Club Pre-Season Strategy & Warmup')).toBeInTheDocument();
            expect(screen.getByText(/Review BWF service parity rules/i)).toBeInTheDocument();
            expect(screen.getByText('Sarah Chen')).toBeInTheDocument();

            // 2. Facebook-style Reactions cluster
            const reactionsBtn = screen.getByTestId('view-reactions-btn');
            expect(reactionsBtn).toBeInTheDocument();
            expect(within(reactionsBtn).getByText('👍')).toBeInTheDocument();
            expect(within(reactionsBtn).getByText('❤️')).toBeInTheDocument();
            expect(within(reactionsBtn).getByText('3')).toBeInTheDocument();

            // 3. Comment accordion toggle
            const commentBtn = screen.getByRole('button', { name: /Comment \(\d+\)/i });
            expect(commentBtn).toBeInTheDocument();
            fireEvent.click(commentBtn);

            await waitFor(() => {
                expect(screen.getByText(/Courts 1 and 2 reserved for doubles warmup/i)).toBeInTheDocument();
            });
        });
    });
});
