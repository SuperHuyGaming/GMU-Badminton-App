import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import FloatingChatDock from './FloatingChatDock';
import { AuthContext } from '../context/AuthContext';
import apiFetch from '../utils/api';

vi.mock('../utils/api', () => ({
    default: vi.fn()
}));
vi.mock('../utils/imageUtils', () => ({
    compressImage: vi.fn(async (file) => file)
}));

const mockSocketListeners = {};
vi.mock('../utils/socket', () => ({
    default: {
        emit: vi.fn(),
        on: vi.fn((event, handler) => {
            mockSocketListeners[event] = handler;
        }),
        off: vi.fn((event) => {
            delete mockSocketListeners[event];
        })
    }
}));

const mockUser = {
    _id: 'user-self-1',
    name: 'Current Player',
    email: 'player@gmu.edu',
    avatarUrl: 'https://example.com/avatar.png'
};

const friend = { _id: 'user-friend-1', name: 'Alex Chen', avatarUrl: '' };
const user = (n) => ({ _id: `u${n}`, name: `Player ${n}`, avatarUrl: '' });

const setMobileViewport = (isMobile) => {
    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: vi.fn().mockImplementation((query) => ({
            matches: isMobile && (query.includes('max-width') || query.includes('599.95px')),
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn()
        }))
    });
};

const LocationProbe = () => {
    const loc = useLocation();
    return <div data-testid="location">{`${loc.pathname}${loc.search}`}</div>;
};

const renderDock = (authUser = mockUser) => render(
    <AuthContext.Provider value={{ user: authUser, token: 'mock-token' }}>
        <MemoryRouter initialEntries={['/community']}>
            <Routes>
                <Route path="*" element={<><FloatingChatDock /><LocationProbe /></>} />
            </Routes>
        </MemoryRouter>
    </AuthContext.Provider>
);

const openChat = (u) => {
    act(() => {
        window.dispatchEvent(new CustomEvent('openChatWithUser', { detail: u }));
    });
};

const windowsOpen = () => screen.queryAllByTestId('floating-chat-window');
const readCalls = () => apiFetch.mock.calls.filter(([url, o]) => url.startsWith('/api/messages/read/') && o?.method === 'PUT');

let recent;
let postResponse;
let members;

beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockSocketListeners).forEach(key => delete mockSocketListeners[key]);
    Element.prototype.scrollIntoView = vi.fn();
    setMobileViewport(false);
    recent = [];
    postResponse = null;
    members = [];
    apiFetch.mockImplementation(async (url, opts) => {
        if (url.includes('/api/messages/recent/')) return { ok: true, json: async () => JSON.parse(JSON.stringify(recent)) };
        if (url.includes('/api/messages/read/')) return { ok: true, json: async () => ({}) };
        if (url === '/api/messages' && opts?.method === 'POST') return postResponse();
        if (url.includes('/api/forum/members')) return { ok: true, json: async () => ({ users: members }) };
        if (url.includes('/api/messages/user-self-1/user-friend-1')) {
            return {
                ok: true,
                json: async () => [{
                    _id: 'msg-1',
                    sender: { _id: 'user-friend-1', name: 'Alex Chen' },
                    receiver: { _id: 'user-self-1' },
                    content: 'Hey, are we playing doubles at RAC?',
                    createdAt: new Date().toISOString()
                }]
            };
        }
        if (url.includes('/api/messages/')) return { ok: true, json: async () => [] };
        return { ok: true, json: async () => ({}) };
    });
});

describe('FloatingChatDock: no launcher, chats open from the top-bar list', () => {
    it('shows no big round launcher button and no window until a chat is opened', async () => {
        renderDock();
        await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/messages/recent/user-self-1'));
        expect(screen.queryByTestId('floating-chat-launcher')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /open messenger chat/i })).not.toBeInTheDocument();
        expect(windowsOpen()).toHaveLength(0);
    });

    it('renders nothing for a signed-out visitor', () => {
        renderDock(null);
        expect(windowsOpen()).toHaveLength(0);
    });

    it('opens a small window for exactly the one person asked for, with their messages', async () => {
        renderDock();
        openChat(friend);
        await waitFor(() => expect(windowsOpen()).toHaveLength(1));
        expect(screen.getByTestId('floating-chat-popup-user-friend-1')).toBeInTheDocument();
        expect(await screen.findByText('Hey, are we playing doubles at RAC?')).toBeInTheDocument();
        expect(screen.getByTestId('location')).toHaveTextContent('/community');
    });

    it('sends a message from the window', async () => {
        postResponse = () => ({
            ok: true,
            json: async () => ({
                _id: 'msg-new-1',
                content: 'Hey Alex!',
                sender: { _id: 'user-self-1', name: 'Current Player' },
                receiver: { _id: 'user-friend-1' },
                createdAt: new Date().toISOString()
            })
        });
        renderDock();
        openChat(friend);
        await waitFor(() => expect(screen.getByPlaceholderText('Aa')).not.toBeDisabled());

        fireEvent.change(screen.getByPlaceholderText('Aa'), { target: { value: 'Hey Alex!' } });
        fireEvent.click(screen.getByRole('button', { name: /send message/i }));

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith('/api/messages', expect.objectContaining({ method: 'POST' }));
            expect(screen.getByText('Hey Alex!')).toBeInTheDocument();
        });
    });
});

describe('FloatingChatDock: minimize (-), close (x) and bubbles', () => {
    it('minimize turns the window into a round bubble; clicking the bubble reopens only that chat', async () => {
        renderDock();
        openChat(user(1));
        openChat(user(2));
        await waitFor(() => expect(windowsOpen()).toHaveLength(2));

        const popup1 = screen.getByTestId('floating-chat-popup-u1');
        fireEvent.click(within(popup1).getByRole('button', { name: /minimize chat window/i }));

        await waitFor(() => expect(screen.queryByTestId('floating-chat-popup-u1')).not.toBeInTheDocument());
        expect(screen.getByTestId('floating-chat-bubble-u1')).toBeInTheDocument();
        expect(windowsOpen()).toHaveLength(1);

        fireEvent.click(screen.getByTestId('floating-chat-bubble-u1'));
        await waitFor(() => expect(screen.getByTestId('floating-chat-popup-u1')).toBeInTheDocument());
        expect(screen.queryByTestId('floating-chat-bubble-u1')).not.toBeInTheDocument();
        expect(windowsOpen()).toHaveLength(2);
    });

    it('close removes the chat completely, with no bubble left behind', async () => {
        renderDock();
        openChat(user(1));
        await waitFor(() => expect(windowsOpen()).toHaveLength(1));

        fireEvent.click(screen.getByRole('button', { name: /close chat window/i }));

        await waitFor(() => expect(windowsOpen()).toHaveLength(0));
        expect(screen.queryByTestId('floating-chat-bubble-u1')).not.toBeInTheDocument();
    });

    it('keeps at most 2 windows: a third minimizes the oldest into a bubble', async () => {
        renderDock();
        openChat(user(1));
        openChat(user(2));
        openChat(user(3));
        await waitFor(() => expect(screen.getByTestId('floating-chat-popup-u3')).toBeInTheDocument());

        expect(windowsOpen()).toHaveLength(2);
        expect(screen.queryByTestId('floating-chat-popup-u1')).not.toBeInTheDocument();
        expect(screen.getByTestId('floating-chat-bubble-u1')).toBeInTheDocument();
    });

    it("a bubble's x removes it completely", async () => {
        renderDock();
        openChat(user(1));
        await waitFor(() => expect(windowsOpen()).toHaveLength(1));
        fireEvent.click(screen.getByRole('button', { name: /minimize chat window/i }));
        await waitFor(() => expect(screen.getByTestId('floating-chat-bubble-u1')).toBeInTheDocument());

        fireEvent.click(screen.getByTestId('dismiss-chat-bubble-u1'));

        expect(screen.queryByTestId('floating-chat-bubble-u1')).not.toBeInTheDocument();
        expect(windowsOpen()).toHaveLength(0);
    });

    it('keeps at most 5 bubbles', async () => {
        renderDock();
        for (let n = 1; n <= 7; n++) {
            openChat(user(n));
            await waitFor(() => expect(screen.getByTestId(`floating-chat-popup-u${n}`)).toBeInTheDocument());
            fireEvent.click(within(screen.getByTestId(`floating-chat-popup-u${n}`)).getByRole('button', { name: /minimize chat window/i }));
        }
        await waitFor(() => expect(screen.queryAllByTestId(/^floating-chat-bubble-/)).toHaveLength(5));
        expect(screen.queryByTestId('floating-chat-bubble-u1')).not.toBeInTheDocument();
        expect(screen.getByTestId('floating-chat-bubble-u7')).toBeInTheDocument();
    });

    it('a message from someone without an open window shows as a bubble with an unread count and their message', async () => {
        renderDock();
        await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/messages/recent/user-self-1'));

        act(() => {
            mockSocketListeners.privateMessage({
                _id: 'msg-live-1',
                sender: { _id: 'user-friend-1', name: 'Alex Chen' },
                receiver: { _id: 'user-self-1', name: 'Current Player' },
                content: 'You up for doubles?'
            });
        });

        const bubble = await screen.findByTestId('floating-chat-bubble-user-friend-1');
        expect(within(bubble).getByText('1')).toBeInTheDocument();
        expect(bubble).toHaveAccessibleDescription(/Alex Chen.*You up for doubles\?/);
        expect(readCalls()).toHaveLength(0);
    });

    it('never shows raw Cloudinary photo URLs in incoming minimized bubble previews', async () => {
        const photoUrl = 'https://res.cloudinary.com/demo/image/upload/v1/court.jpg';
        renderDock();
        await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/messages/recent/user-self-1'));

        act(() => {
            mockSocketListeners.privateMessage({
                _id: 'msg-live-photo',
                sender: { _id: 'user-friend-1', name: 'Alex Chen' },
                receiver: { _id: 'user-self-1', name: 'Current Player' },
                content: photoUrl
            });
        });

        const bubble = await screen.findByTestId('floating-chat-bubble-user-friend-1');
        expect(bubble).toHaveAccessibleDescription(/Alex Chen: Sent a photo/);
        expect(screen.queryByText(photoUrl)).not.toBeInTheDocument();
    });
});

describe('FloatingChatDock: new message window', () => {
    it('opens a "New message" window with a To: search; picking a person opens their chat', async () => {
        members = [
            { _id: 'user-member-1', name: 'Jordan Smith', skillLevel: 'B Level', profilePic: '' },
            { _id: 'user-member-2', name: 'Taylor Lee', skillLevel: 'C Level', profilePic: '' }
        ];
        renderDock();
        act(() => { window.dispatchEvent(new CustomEvent('openNewMessage')); });

        const composer = await screen.findByTestId('floating-chat-popup-new-message');
        expect(within(composer).getByText('New message')).toBeInTheDocument();
        await within(composer).findByRole('button', { name: /chat with jordan smith/i });

        fireEvent.change(within(composer).getByRole('combobox', { name: /to/i }), { target: { value: 'tay' } });
        await waitFor(() => expect(within(composer).queryByRole('button', { name: /chat with jordan smith/i })).not.toBeInTheDocument());

        fireEvent.click(within(composer).getByRole('button', { name: /chat with taylor lee/i }));

        await waitFor(() => expect(screen.getByTestId('floating-chat-popup-user-member-2')).toBeInTheDocument());
        expect(screen.queryByTestId('floating-chat-popup-new-message')).not.toBeInTheDocument();
        // The empty-chat hint appears once the conversation has loaded, which is slower on CI.
        expect(await screen.findByText('Say hi to Taylor Lee.')).toBeInTheDocument();
    });
});

describe('FloatingChatDock: phones', () => {
    it('opens the full Messages page for that person instead of a small window', async () => {
        setMobileViewport(true);
        renderDock();
        openChat(friend);

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages?userId=user-friend-1'));
        expect(windowsOpen()).toHaveLength(0);
    });

    it('treats 600-899px viewports (below md) as phone and never opens the desktop dock', async () => {
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            configurable: true,
            value: vi.fn().mockImplementation((query) => {
                const max = query.match(/max-width:\s*([\d.]+)px/);
                return {
                    matches: max ? 750 <= Number(max[1]) : false,
                    media: query,
                    onchange: null,
                    addListener: vi.fn(),
                    removeListener: vi.fn(),
                    addEventListener: vi.fn(),
                    removeEventListener: vi.fn(),
                    dispatchEvent: vi.fn()
                };
            })
        });
        renderDock();
        openChat(friend);

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages?userId=user-friend-1'));
        expect(windowsOpen()).toHaveLength(0);
    });
});

describe('FloatingChatDock: live messages and read receipts', () => {
    it('marks the conversation read once when its window opens', async () => {
        recent = [{ friend: { ...friend }, lastMessage: { _id: 'm0', content: 'yo' }, unreadCount: 1 }];
        renderDock();
        openChat(friend);
        await waitFor(() => expect(windowsOpen()).toHaveLength(1));
        await waitFor(() => expect(readCalls()).toHaveLength(1));
    });

    it('renders an incoming message once and marks it read once while the window is open', async () => {
        renderDock();
        openChat(friend);
        await waitFor(() => expect(readCalls()).toHaveLength(1));

        act(() => {
            mockSocketListeners.privateMessage({
                _id: 'msg-live-2',
                sender: { _id: 'user-friend-1', name: 'Alex Chen' },
                receiver: { _id: 'user-self-1', name: 'Current Player' },
                content: 'See you at RAC'
            });
        });

        await waitFor(() => expect(screen.getAllByText('See you at RAC')).toHaveLength(1));
        await waitFor(() => expect(readCalls()).toHaveLength(2));
    });

    it('does not duplicate my own message when the socket echo arrives before the POST response', async () => {
        let resolvePost;
        postResponse = () => new Promise((resolve) => { resolvePost = resolve; });
        renderDock();
        openChat(friend);
        await waitFor(() => expect(screen.getByPlaceholderText('Aa')).not.toBeDisabled());

        fireEvent.change(screen.getByPlaceholderText('Aa'), { target: { value: 'Ping' } });
        fireEvent.click(screen.getByRole('button', { name: /send message/i }));
        await waitFor(() => expect(screen.getAllByText('Ping')).toHaveLength(1));

        const saved = {
            _id: 'msg-saved-1',
            sender: { _id: 'user-self-1', name: 'Current Player' },
            receiver: { _id: 'user-friend-1', name: 'Alex Chen' },
            content: 'Ping'
        };
        act(() => { mockSocketListeners.privateMessage(saved); });
        expect(screen.getAllByText('Ping')).toHaveLength(1);
        await act(async () => { resolvePost({ ok: true, json: async () => saved }); });
        await waitFor(() => expect(screen.getAllByText('Ping')).toHaveLength(1));
    });
});

describe('FloatingChatDock: header menu', () => {
    it('the name in a window header opens a menu with View profile, which opens their profile page', async () => {
        renderDock();
        openChat(friend);
        await waitFor(() => expect(windowsOpen()).toHaveLength(1));

        fireEvent.click(screen.getByRole('button', { name: /options for alex chen/i }));
        fireEvent.click(await screen.findByRole('menuitem', { name: /view profile/i }));

        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/profile/user-friend-1'));
    });
});

describe('FloatingChatDock: photo upload, failed retry, and deleted accounts', () => {
    it('uploads a photo via /api/upload/image and sends the Cloudinary URL instead of [Image: ...]', async () => {
        const photoUrl = 'https://res.cloudinary.com/demo/image/upload/v1/court.jpg';
        const base = apiFetch.getMockImplementation();
        apiFetch.mockImplementation(async (url, opts) => {
            if (url === '/api/upload/image' && opts?.method === 'POST') {
                return { ok: true, json: async () => ({ imageUrl: photoUrl }) };
            }
            if (url === '/api/messages' && opts?.method === 'POST') {
                const body = JSON.parse(opts.body);
                return {
                    ok: true,
                    json: async () => ({
                        _id: 'msg-photo-1',
                        content: body.content,
                        isPhoto: true,
                        clientMessageId: body.clientMessageId,
                        sender: { _id: 'user-self-1', name: 'Current Player' },
                        receiver: { _id: 'user-friend-1' },
                        createdAt: new Date().toISOString(),
                    }),
                };
            }
            return base(url, opts);
        });

        const { container } = renderDock();
        openChat(friend);
        await waitFor(() => expect(screen.getByPlaceholderText('Aa')).not.toBeDisabled());

        const file = new File(['img'], 'court.jpg', { type: 'image/jpeg' });
        fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });

        await waitFor(() => {
            const uploadCall = apiFetch.mock.calls.find(([u]) => u === '/api/upload/image');
            expect(uploadCall).toBeDefined();
            expect(uploadCall[1].body.get('type')).toBe('postAttachment');
        });
        await waitFor(() => {
            const postCall = apiFetch.mock.calls.find(([u, o]) => u === '/api/messages' && o?.method === 'POST');
            expect(postCall).toBeDefined();
            expect(JSON.parse(postCall[1].body).content).toBe(photoUrl);
        });
        expect(screen.queryByText('[Image: court.jpg]')).not.toBeInTheDocument();
        expect(await screen.findByRole('button', { name: /view photo from you/i })).toBeInTheDocument();
    });

    it('keeps a failed message on screen with a retry button that resends with the same clientMessageId', async () => {
        const posted = [];
        let fail = true;
        postResponse = () => {
            const lastCall = apiFetch.mock.calls.filter(([u, o]) => u === '/api/messages' && o?.method === 'POST').at(-1);
            const body = JSON.parse(lastCall[1].body);
            posted.push(body);
            if (fail) return Promise.reject(new Error('Network down'));
            return Promise.resolve({
                ok: true,
                json: async () => ({
                    _id: 'msg-retried-1',
                    content: body.content,
                    clientMessageId: body.clientMessageId,
                    sender: { _id: 'user-self-1', name: 'Current Player' },
                    receiver: { _id: 'user-friend-1' },
                    createdAt: new Date().toISOString(),
                }),
            });
        };

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            renderDock();
            openChat(friend);
            await waitFor(() => expect(screen.getByPlaceholderText('Aa')).not.toBeDisabled());

            fireEvent.change(screen.getByPlaceholderText('Aa'), { target: { value: 'Try again later' } });
            fireEvent.click(screen.getByRole('button', { name: /send message/i }));

            const retryBtn = await screen.findByRole('button', { name: 'Not sent. Tap to retry' });
            expect(screen.getByText('Try again later')).toBeInTheDocument();

            fail = false;
            fireEvent.click(retryBtn);

            await waitFor(() => expect(screen.queryByRole('button', { name: 'Not sent. Tap to retry' })).not.toBeInTheDocument());
            expect(screen.getAllByText('Try again later')).toHaveLength(1);
            expect(posted).toHaveLength(2);
            expect(typeof posted[0].clientMessageId).toBe('string');
            expect(posted[1].clientMessageId).toBe(posted[0].clientMessageId);
        } finally {
            warnSpy.mockRestore();
        }
    });

    it('prevents writing to a deleted account even after minimizing and reopening', async () => {
        const deleted = { _id: 'gone-user', name: 'Unavailable user', avatarUrl: '', unavailable: true };
        renderDock();
        openChat(deleted);

        await waitFor(() => expect(screen.getByTestId('floating-chat-popup-gone-user')).toBeInTheDocument());
        expect(screen.getByText("This account is no longer available. You can't reply.")).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Aa')).not.toBeInTheDocument();

        // Minimize into a bubble and reopen: still unavailable
        fireEvent.click(screen.getByRole('button', { name: /minimize chat window/i }));
        fireEvent.click(await screen.findByTestId('floating-chat-bubble-gone-user'));

        await waitFor(() => expect(screen.getByTestId('floating-chat-popup-gone-user')).toBeInTheDocument());
        expect(screen.getByText("This account is no longer available. You can't reply.")).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Aa')).not.toBeInTheDocument();
    });
});
