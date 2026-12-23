import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import ChatsDropdown from './ChatsDropdown';
import apiFetch from '../../utils/api';

vi.mock('../../utils/api', () => ({ default: vi.fn() }));

const socketHandlers = {};
vi.mock('../../utils/socket', () => ({
    default: {
        on: vi.fn((event, handler) => { socketHandlers[event] = handler; }),
        off: vi.fn((event) => { delete socketHandlers[event]; }),
        emit: vi.fn(),
    },
}));

const minutesAgo = (n) => new Date(Date.now() - n * 60 * 1000).toISOString();

const conversations = [
    {
        friend: { _id: 'p1', name: 'Jordan Park', profilePic: '' },
        lastMessage: { _id: 'm1', content: 'Did you book court 2?', sender: { _id: 'me' }, createdAt: minutesAgo(1) },
        unreadCount: 0,
    },
    {
        friend: { _id: 'p2', name: 'Riley Chen', profilePic: '' },
        lastMessage: { _id: 'm2', content: 'See you at 7', sender: { _id: 'p2' }, createdAt: minutesAgo(90) },
        unreadCount: 2,
    },
];

const LocationProbe = () => <div data-testid="location">{useLocation().pathname}</div>;

const renderDropdown = (props = {}) => {
    const onClose = vi.fn();
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    render(
        <MemoryRouter initialEntries={['/community']}>
            <Routes>
                <Route
                    path="*"
                    element={(
                        <>
                            <ChatsDropdown anchorEl={anchor} open onClose={onClose} currentUserId="me" {...props} />
                            <LocationProbe />
                        </>
                    )}
                />
            </Routes>
        </MemoryRouter>
    );
    return { onClose };
};

it('shows my groups while the one-to-one chats are still loading', async () => {
    apiFetch.mockImplementation(() => new Promise(() => {}));
    const group = { _id: 'g1', name: 'Tuesday doubles', members: [], unread: 0, lastActivityAt: minutesAgo(5) };
    renderDropdown({ groups: [group] });
    expect(await screen.findByText('Tuesday doubles')).toBeInTheDocument();
});

describe('Chats dropdown (top-bar message icon)', () => {
    let opened;
    const onOpen = (e) => opened.push(e.detail);
    const onNew = () => opened.push('new-message');

    beforeEach(() => {
        vi.clearAllMocks();
        Object.keys(socketHandlers).forEach((k) => delete socketHandlers[k]);
        opened = [];
        window.addEventListener('openChatWithUser', onOpen);
        window.addEventListener('openNewMessage', onNew);
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/messages/recent/me') return { ok: true, json: async () => conversations };
            return { ok: true, json: async () => [] };
        });
    });

    afterEach(() => {
        window.removeEventListener('openChatWithUser', onOpen);
        window.removeEventListener('openNewMessage', onNew);
    });

    it('lists recent chats with a "You:" preview, the time, and unread ones marked', async () => {
        renderDropdown();
        expect(screen.getByRole('heading', { name: 'Chats' })).toBeInTheDocument();

        const jordan = await screen.findByRole('button', { name: /chat with jordan park/i });
        expect(within(jordan).getByText(/You: Did you book court 2\?/)).toBeInTheDocument();
        expect(within(jordan).getByText(/1m/)).toBeInTheDocument();
        expect(within(jordan).queryByLabelText('Unread')).not.toBeInTheDocument();

        const riley = screen.getByRole('button', { name: /chat with riley chen/i });
        expect(within(riley).getByText(/See you at 7/)).toBeInTheDocument();
        expect(within(riley).getByLabelText('Unread')).toBeInTheDocument();
    });

    it('filters by name as you type', async () => {
        renderDropdown();
        await screen.findByRole('button', { name: /chat with jordan park/i });

        fireEvent.change(screen.getByRole('textbox', { name: /search chats/i }), { target: { value: 'rile' } });

        await waitFor(() => expect(screen.queryByRole('button', { name: /chat with jordan park/i })).not.toBeInTheDocument());
        expect(screen.getByRole('button', { name: /chat with riley chen/i })).toBeInTheDocument();
    });

    it('the Unread chip shows only unread chats', async () => {
        renderDropdown();
        await screen.findByRole('button', { name: /chat with jordan park/i });

        fireEvent.click(screen.getByRole('button', { name: 'Unread' }));

        expect(screen.queryByRole('button', { name: /chat with jordan park/i })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /chat with riley chen/i })).toBeInTheDocument();
    });

    it('clicking a chat opens a small window for that one person and closes the list, without leaving the page', async () => {
        const { onClose } = renderDropdown();
        fireEvent.click(await screen.findByRole('button', { name: /chat with riley chen/i }));

        expect(opened).toEqual([expect.objectContaining({ _id: 'p2', name: 'Riley Chen' })]);
        expect(onClose).toHaveBeenCalled();
        expect(screen.getByTestId('location')).toHaveTextContent('/community');
    });

    it('the pencil starts a new message; expand and "See all in Messages" open the Messages page', async () => {
        const { onClose } = renderDropdown();
        await screen.findByRole('button', { name: /chat with jordan park/i });

        fireEvent.click(screen.getByRole('button', { name: 'New message' }));
        expect(opened).toEqual(['new-message']);
        expect(onClose).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Open Messages' }));
        expect(screen.getByTestId('location')).toHaveTextContent('/messages');

        fireEvent.click(screen.getByRole('button', { name: 'See all in Messages' }));
        expect(screen.getByTestId('location')).toHaveTextContent('/messages');
    });

    it('shows a green dot for people who are online', async () => {
        renderDropdown();
        await screen.findByRole('button', { name: /chat with jordan park/i });

        act(() => { socketHandlers.onlineUsersUpdate(['p2']); });

        expect(within(screen.getByRole('button', { name: /chat with riley chen/i })).getByLabelText('Online')).toBeInTheDocument();
        expect(within(screen.getByRole('button', { name: /chat with jordan park/i })).queryByLabelText('Online')).not.toBeInTheDocument();
    });

    it('says so when there are no chats yet', async () => {
        apiFetch.mockImplementation(async () => ({ ok: true, json: async () => [] }));
        renderDropdown();
        expect(await screen.findByText(/no chats yet/i)).toBeInTheDocument();
    });

    it('preserves unavailable: true for deleted accounts when opening a floating chat', async () => {
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/messages/recent/me') {
                return {
                    ok: true,
                    json: async () => [{
                        friend: { _id: 'gone-1', name: 'Unavailable user', profilePic: '', unavailable: true },
                        lastMessage: { _id: 'm9', content: 'Old text', sender: { _id: 'gone-1' }, createdAt: minutesAgo(10) },
                        unreadCount: 0,
                    }],
                };
            }
            return { ok: true, json: async () => [] };
        });

        renderDropdown();
        fireEvent.click(await screen.findByRole('button', { name: /chat with unavailable user/i }));
        expect(opened).toEqual([expect.objectContaining({ _id: 'gone-1', unavailable: true })]);
    });
});

describe('Chats dropdown: group chats (#374)', () => {
    const groups = [{
        _id: 'g1', name: 'Crew', admin: 'me', lastActivityAt: minutesAgo(30), unread: 1, muted: false,
        members: [{ user: { _id: 'me', name: 'Me' } }, { user: { _id: 'p1', name: 'Jordan Park' } }, { user: { _id: 'p2', name: 'Riley Chen' } }],
        lastMessage: { _id: 'gm1', group: 'g1', kind: 'text', content: 'Courts at 7?', sender: { _id: 'p1', name: 'Jordan Park' }, timestamp: minutesAgo(30) },
    }];
    let opened;
    const onGroup = (e) => opened.push(e.detail);

    beforeEach(() => {
        vi.clearAllMocks();
        opened = [];
        window.addEventListener('openGroupChat', onGroup);
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/messages/recent/me') return { ok: true, json: async () => conversations };
            if (url === '/api/groups') return { ok: true, json: async () => groups };
            return { ok: true, json: async () => [] };
        });
    });
    afterEach(() => window.removeEventListener('openGroupChat', onGroup));

    it('lists groups among the chats, newest first, and opens one in the dock', async () => {
        const { onClose } = renderDropdown();
        const crew = await screen.findByRole('button', { name: 'Group chat Crew, 1 unread' });
        await screen.findByRole('button', { name: /chat with jordan park/i });
        const order = screen.getAllByRole('button', { name: /chat with jordan park|group chat crew|chat with riley chen/i }).map((b) => b.getAttribute('aria-label') || b.textContent);
        expect(order.findIndex((n) => /crew/i.test(n))).toBe(1); // between the 1-minute and the 90-minute chats
        fireEvent.click(crew);
        expect(opened).toEqual([{ _id: 'g1', name: 'Crew' }]);
        expect(onClose).toHaveBeenCalled();
    });

    it('filters groups by name', async () => {
        renderDropdown();
        await screen.findByRole('button', { name: /group chat crew/i });
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'riley' } });
        await waitFor(() => expect(screen.queryByRole('button', { name: /group chat crew/i })).not.toBeInTheDocument());
    });
});
