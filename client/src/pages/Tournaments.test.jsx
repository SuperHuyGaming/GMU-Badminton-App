import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Tournaments from './Tournaments';
import apiFetch from '../utils/api';
import { toast } from 'react-hot-toast';

vi.mock('../utils/api', () => ({
    default: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({
    toast: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

const { mockSocket, socketHandlers } = vi.hoisted(() => {
    const handlers = {};
    return {
        socketHandlers: handlers,
        mockSocket: {
            emit: vi.fn(),
            on: vi.fn((event, handler) => {
                handlers[event] = handler;
            }),
            off: vi.fn((event) => {
                delete handlers[event];
            })
        }
    };
});

vi.mock('../utils/socket', () => ({
    default: mockSocket
}));

let currentAuthUser = {
    _id: 'user-current-1',
    name: 'Test Player',
    role: 'user',
    avatarUrl: 'https://example.com/avatar.png'
};

const mockUser = currentAuthUser;

vi.mock('../context/AuthContext', () => ({
    useAuth: () => ({
        user: currentAuthUser,
        setUser: vi.fn()
    })
}));

const mockTournaments = [
    {
        _id: 't-1',
        tournamentName: 'Mason Open Championships 2027',
        hostUniversity: 'George Mason University',
        eventLocation: 'RAC Gym, Fairfax, VA',
        startDate: '2027-10-15T00:00:00.000Z',
        endDate: '2027-10-16T00:00:00.000Z',
        entryFee: '$30',
        skillLevels: ['Intermediate', 'Advanced'],
        divisions: [{ name: 'Men Singles Open', code: 'MSO' }],
        registrationUrl: 'https://masonbadminton.com/register',
        flyerImageUrl: 'https://example.com/flyer1.png',
        rsvpCount: 2,
        attendees: [
            { _id: 'user-2', name: 'Alice', avatarUrl: '' },
            { _id: 'user-3', name: 'Bob', avatarUrl: '' }
        ],
        originalCaption: 'Join us for the biggest collegiate tournament in Virginia!'
    },
    {
        _id: 't-2',
        tournamentName: 'Capital Fall Invitational 2027',
        hostUniversity: 'Capital Badminton Club',
        eventLocation: 'Columbia, MD',
        startDate: '2027-11-05T00:00:00.000Z',
        endDate: '2027-11-06T00:00:00.000Z',
        entryFee: '$25',
        skillLevels: ['Beginner', 'Open'],
        divisions: [{ name: 'Mixed Doubles C', code: 'XDC' }],
        registrationUrl: 'https://capitalbadminton.com/tourney',
        flyerImageUrl: '',
        rsvpCount: 0,
        attendees: [],
        originalCaption: 'Open division singles and doubles event.'
    }
];

describe('Public Tournaments Page Component', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.keys(socketHandlers).forEach(key => delete socketHandlers[key]);
        currentAuthUser = {
            _id: 'user-current-1',
            name: 'Test Player',
            role: 'user',
            avatarUrl: 'https://example.com/avatar.png'
        };
        apiFetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ tournaments: mockTournaments })
        });
    });

    it('renders page header title and tournament list cards', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        expect(screen.getByRole('heading', { level: 1, name: 'Tournaments' })).toBeInTheDocument();

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
            expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        });

        expect(screen.getByText(/RAC Gym, Fairfax, VA/i)).toBeInTheDocument();
        expect(screen.getByText(/Fee: \$30/i)).toBeInTheDocument();
    });

    it('toggles view mode between List and Calendar', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        const calendarToggle = screen.getByRole('button', { name: /calendar view/i });
        fireEvent.click(calendarToggle);

        // Calendar header with month name should be rendered
        await waitFor(() => {
            expect(screen.getByRole('button', { name: /previous month/i })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /next month/i })).toBeInTheDocument();
        });
    });

    it('opens tournament detail modal on card click', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        const card = screen.getByTestId('tournament-card-t-1');
        fireEvent.click(card);

        await waitFor(() => {
            expect(screen.getByRole('dialog')).toBeInTheDocument();
            expect(screen.getByText(/POST DETAILS/i)).toBeInTheDocument();
            expect(screen.getByText(/biggest collegiate tournament in Virginia/i)).toBeInTheDocument();
        });
    });

    it('handles RSVP toggle action and calls backend API', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
                message: "Successfully RSVP'd",
                rsvpCount: 3,
                isRsvped: true,
                attendees: [...mockTournaments[0].attendees, mockUser]
            })
        });

        const rsvpBtn = screen.getAllByRole('button', { name: /rsvp i'm going/i })[0];
        fireEvent.click(rsvpBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/t-1/rsvp', expect.objectContaining({
                method: 'POST'
            }));
            expect(toast.success).toHaveBeenCalledWith("Successfully RSVP'd");
        });
    });

    it('renders friendly empty state when no tournaments exist', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ tournaments: [] })
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('empty-state')).toBeInTheDocument();
            expect(screen.getByText(/No tournaments match these filters/i)).toBeInTheDocument();
        });
    });

    it('renders as a dedicated tournament directory without top navigation tabs or subordinate components', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        // Top navigation tabs should not exist
        expect(screen.queryByTestId('tab-tournaments-directory')).not.toBeInTheDocument();
        expect(screen.queryByTestId('tab-bracket-viewer')).not.toBeInTheDocument();
        expect(screen.queryByTestId('tab-court-schedule')).not.toBeInTheDocument();
        expect(screen.queryByTestId('tab-umpire-pad')).not.toBeInTheDocument();

        // Subordinate tool components should not exist
        expect(screen.queryByTestId('tournament-bracket-engine')).not.toBeInTheDocument();
        expect(screen.queryByTestId('court-queue-viewer')).not.toBeInTheDocument();
        expect(screen.queryByTestId('umpire-digital-pad')).not.toBeInTheDocument();

        // Dedicated search bar and directory should exist
        expect(screen.getByPlaceholderText(/Search tournaments/i)).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });
    });

    it('performs instant in-memory search across tournamentName, hostUniversity, eventLocation, divisions, and skillLevels without skeleton flash', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
            expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        });

        const searchInput = screen.getByPlaceholderText(/Search tournaments/i);

        // Filter by location (Columbia)
        fireEvent.change(searchInput, { target: { value: 'Columbia' } });
        expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        expect(screen.queryByText('Mason Open Championships 2027')).not.toBeInTheDocument();

        // Filter by division (MSO)
        fireEvent.change(searchInput, { target: { value: 'MSO' } });
        expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        expect(screen.queryByText('Capital Fall Invitational 2027')).not.toBeInTheDocument();

        // Filter by skill level (Beginner)
        fireEvent.change(searchInput, { target: { value: 'Beginner' } });
        expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        expect(screen.queryByText('Mason Open Championships 2027')).not.toBeInTheDocument();

        // Filter by host university (George Mason)
        fireEvent.change(searchInput, { target: { value: 'George Mason' } });
        expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        expect(screen.queryByText('Capital Fall Invitational 2027')).not.toBeInTheDocument();

        // Filter by badminton acronym synonym (GMU -> George Mason)
        fireEvent.change(searchInput, { target: { value: 'GMU' } });
        expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        expect(screen.queryByText('Capital Fall Invitational 2027')).not.toBeInTheDocument();

        // Filter by club acronym synonym (CBA -> Capital Badminton)
        fireEvent.change(searchInput, { target: { value: 'CBA' } });
        expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        expect(screen.queryByText('Mason Open Championships 2027')).not.toBeInTheDocument();

        // Empty search restores all
        fireEvent.change(searchInput, { target: { value: '' } });
        expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
    });

    it('handles multi-skill filter chips and includes skills query param in API requests', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Click Intermediate skill chip
        const intermediateChip = screen.getByRole('button', { name: 'Intermediate' });
        fireEvent.click(intermediateChip);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(expect.stringMatching(/skills=Intermediate/));
        });

        // Click Advanced skill chip to multi-select
        const advancedChip = screen.getByRole('button', { name: 'Advanced' });
        fireEvent.click(advancedChip);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(expect.stringMatching(/skills=Intermediate%2CAdvanced|skills=Intermediate,Advanced/));
        });
    });

    it('triggers refresh action and re-fetches published tournaments', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        const refreshBtn = screen.getByRole('button', { name: /refresh/i });
        expect(refreshBtn).toBeInTheDocument();

        fireEvent.click(refreshBtn);

        await waitFor(() => {
            expect(toast.success).toHaveBeenCalledWith('Tournaments refreshed!');
        });
    });

    it('opens clear & reset confirmation dialog and executes reset-seed call on confirm', async () => {
        currentAuthUser = {
            _id: 'user-admin-1',
            name: 'Admin Player',
            role: 'admin',
            avatarUrl: 'https://example.com/avatar.png'
        };

        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/tournaments/reset-seed') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        success: true,
                        message: 'Tournament system wiped and restarted successfully'
                    })
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ tournaments: mockTournaments })
            };
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        const clearBtn = screen.getByRole('button', { name: /clear & reset/i });
        expect(clearBtn).toBeInTheDocument();

        fireEvent.click(clearBtn);

        // Dialog should open
        await waitFor(() => {
            expect(screen.getByText('Reset tournament lists?')).toBeInTheDocument();
            expect(screen.getByText(/It can't be undone/)).toBeInTheDocument();
            expect(screen.queryByText(/collegiate tournament schedule/i)).not.toBeInTheDocument();
        });

        // Click confirm in dialog
        const confirmBtn = screen.getByRole('button', { name: /reset now/i });
        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/reset-seed', { method: 'POST' });
            expect(toast.success).toHaveBeenCalledWith('Tournament system wiped and restarted successfully');
        });
    });

    it('strictly hides tournament delete button from regular users and guests', async () => {
        currentAuthUser = {
            _id: 'user-player-1',
            name: 'Regular Player',
            role: 'user'
        };

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Delete buttons should NOT exist in the DOM for regular players
        const deleteButtons = screen.queryAllByLabelText(/Delete tournament/i);
        expect(deleteButtons).toHaveLength(0);
    });

    it('allows authenticated admin users to see delete button and permanently delete a tournament', async () => {
        currentAuthUser = {
            _id: 'admin-1',
            name: 'Club Admin',
            role: 'admin'
        };

        apiFetch.mockImplementation(async (url, opts) => {
            if (url === '/api/tournaments/t-1' && opts?.method === 'DELETE') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ message: 'Tournament deleted successfully.', _id: 't-1' })
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ tournaments: mockTournaments })
            };
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Admin should see delete button
        const deleteBtn = screen.getByLabelText('Delete tournament Mason Open Championships 2027');
        expect(deleteBtn).toBeInTheDocument();

        fireEvent.click(deleteBtn);

        // Delete confirmation dialog should open
        await waitFor(() => {
            expect(screen.getByText('Delete Tournament?')).toBeInTheDocument();
            expect(screen.getByText(/"Mason Open Championships 2027"/i)).toBeInTheDocument();
        });

        // Confirm deletion
        const confirmDeleteBtn = screen.getByRole('button', { name: /^Delete$/i });
        fireEvent.click(confirmDeleteBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/t-1', { method: 'DELETE' });
            expect(toast.success).toHaveBeenCalledWith('"Mason Open Championships 2027" deleted.');
        });
    });

    it('renders PageHeader with inclusive DMV subtitle and no artificial stat badges', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Clean PageHeader typography
        expect(screen.getByRole('heading', { level: 1, name: 'Tournaments' })).toBeInTheDocument();
        expect(screen.getByText(/Upcoming collegiate and open badminton events in the DMV area/i)).toBeInTheDocument();

        // Artificial AI-generated badge and stat counter cards are removed
        expect(screen.queryByText(/Mason Collegiate Circuit & DMV Open Hub/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Active Events/i)).not.toBeInTheDocument();
    });

    it('renders crisp View Details call-to-action button and opens detail modal on click', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        const viewDetailsButtons = screen.getAllByRole('button', { name: /view details/i });
        expect(viewDetailsButtons.length).toBeGreaterThan(0);

        fireEvent.click(viewDetailsButtons[0]);

        await waitFor(() => {
            expect(screen.getByRole('dialog')).toBeInTheDocument();
            expect(screen.getByText(/POST DETAILS/i)).toBeInTheDocument();
        });
    });

    it('renders shared EmptyState with Clear filters and Submit tournament actions when no tournaments exist', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ tournaments: [] })
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            const emptyState = screen.getByTestId('empty-state');
            expect(within(emptyState).getByText(/No tournaments match these filters/i)).toBeInTheDocument();
            expect(within(emptyState).getByRole('button', { name: /clear filters/i })).toBeInTheDocument();
            expect(within(emptyState).getByRole('button', { name: /submit tournament/i })).toBeInTheDocument();
        });
    });

    it('renders clean division and flight chips, fee chip, and crisp Register CTA button on tournament cards', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Fee chip
        expect(screen.getByText(/Fee: \$30/i)).toBeInTheDocument();

        // Division chip (MSO -> MS)
        expect(screen.getByText('MS')).toBeInTheDocument();

        // Register CTA button
        const registerButtons = screen.getAllByRole('link', { name: /register/i });
        expect(registerButtons.length).toBeGreaterThan(0);
        expect(registerButtons[0]).toHaveAttribute('href', 'https://masonbadminton.com/register');
    });

    it('allows admin to delete tournament directly from within the detail modal', async () => {
        currentAuthUser = {
            _id: 'admin-1',
            name: 'Club Admin',
            role: 'admin'
        };

        apiFetch.mockImplementation(async (url, opts) => {
            if (url === '/api/tournaments/t-1' && opts?.method === 'DELETE') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ message: 'Tournament deleted successfully.', _id: 't-1' })
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ tournaments: mockTournaments })
            };
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Open detail modal via View Details button
        const viewDetailsBtn = screen.getAllByRole('button', { name: /view details/i })[0];
        fireEvent.click(viewDetailsBtn);

        let dialog;
        await waitFor(() => {
            dialog = screen.getByRole('dialog');
            expect(dialog).toBeInTheDocument();
            expect(within(dialog).getByText('When')).toBeInTheDocument();
            expect(within(dialog).getByText('Where')).toBeInTheDocument();
            expect(within(dialog).getByText('Fees')).toBeInTheDocument();
            expect(within(dialog).getByText('Divisions')).toBeInTheDocument();
            expect(within(dialog).getByText('Registration')).toBeInTheDocument();
        });

        // Admin delete icon button in modal dialog header
        const deleteBtnInModal = within(dialog).getByLabelText('Delete tournament Mason Open Championships 2027');
        expect(deleteBtnInModal).toBeInTheDocument();

        fireEvent.click(deleteBtnInModal);

        // Delete confirmation dialog
        await waitFor(() => {
            expect(screen.getByText('Delete Tournament?')).toBeInTheDocument();
        });

        const confirmBtn = screen.getByRole('button', { name: /^Delete$/i });
        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/t-1', { method: 'DELETE' });
            expect(toast.success).toHaveBeenCalledWith('"Mason Open Championships 2027" deleted.');
        });
    });

    it('opens discovery submission dialog and submits pending tournament to API', async () => {
        apiFetch.mockImplementation(async (url, opts) => {
            if (url === '/api/scrape/submit-pending' && opts?.method === 'POST') {
                return {
                    ok: true,
                    status: 201,
                    json: async () => ({ message: 'Tournament submitted for admin approval!' })
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ tournaments: mockTournaments })
            };
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Click Submit tournament button in PageHeader
        const submitTournamentBtn = screen.getByRole('button', { name: /submit tournament/i });
        fireEvent.click(submitTournamentBtn);

        let submitDialog;
        await waitFor(() => {
            submitDialog = screen.getByRole('dialog');
            expect(within(submitDialog).getByText(/upcoming DMV or regional badminton tournament/i)).toBeInTheDocument();
            expect(within(submitDialog).queryByText(/upcoming collegiate or DMV/i)).not.toBeInTheDocument();
        });

        // Fill tournament name
        const nameInput = within(submitDialog).getByLabelText(/Tournament Name/i);
        fireEvent.change(nameInput, { target: { value: '2027 GMU Spring Invitational' } });

        // Submit form
        const submitBtn = within(submitDialog).getByRole('button', { name: /^Submit tournament$/i });
        fireEvent.click(submitBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/scrape/submit-pending', expect.objectContaining({
                method: 'POST'
            }));
            expect(toast.success).toHaveBeenCalledWith('Tournament submitted for admin approval!');
        });
    });

    it('supports keyboard shortcut to focus search input and renders keyboard hint', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Keyboard hint '/' is rendered when search is unfocused and empty
        expect(screen.getByText('/')).toBeInTheDocument();

        // Trigger global keydown for '/'
        fireEvent.keyDown(window, { key: '/' });

        const searchInput = screen.getByPlaceholderText(/Search tournaments, clubs, venues/i);
        expect(document.activeElement).toBe(searchInput);
    });

    it('strictly hides Clear & Reset section from regular users and renders it at the bottom below tournaments for admins', async () => {
        currentAuthUser = {
            _id: 'user-regular-1',
            name: 'Regular Player',
            role: 'user'
        };

        const { rerender } = render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Clear & Reset should not be visible for regular users
        expect(screen.queryByRole('button', { name: /clear & reset/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('region', { name: /reset tournament lists/i })).not.toBeInTheDocument();

        // Switch to admin
        currentAuthUser = {
            _id: 'user-admin-1',
            name: 'Admin Player',
            role: 'admin'
        };

        rerender(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        // Not in the page header beside Submit tournament
        const header = screen.getByRole('banner');
        expect(within(header).getByRole('button', { name: /submit tournament/i })).toBeInTheDocument();
        expect(within(header).queryByRole('button', { name: /clear & reset/i })).not.toBeInTheDocument();

        // In its own bottom section below the tournaments list
        const resetSection = screen.getByRole('region', { name: /reset tournament lists/i });
        expect(within(resetSection).getByRole('button', { name: /clear & reset/i })).toBeInTheDocument();
        const lastCard = screen.getByTestId('tournament-card-t-2');
        expect(lastCard.compareDocumentPosition(resetSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        // Also below the calendar view
        fireEvent.click(screen.getByRole('button', { name: /calendar view/i }));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: /next month/i })).toBeInTheDocument();
        });
        expect(
            screen.getByRole('button', { name: /next month/i }).compareDocumentPosition(resetSection) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
    });

    it('filters tournaments by division chip (Singles, Doubles, Mixed)', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
            expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        });

        // Click Singles chip - only Mason (MSO) matches
        const singlesChip = screen.getByRole('button', { name: 'Singles' });
        fireEvent.click(singlesChip);

        expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        expect(screen.queryByText('Capital Fall Invitational 2027')).not.toBeInTheDocument();

        // Click Mixed chip - Capital Fall (XDC) matches
        const mixedChip = screen.getByRole('button', { name: 'Mixed' });
        fireEvent.click(mixedChip);

        expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        expect(screen.queryByText('Mason Open Championships 2027')).not.toBeInTheDocument();

        // Click All Events chip restores all
        const allEventsChip = screen.getByRole('button', { name: 'All Events' });
        fireEvent.click(allEventsChip);

        expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
    });

    it('supports 1-click share tournament button with clipboard copy', async () => {
        Object.assign(navigator, {
            clipboard: {
                writeText: vi.fn().mockImplementation(() => Promise.resolve())
            }
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        const shareButtons = screen.getAllByRole('button', { name: /share tournament/i });
        expect(shareButtons.length).toBeGreaterThan(0);

        fireEvent.click(shareButtons[0]);

        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('/tournaments?t=t-1'));
        await waitFor(() => {
            expect(toast.success).toHaveBeenCalledWith('Tournament link copied to clipboard!');
        });
    });

    it('renders waitlist UI when tournament status is sold_out', async () => {
        const soldOutTournaments = [
            {
                ...mockTournaments[0],
                status: 'sold_out',
                waitlist: []
            }
        ];

        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ tournaments: soldOutTournaments })
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // "Join Waitlist" button should be rendered instead of standard RSVP button
        const joinWaitlistBtn = screen.getByRole('button', { name: /join waitlist/i });
        expect(joinWaitlistBtn).toBeInTheDocument();

        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
                message: 'Added to waitlist',
                waitlistPosition: 1,
                waitlistCount: 1
            })
        });

        fireEvent.click(joinWaitlistBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/t-1/waitlist', { method: 'POST' });
            expect(toast.success).toHaveBeenCalledWith('Added to waitlist');
            expect(screen.getByText(/Waitlisted #1/i)).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /leave waitlist/i })).toBeInTheDocument();
        });
    });    it('performs typo-tolerant fuzzy search using Fuse.js framework and verifies bracket viewer removal', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Open Detail Modal
        const viewDetailsBtn = screen.getAllByRole('button', { name: /view details/i })[0];
        fireEvent.click(viewDetailsBtn);

        // Bracket button is cleanly removed from the detail modal
        expect(screen.queryByRole('button', { name: /view draws & bracket/i })).not.toBeInTheDocument();

        // Close the detail modal
        const closeBtn = screen.getByRole('button', { name: /close dialog/i });
        fireEvent.click(closeBtn);

        // Perform typo-tolerant fuzzy search ("Champinship" typo -> matches "Mason Open Championships 2027")
        const searchInput = screen.getByPlaceholderText(/Search tournaments, clubs, venues/i);
        fireEvent.change(searchInput, { target: { value: 'Champinship' } });

        await waitFor(() => {
            expect(screen.getByTestId('search-results-count')).toBeInTheDocument();
            expect(screen.getByText(/Found 1 tournament matching/i)).toBeInTheDocument();
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });
    });

    it('handles real-time socket events: tournamentApproved, tournamentDeleted, and tournament:rsvpUpdated', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
            expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        });

        // 1. tournament:rsvpUpdated event updates feed in real time
        expect(socketHandlers['tournament:rsvpUpdated']).toBeDefined();
        act(() => {
            socketHandlers['tournament:rsvpUpdated']({
                tournamentId: 't-1',
                rsvpCount: 42,
                attendees: [{ _id: 'u-99', name: 'New Attendee', avatarUrl: '' }]
            });
        });

        await waitFor(() => {
            expect(screen.getByText(/42 attending/i)).toBeInTheDocument();
        });

        // 2. tournamentDeleted event removes tournament from feed in real time
        expect(socketHandlers['tournamentDeleted']).toBeDefined();
        act(() => {
            socketHandlers['tournamentDeleted']({ id: 't-2' });
        });

        await waitFor(() => {
            expect(screen.queryByText('Capital Fall Invitational 2027')).not.toBeInTheDocument();
        });

        // 3. tournamentApproved event triggers fetchTournaments refresh
        expect(socketHandlers['tournamentApproved']).toBeDefined();
        const callCountBefore = apiFetch.mock.calls.length;
        act(() => {
            socketHandlers['tournamentApproved']();
        });

        await waitFor(() => {
            expect(apiFetch.mock.calls.length).toBeGreaterThan(callCountBefore);
        });
    });

    it('defaults detail modal host subtitle to "Open Tournament" when host is omitted', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
                tournaments: [{
                    _id: 't-orphan',
                    tournamentName: 'Community Open Smash 2027',
                    eventLocation: 'Fairfax, VA',
                    startDate: '2027-12-01T00:00:00.000Z',
                    entryFee: '$20',
                    skillLevels: ['Open'],
                    divisions: [],
                    attendees: []
                }]
            })
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Community Open Smash 2027')).toBeInTheDocument();
        });

        const viewDetailsBtn = screen.getByRole('button', { name: /view details/i });
        fireEvent.click(viewDetailsBtn);

        await waitFor(() => {
            const dialog = screen.getByRole('dialog');
            expect(within(dialog).getByText('Open Tournament')).toBeInTheDocument();
            expect(within(dialog).queryByText('DMV Badminton Tournament')).not.toBeInTheDocument();
        });
    });

    it('renders cleanly for logged-out visitors without signed-in-only actions', async () => {
        currentAuthUser = null;

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        expect(screen.getByRole('heading', { level: 1, name: 'Tournaments' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /submit tournament/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /clear & reset/i })).not.toBeInTheDocument();

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
            expect(screen.getByText('Capital Fall Invitational 2027')).toBeInTheDocument();
        });

        expect(screen.queryByRole('button', { name: /rsvp i'm going/i })).not.toBeInTheDocument();
        expect(screen.queryAllByLabelText(/Delete tournament/i)).toHaveLength(0);

        // Public actions (View details, Register, Share, Calendar) remain accessible
        const viewDetailsBtn = screen.getAllByRole('button', { name: /view details/i })[0];
        fireEvent.click(viewDetailsBtn);

        await waitFor(() => {
            const dialog = screen.getByRole('dialog');
            expect(within(dialog).getByText('When')).toBeInTheDocument();
            expect(within(dialog).getByRole('link', { name: /register/i })).toBeInTheDocument();
        });
    });

    it('turns off "Upcoming Only" from both the quick-filter chip and Filters drawer switch', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments?upcoming=true');
        });

        apiFetch.mockClear();
        const upcomingChip = screen.getByRole('button', { name: 'Upcoming Only' });
        fireEvent.click(upcomingChip);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments');
        });

        // Toggle back on via chip
        apiFetch.mockClear();
        fireEvent.click(upcomingChip);
        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments?upcoming=true');
        });

        // Toggle off via Filters drawer switch
        fireEvent.click(screen.getByRole('button', { name: /^filters$/i }));
        const upcomingSwitch = await screen.findByLabelText(/upcoming events only/i);
        expect(upcomingSwitch).toBeChecked();

        apiFetch.mockClear();
        fireEvent.click(upcomingSwitch);

        await waitFor(() => {
            expect(upcomingSwitch).not.toBeChecked();
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments');
        });
    });

    it('shows Waitlisted instead of Going when RSVP on a full tournament places the user on the waitlist', async () => {
        apiFetch.mockImplementation(async (url, opts) => {
            if (url === '/api/tournaments/t-1/rsvp' && opts?.method === 'POST') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        message: 'Tournament is full. You have been added to the waitlist.',
                        isRsvped: false,
                        isWaitlisted: true,
                        waitlistPosition: 2,
                        rsvpCount: 2,
                    }),
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ tournaments: mockTournaments }),
            };
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Mason Open Championships 2027')).toBeInTheDocument();
        });

        // Open detail modal and click RSVP
        fireEvent.click(screen.getAllByRole('button', { name: /view details/i })[0]);
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: /^RSVP$/i }));

        await waitFor(() => {
            expect(within(dialog).getByText('Waitlisted #2')).toBeInTheDocument();
            expect(within(dialog).getByRole('button', { name: /leave waitlist/i })).toBeInTheDocument();
            expect(within(dialog).queryByRole('button', { name: /^Going$/i })).not.toBeInTheDocument();
        });

        // Close modal and verify the card also shows Waitlisted instead of Going
        fireEvent.click(within(dialog).getByRole('button', { name: /close dialog/i }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        const card = screen.getByTestId('tournament-card-t-1');
        expect(within(card).getByText('Waitlisted #2')).toBeInTheDocument();
        expect(within(card).getByRole('button', { name: /leave waitlist/i })).toBeInTheDocument();
        expect(within(card).queryByRole('button', { name: /remove rsvp/i })).not.toBeInTheDocument();
    });

    it('opens the matching tournament from a ?t= share link and keeps it closed after dismissing', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments?t=t-2']}>
                <Tournaments />
            </MemoryRouter>
        );

        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Capital Fall Invitational 2027')).toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole('button', { name: /close dialog/i }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    it('fetches and opens a tournament from ?highlight= when it is not in the initial list', async () => {
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/tournaments/t-promoted') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        tournament: {
                            _id: 't-promoted',
                            tournamentName: 'Promoted Waitlist Open 2027',
                            eventLocation: 'RAC Gym, Fairfax, VA',
                            startDate: '2027-09-12T00:00:00.000Z',
                            attendees: [],
                        },
                    }),
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ tournaments: mockTournaments }),
            };
        });

        render(
            <MemoryRouter initialEntries={['/tournaments?highlight=t-promoted']}>
                <Tournaments />
            </MemoryRouter>
        );

        const dialog = await screen.findByRole('dialog');
        expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/t-promoted');
        expect(within(dialog).getByText('Promoted Waitlist Open 2027')).toBeInTheDocument();
    });

    it('marks the local calendar date as today even when UTC has already rolled into tomorrow', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const isoSpy = vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2027-10-16T01:00:00.000Z');
        try {
            vi.setSystemTime(new Date(2027, 9, 15, 21, 0, 0));

            render(
                <MemoryRouter initialEntries={['/tournaments?view=calendar']}>
                    <Tournaments />
                </MemoryRouter>
            );

            await screen.findByRole('button', { name: /next month/i });

            const todayCell = screen.getByTestId('calendar-day-2027-10-15');
            const tomorrowCell = screen.getByTestId('calendar-day-2027-10-16');
            expect(todayCell).toHaveAttribute('aria-current', 'date');
            expect(tomorrowCell).not.toHaveAttribute('aria-current');
        } finally {
            isoSpy.mockRestore();
            vi.useRealTimers();
        }
    });

    it('omits external registration links when the stored address is not http or https', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
                tournaments: [
                    {
                        ...mockTournaments[0],
                        _id: 't-nonhttp',
                        tournamentName: 'Non-HTTP Link Open 2027',
                        registrationUrl: 'ftp://example.com/register',
                    },
                ],
            }),
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await screen.findByText('Non-HTTP Link Open 2027');
        expect(screen.queryByRole('link', { name: /register/i })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /view details/i }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).queryByRole('link', { name: /register/i })).not.toBeInTheDocument();
        expect(within(dialog).getByRole('button', { name: /^Close$/i })).toBeInTheDocument();
    });

    it('renders calendar day cells as keyboard-accessible buttons with date labels', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            vi.setSystemTime(new Date(2027, 9, 10, 12, 0, 0));

            render(
                <MemoryRouter initialEntries={['/tournaments?view=calendar']}>
                    <Tournaments />
                </MemoryRouter>
            );

            await screen.findByRole('button', { name: /next month/i });

            const eventDay = screen.getByTestId('calendar-day-2027-10-15');
            expect(eventDay.tagName).toBe('BUTTON');
            expect(eventDay).toHaveAttribute('aria-label', expect.stringMatching(/October 15, 2027.*1 tournament/i));

            fireEvent.click(eventDay);
            expect(await screen.findByRole('dialog')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('restores keyboard focus to the trigger button after closing the tournament detail dialog', async () => {
        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await screen.findByText('Mason Open Championships 2027');
        const viewDetailsBtn = screen.getAllByRole('button', { name: /view details/i })[0];
        viewDetailsBtn.focus();
        expect(document.activeElement).toBe(viewDetailsBtn);

        fireEvent.click(viewDetailsBtn);
        const dialog = await screen.findByRole('dialog');

        fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
        await waitFor(() => {
            expect(document.activeElement).toBe(viewDetailsBtn);
        });
    });

    it.each([
        ['network offline', () => ({ ok: false, status: 0, json: async () => ({ message: 'Network offline' }) })],
        ['503 server error', () => { const err = new Error('Service unavailable'); err.status = 503; throw err; }],
    ])('opens a shared tournament link on Retry after an initial %s failure', async (_label, failRequest) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        let failOnce = true;
        apiFetch.mockImplementation(async (url) => {
            if (failOnce) {
                return failRequest(url);
            }
            if (url === '/api/tournaments/t-retry') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        tournament: {
                            _id: 't-retry',
                            tournamentName: 'Retried Shared Open 2027',
                            eventLocation: 'RAC Gym, Fairfax, VA',
                            startDate: '2027-09-18T00:00:00.000Z',
                            attendees: [],
                        },
                    }),
                };
            }
            return { ok: true, status: 200, json: async () => ({ tournaments: mockTournaments }) };
        });

        try {
            render(
                <MemoryRouter initialEntries={['/tournaments?t=t-retry']}>
                    <Tournaments />
                </MemoryRouter>
            );

            const retryBtn = await screen.findByRole('button', { name: 'Retry' });
            expect(apiFetch).not.toHaveBeenCalledWith('/api/tournaments/t-retry');
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            failOnce = false;
            fireEvent.click(retryBtn);

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText('Retried Shared Open 2027')).toBeInTheDocument();
        } finally {
            errorSpy.mockRestore();
        }
    });

    it.each([400, 404])('marks a shared tournament link handled after a real %i so refreshing does not refetch it', async (status) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/tournaments/t-missing') {
                const err = new Error(`HTTP ${status}`);
                err.status = status;
                throw err;
            }
            return { ok: true, status: 200, json: async () => ({ tournaments: mockTournaments }) };
        });

        try {
            render(
                <MemoryRouter initialEntries={['/tournaments?t=t-missing']}>
                    <Tournaments />
                </MemoryRouter>
            );

            await screen.findByText('Mason Open Championships 2027');
            await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/t-missing'));

            apiFetch.mockClear();
            toast.success.mockClear();
            fireEvent.click(screen.getByRole('button', { name: 'Refresh Tournaments' }));
            await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Tournaments refreshed!'));
            await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh Tournaments' })).toBeEnabled());
            expect(apiFetch).toHaveBeenCalledWith('/api/tournaments?upcoming=true');
            expect(apiFetch).not.toHaveBeenCalledWith('/api/tournaments/t-missing');
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('falls through unsafe candidate URLs to the first safe http/https URL in both card and details dialog', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
                tournaments: [
                    {
                        ...mockTournaments[0],
                        _id: 't-expired-source',
                        tournamentName: 'Fallback Source Open 2027',
                        linkStatus: 'expired',
                        fallbackRegistrationUrl: 'ftp://unsafe.example/old',
                        sourceUrl: 'https://hostclub.example.com/events',
                        registrationUrl: 'https://reg.example.com/expired',
                    },
                    {
                        ...mockTournaments[1],
                        _id: 't-expired-reg',
                        tournamentName: 'Fallback Registration Open 2027',
                        linkStatus: 'expired',
                        fallbackRegistrationUrl: 'ftp://unsafe.example/old',
                        sourceUrl: 'mailto:host@example.com',
                        registrationUrl: 'https://reg.example.com/fallback',
                    },
                ],
            }),
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await screen.findByText('Fallback Source Open 2027');

        // 1. Unsafe fallbackRegistrationUrl -> falls through to safe sourceUrl
        const sourceCard = screen.getByTestId('tournament-card-t-expired-source');
        const sourceCardLink = within(sourceCard).getByRole('link');
        expect(sourceCardLink).toHaveTextContent('Visit host club');
        expect(sourceCardLink).toHaveAttribute('href', 'https://hostclub.example.com/events');

        fireEvent.click(within(sourceCard).getByRole('button', { name: /view details/i }));
        let dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByRole('link', { name: /visit host club/i })).toHaveAttribute(
            'href',
            'https://hostclub.example.com/events'
        );
        fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        // 2. Unsafe fallbackRegistrationUrl and unsafe sourceUrl -> falls through to safe registrationUrl
        const regCard = screen.getByTestId('tournament-card-t-expired-reg');
        const regCardLink = within(regCard).getByRole('link');
        expect(regCardLink).toHaveTextContent('Visit host club');
        expect(regCardLink).toHaveAttribute('href', 'https://reg.example.com/fallback');

        fireEvent.click(within(regCard).getByRole('button', { name: /view details/i }));
        dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByRole('link', { name: /visit host club/i })).toHaveAttribute(
            'href',
            'https://reg.example.com/fallback'
        );
    });

    it('filters flyer images through toSafeImageSrc in cards and detail dialog', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
                tournaments: [
                    {
                        ...mockTournaments[0],
                        _id: 't-svg-flyer',
                        tournamentName: 'Unsafe Flyer Open 2027',
                        flyerImageUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
                    },
                    {
                        ...mockTournaments[1],
                        _id: 't-fallback-banner',
                        tournamentName: 'Safe Banner Open 2027',
                        flyerImageUrl: 'ftp://example.com/bad.png',
                        bannerUrl: 'data:image/png;base64,iVBORw0KGgo=',
                    },
                ],
            }),
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await screen.findByText('Unsafe Flyer Open 2027');

        const unsafeCard = screen.getByTestId('tournament-card-t-svg-flyer');
        expect(within(unsafeCard).queryByRole('img')).not.toBeInTheDocument();

        fireEvent.click(within(unsafeCard).getByRole('button', { name: /view details/i }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).queryByAltText(/Unsafe Flyer Open 2027 flyer/i)).not.toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        const safeCard = screen.getByTestId('tournament-card-t-fallback-banner');
        expect(within(safeCard).getByAltText(/Safe Banner Open 2027 flyer/i)).toHaveAttribute(
            'src',
            'data:image/png;base64,iVBORw0KGgo='
        );
    });

    it('shows Schedule TBD instead of Registration Open when registrationUrl is not a usable link', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({
                tournaments: [
                    {
                        ...mockTournaments[0],
                        _id: 't-tbd-reg',
                        tournamentName: 'Unusable Link Open 2027',
                        registrationUrl: 'TBD',
                    },
                ],
            }),
        });

        render(
            <MemoryRouter initialEntries={['/tournaments']}>
                <Tournaments />
            </MemoryRouter>
        );

        await screen.findByText('Unusable Link Open 2027');
        const card = screen.getByTestId('tournament-card-t-tbd-reg');
        expect(within(card).getByText('Schedule TBD')).toBeInTheDocument();
        expect(within(card).queryByText('Registration Open')).not.toBeInTheDocument();
    });

    it.each([
        ['network offline', () => ({ ok: false, status: 0, json: async () => ({ message: 'Network offline' }) })],
        ['503 server error', () => { const err = new Error('Service unavailable'); err.status = 503; throw err; }],
    ])('shows an error with Retry when the list loads but the shared tournament link fails (%s)', async (_label, failLinked) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        let shouldFail = true;
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/tournaments/t-linked-retry') {
                if (shouldFail) return failLinked();
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        tournament: {
                            _id: 't-linked-retry',
                            tournamentName: 'Recovered Shared Open 2027',
                            eventLocation: 'RAC Gym, Fairfax, VA',
                            startDate: '2027-09-18T00:00:00.000Z',
                            attendees: [],
                        },
                    }),
                };
            }
            return { ok: true, status: 200, json: async () => ({ tournaments: mockTournaments }) };
        });

        try {
            render(
                <MemoryRouter initialEntries={['/tournaments?t=t-linked-retry']}>
                    <Tournaments />
                </MemoryRouter>
            );

            await screen.findByText('Mason Open Championships 2027');
            const alert = await screen.findByRole('alert');
            const retryBtn = within(alert).getByRole('button', { name: 'Retry' });

            shouldFail = false;
            fireEvent.click(retryBtn);

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText('Recovered Shared Open 2027')).toBeInTheDocument();
            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('marks a shared tournament link handled after an empty 200 body so refreshing does not refetch it', async () => {
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/tournaments/t-empty') {
                return { ok: true, status: 200, json: async () => ({}) };
            }
            return { ok: true, status: 200, json: async () => ({ tournaments: mockTournaments }) };
        });

        render(
            <MemoryRouter initialEntries={['/tournaments?t=t-empty']}>
                <Tournaments />
            </MemoryRouter>
        );

        await screen.findByText('Mason Open Championships 2027');
        await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/tournaments/t-empty'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        apiFetch.mockClear();
        toast.success.mockClear();
        fireEvent.click(screen.getByRole('button', { name: 'Refresh Tournaments' }));
        await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Tournaments refreshed!'));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh Tournaments' })).toBeEnabled());
        expect(apiFetch).not.toHaveBeenCalledWith('/api/tournaments/t-empty');
    });

    it('renders empty calendar days as non-buttons and omits aria-pressed on single-tournament days', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            vi.setSystemTime(new Date(2027, 9, 10, 12, 0, 0));
            apiFetch.mockResolvedValueOnce({
                ok: true,
                status: 200,
                json: async () => ({
                    tournaments: [
                        mockTournaments[0], // 2027-10-15 (single tournament)
                        { ...mockTournaments[1], _id: 't-multi-1', startDate: '2027-10-20T00:00:00.000Z' },
                        { ...mockTournaments[1], _id: 't-multi-2', tournamentName: 'Second Same-Day Open', startDate: '2027-10-20T00:00:00.000Z' },
                    ],
                }),
            });

            render(
                <MemoryRouter initialEntries={['/tournaments?view=calendar']}>
                    <Tournaments />
                </MemoryRouter>
            );

            await screen.findByRole('button', { name: /next month/i });

            const emptyDay = screen.getByTestId('calendar-day-2027-10-16');
            expect(emptyDay.tagName).not.toBe('BUTTON');
            expect(emptyDay).not.toHaveAttribute('role', 'button');
            expect(emptyDay).not.toHaveAttribute('aria-pressed');

            const singleEventDay = screen.getByTestId('calendar-day-2027-10-15');
            expect(singleEventDay.tagName).toBe('BUTTON');
            expect(singleEventDay).not.toHaveAttribute('aria-pressed');

            const multiEventDay = screen.getByTestId('calendar-day-2027-10-20');
            expect(multiEventDay.tagName).toBe('BUTTON');
            expect(multiEventDay).toHaveAttribute('aria-pressed', 'false');
            fireEvent.click(multiEventDay);
            expect(multiEventDay).toHaveAttribute('aria-pressed', 'true');
        } finally {
            vi.useRealTimers();
        }
    });
});
