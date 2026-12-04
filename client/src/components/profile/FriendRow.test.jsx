import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import FriendRow, { FriendRowMenu } from './FriendRow';

vi.mock('../FriendActionButton', () => ({
    default: ({ targetUserName, initialStatus }) => (
        <button type="button" data-status={initialStatus}>{`Add friend for ${targetUserName}`}</button>
    ),
}));

const ProfileDestination = () => {
    const { id } = useParams();
    return <div data-testid="profile-destination">{`profile ${id}`}</div>;
};

const renderRow = (ui) =>
    render(
        <MemoryRouter initialEntries={['/profile/me']}>
            <Routes>
                <Route path="/profile/me" element={ui} />
                <Route path="/profile/:id" element={<ProfileDestination />} />
            </Routes>
        </MemoryRouter>
    );

describe('FriendRow', () => {
    const person = {
        _id: 'u42',
        name: 'Taylor Park',
        profilePic: 'https://example.com/taylor.jpg',
        mutualFriendsCount: 4,
    };

    it('navigates to /profile/<id> when clicking the photo', async () => {
        renderRow(<FriendRow person={person} />);
        fireEvent.click(screen.getByRole('link', { name: "Taylor Park's profile photo" }));
        expect(await screen.findByText('profile u42')).toBeInTheDocument();
    });

    it('shows a photo-less initial without link styling (no blue underline)', () => {
        renderRow(<FriendRow person={{ ...person, profilePic: '' }} />);
        const photoLink = screen.getByRole('link', { name: new RegExp(`${person.name}'s profile photo`, 'i') });
        // jsdom resolves 'inherit' and ignores text-decoration in computed styles, so read the
        // CSS rules generated for the link's classes instead.
        const css = [...document.styleSheets]
            .flatMap((sheet) => [...sheet.cssRules])
            .filter((rule) => [...photoLink.classList].some((cls) => rule.selectorText?.includes(`.${cls}`)))
            .map((rule) => rule.cssText)
            .join(' ');
        expect(css).toMatch(/text-decoration:\s*none/);
        expect(css).toMatch(/color:\s*inherit/);
    });

    it('navigates to /profile/<id> when clicking the name', async () => {
        renderRow(<FriendRow person={person} />);
        fireEvent.click(screen.getByRole('link', { name: 'Taylor Park' }));
        expect(await screen.findByText('profile u42')).toBeInTheDocument();
    });

    it('renders singular and plural mutual friends when N > 0, and leaves second line blank when N is 0', () => {
        const { rerender } = renderRow(<FriendRow person={{ ...person, mutualFriendsCount: 1 }} />);
        expect(screen.getByText('1 mutual friend')).toBeInTheDocument();

        rerender(
            <MemoryRouter initialEntries={['/profile/me']}>
                <Routes>
                    <Route path="/profile/me" element={<FriendRow person={{ ...person, mutualFriendsCount: 4 }} />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByText('4 mutual friends')).toBeInTheDocument();

        rerender(
            <MemoryRouter initialEntries={['/profile/me']}>
                <Routes>
                    <Route path="/profile/me" element={<FriendRow person={{ ...person, mutualFriendsCount: 0 }} />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.queryByText(/mutual/)).not.toBeInTheDocument();
    });

    it('renders FriendRowMenu with View profile, Message (dispatches openChatWithUser), and Unfriend', async () => {
        const onUnfriend = vi.fn();
        const chatListener = vi.fn();
        window.addEventListener('openChatWithUser', chatListener);

        renderRow(<FriendRow person={person} action={<FriendRowMenu person={person} onUnfriend={onUnfriend} />} />);

        fireEvent.click(screen.getByRole('button', { name: 'More options for Taylor Park' }));
        const menu = await screen.findByRole('menu');
        expect(within(menu).getByRole('menuitem', { name: 'View profile' })).toHaveAttribute('href', '/profile/u42');

        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Message' }));
        expect(chatListener).toHaveBeenCalledTimes(1);
        expect(chatListener.mock.calls[0][0].detail).toEqual({
            _id: 'u42',
            name: 'Taylor Park',
            avatarUrl: 'https://example.com/taylor.jpg',
        });

        fireEvent.click(screen.getByRole('button', { name: 'More options for Taylor Park' }));
        fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Unfriend' }));
        expect(onUnfriend).toHaveBeenCalledWith(person);

        window.removeEventListener('openChatWithUser', chatListener);
    });

    it('supports stable actionMode="friend-button" for memoized list rows', () => {
        renderRow(<FriendRow person={person} actionMode="friend-button" friendshipStatus="none" />);
        const btn = screen.getByRole('button', { name: 'Add friend for Taylor Park' });
        expect(btn).toHaveAttribute('data-status', 'none');
    });
});
