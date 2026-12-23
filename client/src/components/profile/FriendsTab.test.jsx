import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import FriendsTab from './FriendsTab';
import apiFetch from '../../utils/api';
import { AuthContext } from '../../context/AuthContext';

vi.mock('../../utils/api', () => ({ default: vi.fn() }));
vi.mock('../FriendActionButton', () => ({
    default: ({ targetUserName, initialStatus }) => (
        <button type="button" data-status={initialStatus}>{`Add friend for ${targetUserName}`}</button>
    ),
}));

const me = { id: 'me1', name: 'Me' };
const alex = { _id: 'f1', name: 'Alex Rivera', profilePic: '', skillLevel: 'B Level', mutualFriendsCount: 3, friendshipStatus: 'friends' };
const sam = { _id: 'f2', name: 'Sam Lee', profilePic: '', skillLevel: 'C Level', mutualFriendsCount: 0, friendshipStatus: 'none' };

const ProfileProbe = () => {
    const { id } = useParams();
    return <div data-testid="profile-page">{`profile ${id}`}</div>;
};

const ok = (body) => Promise.resolve({ ok: true, json: async () => body });

const renderTab = ({ isOwnProfile = true, profileId = 'me1' } = {}) =>
    render(
        <AuthContext.Provider value={{ user: me }}>
            <MemoryRouter initialEntries={[`/profile/${profileId}`]}>
                <Routes>
                    <Route path="/profile/:id" element={<><FriendsTab profileId={profileId} isOwnProfile={isOwnProfile} /><ProfileProbe /></>} />
                    <Route path="/matchmaking" element={<div data-testid="players-page" />} />
                </Routes>
            </MemoryRouter>
        </AuthContext.Provider>
    );

describe('Friends tab', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        apiFetch.mockImplementation((url) => {
            if (url.startsWith('/api/friends/me1/list') || url.startsWith('/api/friends/other1/list')) return ok({ friends: [alex, sam], nextCursor: null });
            if (url === '/api/friends/me1') return ok({ friends: [], friendRequests: [{ _id: 'r1', name: 'Jordan Kim', skillLevel: 'D Level' }], sentFriendRequests: [] });
            if (url.startsWith('/api/matchmaking/discover')) return ok({ recommended: [] });
            return ok({});
        });
    });
    afterEach(() => vi.restoreAllMocks());

    it('opens a friend\'s profile from their photo and from their name', async () => {
        renderTab();
        const row = await screen.findByTestId('friend-row-f1');

        fireEvent.click(within(row).getByRole('link', { name: 'Alex Rivera' }));
        expect(await screen.findByText('profile f1')).toBeInTheDocument();

        const photoLink = within(screen.getByTestId('friend-row-f1')).getByRole('link', { name: "Alex Rivera's profile photo" });
        expect(photoLink).toHaveAttribute('href', '/profile/f1');
    });

    it('shows "N mutual friends" only when there are some, otherwise nothing under the name', async () => {
        renderTab();
        expect(await within(await screen.findByTestId('friend-row-f1')).findByText('3 mutual friends')).toBeInTheDocument();
        const sam = screen.getByTestId('friend-row-f2');
        expect(within(sam).queryByText(/mutual/)).not.toBeInTheDocument();
        expect(within(sam).queryByText('C Level')).not.toBeInTheDocument();
    });

    it('shows friends\' photos as large circles', async () => {
        renderTab();
        const row = await screen.findByTestId('friend-row-f1');
        const avatar = within(row).getByRole('link', { name: "Alex Rivera's profile photo" }).querySelector('.MuiAvatar-root');
        expect(avatar).toHaveClass('MuiAvatar-circular');
    });

    it('on your own profile, the "..." menu offers View profile, Message and Unfriend', async () => {
        const opened = vi.fn();
        window.addEventListener('openChatWithUser', opened);
        renderTab();

        fireEvent.click(await screen.findByRole('button', { name: 'More options for Alex Rivera' }));
        const menu = await screen.findByRole('menu');
        expect(within(menu).getByRole('menuitem', { name: 'View profile' })).toHaveAttribute('href', '/profile/f1');

        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Message' }));
        expect(opened).toHaveBeenCalledTimes(1);
        expect(opened.mock.calls[0][0].detail).toEqual({ _id: 'f1', name: 'Alex Rivera', avatarUrl: '' });
        window.removeEventListener('openChatWithUser', opened);
    });

    it('asks before unfriending, and does nothing if you cancel', async () => {
        renderTab();
        fireEvent.click(await screen.findByRole('button', { name: 'More options for Alex Rivera' }));
        fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Unfriend' }));

        const dialog = await screen.findByRole('dialog', { name: 'Remove Alex Rivera from your friends?' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(apiFetch).not.toHaveBeenCalledWith('/api/friends/remove', expect.anything());
        expect(screen.getByTestId('friend-row-f1')).toBeInTheDocument();
    });

    it('unfriends after you confirm and removes the row', async () => {
        renderTab();
        fireEvent.click(await screen.findByRole('button', { name: 'More options for Alex Rivera' }));
        fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Unfriend' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Unfriend' }));

        await waitFor(() => expect(screen.queryByTestId('friend-row-f1')).not.toBeInTheDocument());
        expect(apiFetch).toHaveBeenCalledWith('/api/friends/remove', expect.objectContaining({ method: 'POST', body: JSON.stringify({ friendId: 'f1' }) }));
    });

    it('has Friend requests and Find friends in the header on your own profile', async () => {
        renderTab();
        expect(await screen.findByRole('link', { name: 'Find friends' })).toHaveAttribute('href', '/matchmaking');

        fireEvent.click(screen.getByRole('button', { name: 'Friend requests' }));
        const req = await screen.findByTestId('friend-row-r1');
        expect(within(req).getByRole('link', { name: 'Jordan Kim' })).toHaveAttribute('href', '/profile/r1');
        expect(within(req).getByRole('button', { name: 'Add friend for Jordan Kim' })).toHaveAttribute('data-status', 'request_received');
    });

    it('on someone else\'s profile, each row shows Add friend in the action spot instead of the menu', async () => {
        renderTab({ isOwnProfile: false, profileId: 'other1' });
        const row = await screen.findByTestId('friend-row-f2');
        expect(within(row).getByRole('button', { name: 'Add friend for Sam Lee' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /More options/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Friend requests' })).not.toBeInTheDocument();
    });

    it('loads the next page when the server says there is one', async () => {
        let observed;
        vi.stubGlobal('IntersectionObserver', class {
            constructor(cb) { observed = cb; }
            observe() {}
            disconnect() {}
        });
        apiFetch.mockImplementation((url) => {
            if (url.includes('cursor=f2')) return ok({ friends: [{ ...alex, _id: 'f3', name: 'Casey Ng' }], nextCursor: null });
            if (url.startsWith('/api/friends/me1/list')) return ok({ friends: [alex, sam], nextCursor: 'f2' });
            return ok({ recommended: [] });
        });
        renderTab();
        await screen.findByTestId('friend-row-f2');

        await waitFor(() => expect(observed).toBeDefined());
        observed([{ isIntersecting: true }]);

        expect(await screen.findByTestId('friend-row-f3')).toBeInTheDocument();
        vi.unstubAllGlobals();
    });

    it('keeps All / Mutual / Recently Added sub-tabs and requests each tab from the server', async () => {
        renderTab({ isOwnProfile: false, profileId: 'other1' });
        await screen.findByTestId('friend-row-f1');

        expect(screen.getByRole('tab', { name: 'All Friends' })).toBeInTheDocument();
        const mutualTab = screen.getByRole('tab', { name: 'Mutual Friends' });
        const recentTab = screen.getByRole('tab', { name: 'Recently Added' });

        fireEvent.click(mutualTab);
        await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/api/friends/other1/list?tab=mutual')));

        fireEvent.click(recentTab);
        await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/api/friends/other1/list?tab=recent')));
    });

    it('links photo and name to the profile on People You May Know cards when friends list is empty', async () => {
        apiFetch.mockImplementation((url) => {
            if (url.startsWith('/api/friends/me1/list')) return ok({ friends: [], nextCursor: null });
            if (url.startsWith('/api/matchmaking/discover')) {
                return ok({ recommended: [{ _id: 'p9', name: 'Morgan Cho', profilePic: '', friendshipStatus: 'none' }] });
            }
            return ok({});
        });
        renderTab();
        const card = await screen.findByTestId('pymk-card-p9');
        expect(within(card).getByRole('link', { name: "Morgan Cho's profile photo" })).toHaveAttribute('href', '/profile/p9');
        expect(within(card).getByRole('link', { name: 'Morgan Cho' })).toHaveAttribute('href', '/profile/p9');
        expect(within(card).getByRole('button', { name: 'Add friend for Morgan Cho' })).toBeInTheDocument();
    });

    it('debounces friend search requests instead of fetching on every keystroke', async () => {
        renderTab();
        await screen.findByTestId('friend-row-f1');

        vi.useFakeTimers();
        try {
            apiFetch.mockClear();
            const searchInput = screen.getByLabelText('Search friends');

            fireEvent.change(searchInput, { target: { value: 'A' } });
            fireEvent.change(searchInput, { target: { value: 'Al' } });
            fireEvent.change(searchInput, { target: { value: 'Ale' } });
            fireEvent.change(searchInput, { target: { value: 'Alex' } });

            expect(apiFetch).not.toHaveBeenCalled();

            await act(async () => {
                await vi.advanceTimersByTimeAsync(260);
            });

            const listCalls = apiFetch.mock.calls.filter(([url]) => String(url).includes('/api/friends/me1/list'));
            expect(listCalls).toHaveLength(1);
            expect(listCalls[0][0]).toContain('search=Alex');
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows an alert and keeps the row when unfriending fails', async () => {
        const defaultImpl = apiFetch.getMockImplementation();
        apiFetch.mockImplementation((url, opts) => {
            if (url === '/api/friends/remove') {
                return Promise.reject(new Error('Could not reach server'));
            }
            return defaultImpl(url, opts);
        });

        renderTab();
        fireEvent.click(await screen.findByRole('button', { name: 'More options for Alex Rivera' }));
        fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Unfriend' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Unfriend' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/Could not remove friend/i);
        expect(screen.getByTestId('friend-row-f1')).toBeInTheDocument();
    });

    it('updates and invalidates cached ["profile", id] when unfriending from the friends list', async () => {
        const qc = new QueryClient({
            defaultOptions: { queries: { retry: false, staleTime: 1000 * 60 * 5 } },
        });
        qc.setQueryData(['profile', 'f1'], { _id: 'f1', name: 'Alex Rivera', friendshipStatus: 'friends', friends: ['me1'] });
        qc.setQueryData(['profile', 'me1'], { _id: 'me1', name: 'Me', friends: ['f1', 'f2'] });

        render(
            <QueryClientProvider client={qc}>
                <AuthContext.Provider value={{ user: me }}>
                    <MemoryRouter initialEntries={['/profile/me1']}>
                        <Routes>
                            <Route path="/profile/:id" element={<FriendsTab profileId="me1" isOwnProfile />} />
                        </Routes>
                    </MemoryRouter>
                </AuthContext.Provider>
            </QueryClientProvider>
        );

        fireEvent.click(await screen.findByRole('button', { name: 'More options for Alex Rivera' }));
        fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Unfriend' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Unfriend' }));

        await waitFor(() => expect(screen.queryByTestId('friend-row-f1')).not.toBeInTheDocument());
        expect(qc.getQueryData(['profile', 'f1'])?.friendshipStatus).toBe('none');
        expect(qc.getQueryState(['profile', 'f1'])?.isInvalidated).toBe(true);
        expect(qc.getQueryData(['profile', 'me1'])?.friends).toEqual(['f2']);
    });

    it('has a Mutual Friends list on other profiles only, and says when it is empty', async () => {
        const { unmount } = renderTab();
        await screen.findByTestId('friend-row-f1');
        expect(screen.queryByRole('tab', { name: 'Mutual Friends' })).not.toBeInTheDocument();
        unmount();

        apiFetch.mockImplementation(() => ok({ friends: [], nextCursor: null }));
        renderTab({ isOwnProfile: false, profileId: 'other1' });
        fireEvent.click(screen.getByRole('tab', { name: 'Mutual Friends' }));
        expect(await screen.findByText('No friends in common yet')).toBeInTheDocument();
    });

    it('says when the list could not be loaded, and tries again', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const working = apiFetch.getMockImplementation();
        apiFetch.mockImplementation((url) => (url.includes('/list') ? Promise.resolve({ ok: false, status: 500 }) : working(url)));
        renderTab();
        expect(await screen.findByText("Couldn't load friends.")).toBeInTheDocument();
        expect(screen.queryByText('No friends yet')).not.toBeInTheDocument();

        apiFetch.mockImplementation(working);
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByTestId('friend-row-f1')).toBeInTheDocument();
    });

    it('does not flash "No friends yet" while clearing a search that returned no matches', async () => {
        apiFetch.mockImplementation((url) => {
            if (url.includes('search=zzzz')) return ok({ friends: [], nextCursor: null });
            if (url.startsWith('/api/friends/me1/list')) return ok({ friends: [alex, sam], nextCursor: null });
            if (url.startsWith('/api/matchmaking/discover')) return ok({ recommended: [] });
            return ok({});
        });

        renderTab();
        await screen.findByTestId('friend-row-f1');

        vi.useFakeTimers();
        try {
            const searchInput = screen.getByLabelText('Search friends');
            fireEvent.change(searchInput, { target: { value: 'zzzz' } });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(260);
            });
            expect(screen.getByText('No matching friends.')).toBeInTheDocument();

            // Clear the box: before the debounce fires, empty state must still reflect the debounced search.
            fireEvent.change(searchInput, { target: { value: '' } });
            expect(screen.queryByText('No friends yet')).not.toBeInTheDocument();
            expect(screen.getByText('No matching friends.')).toBeInTheDocument();

            await act(async () => {
                await vi.advanceTimersByTimeAsync(260);
            });
            expect(screen.getByTestId('friend-row-f1')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });
});
