// client/src/pages/Dashboard.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import Dashboard from './Dashboard';
import { byDay, clock, dayName, nowAndNext } from '../components/home/courtTimes';
import { BrowserRouter } from 'react-router-dom';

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

describe('Home page', () => {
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
                            timestamp: new Date().toISOString()
                        }
                    ]
                };
            }
            return { ok: false };
        });
    });

    const open = (props) => render(<BrowserRouter><Dashboard {...props} /></BrowserRouter>);
    const reply = (body) => ({ ok: true, json: async () => body });
    const update = { _id: 'ann-1', content: 'Racquet restringing clinic this Friday at RAC!', authorName: 'Coach Alan', timestamp: '2026-12-01T17:00:00.000Z' };

    it('greets the member and shows the court', async () => {
        open();
        expect(screen.getByRole('heading', { level: 1, name: 'Hi, Patriot' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Court status' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /Check Mason Recreation/i })).toBeInTheDocument();
        await screen.findByText(/Racquet restringing/);
    });

    it('shows when a club update was posted', async () => {
        apiFetch.mockImplementation(async (url) => (url === '/api/announcements' ? reply([update]) : { ok: false }));
        open();
        expect(await screen.findByText(/Coach Alan · Dec 1/)).toBeInTheDocument();
    });

    it('says when club updates could not load, and tries again', async () => {
        apiFetch.mockResolvedValue({ ok: false, status: 0, json: async () => ({}) });
        open();
        const retry = await screen.findByRole('button', { name: 'Try again' });
        apiFetch.mockImplementation(async (url) => (url === '/api/announcements' ? reply([update]) : { ok: false }));
        fireEvent.click(retry);
        expect(await screen.findByText(/Racquet restringing/)).toBeInTheDocument();
    });

    it('lets an admin post, and keeps the text when it fails', async () => {
        open();
        await screen.findByText(/Racquet restringing/);
        fireEvent.click(screen.getByRole('button', { name: 'Post update' }));
        const box = screen.getByLabelText('Club update');
        fireEvent.change(box, { target: { value: 'New hours on Saturday' } });
        apiFetch.mockRejectedValueOnce(new Error('Not now'));
        fireEvent.click(screen.getByRole('button', { name: 'Post to everyone' }));
        expect(await screen.findByText('Not now')).toBeInTheDocument();
        expect(box).toHaveValue('New hours on Saturday');
        apiFetch.mockResolvedValueOnce(reply({ _id: 'ann-2', content: 'New hours on Saturday', authorName: 'Ada' }));
        fireEvent.click(screen.getByRole('button', { name: 'Post to everyone' }));
        await waitFor(() => expect(screen.queryByLabelText('Club update')).not.toBeInTheDocument());
        expect(screen.getByText('New hours on Saturday')).toBeInTheDocument();
    });

    it('hides posting when an admin looks at the page as a member', async () => {
        open({ viewAs: { name: 'Sam Lee' } });
        await screen.findByText(/Racquet restringing/);
        expect(screen.getByRole('heading', { name: 'Hi, Sam' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Post update' })).not.toBeInTheDocument();
    });

    it('lists the next tournaments on the day they were saved for, and leaves out old ones', async () => {
        apiFetch.mockImplementation(async (url) => reply(url === '/api/announcements' ? [] : { tournaments: [
            { _id: 't1', tournamentName: 'Spring Open', startDate: '2099-04-04T00:00:00.000Z', status: 'active' },
            { _id: 't2', tournamentName: 'Old Open', startDate: '2020-04-04T00:00:00.000Z', status: 'active' },
        ] }));
        open();
        expect(await screen.findByText('Spring Open')).toBeInTheDocument();
        expect(screen.getByText('Sat, Apr 4, 2099')).toBeInTheDocument();
        expect(screen.queryByText('Old Open')).not.toBeInTheDocument();
    });

    it('includes the year on upcoming tournaments only when it differs from the current local year', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
            apiFetch.mockImplementation(async (url) => reply(url === '/api/announcements' ? [] : { tournaments: [
                { _id: 't1', tournamentName: 'Fall Classic', startDate: '2026-10-10T00:00:00.000Z', eventLocation: 'RAC Gym', status: 'active' },
                { _id: 't2', tournamentName: 'Next Year Open', startDate: '2027-03-20T00:00:00.000Z', eventLocation: 'Fairfax, VA', status: 'active' },
            ] }));
            open();
            expect(await screen.findByText('Fall Classic')).toBeInTheDocument();
            expect(screen.getByText('Sat, Oct 10 · RAC Gym')).toBeInTheDocument();
            expect(screen.getByText('Sat, Mar 20, 2027 · Fairfax, VA')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows the Fairfax date and labels court times in ET', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            // 2027-01-20T00:30:00Z is Tue Jan 19 at 7:30 PM EST in Fairfax (already Jan 20 in UTC).
            vi.setSystemTime(Date.parse('2027-01-20T00:30:00Z'));
            apiFetch.mockImplementation(async (url) => reply(url === '/api/announcements' ? [] : { tournaments: [] }));
            open();
            expect(screen.getByText('Tuesday, January 19')).toBeInTheDocument();
            expect(screen.getByText(/Next: Drop-in badminton, tomorrow at 3:00\s*PM ET/)).toBeInTheDocument();
            expect(screen.getByText(/Times are ET and can change\./)).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('court times', () => {
    const at = (day, hour) => new Date(2026, 11, day, hour).getTime();
    const slot = (day, start, end, status) => ({ startTime: at(day, start), endTime: at(day, end), status, eventName: status });
    const slots = [slot(8, 7, 11, 'OPEN_REC'), slot(8, 16, 18, 'DEDICATED'), slot(8, 20, 23, 'OPEN_REC'), slot(9, 7, 17, 'OPEN_REC'), slot(10, 19, 21, 'CLUB_ONLY')];

    it('are grouped by day', () => {
        expect(byDay(slots, at(8, 6)).map((d) => [d.day, d.slots.length])).toEqual([['Today', 3], ['Tomorrow', 1], ['Thu, Dec 10', 1]]);
    });

    it('put badminton before open hours', () => {
        expect(nowAndNext(slots, at(8, 8))).toEqual({ active: slots[0], next: slots[1] });
        expect(nowAndNext(slots, at(8, 18))).toEqual({ active: undefined, next: slots[4] });
        expect(nowAndNext(slots.slice(0, 1), at(8, 6))).toEqual({ active: undefined, next: slots[0] });
    });

    it('format times and day boundaries in Fairfax Eastern time', () => {
        const afternoonEt = Date.parse('2027-01-19T20:00:00Z'); // Tue Jan 19, 3:00 PM EST
        const eveningEt = Date.parse('2027-01-20T00:00:00Z');   // Tue Jan 19, 7:00 PM EST (Jan 20 UTC)
        expect(clock(afternoonEt)).toMatch(/^3:00\s*PM$/);
        expect(clock(eveningEt)).toMatch(/^7:00\s*PM$/);
        expect(dayName(eveningEt, afternoonEt)).toBe('Today');
    });
});
