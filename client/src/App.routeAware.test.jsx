// On /messages (phone 390x844) the floating Messenger launcher covered the chat input and Send
// button, so it must not render there. The report form's own tab shows none of the site's extras.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./components/FloatingChatDock', () => ({
    default: () => <div data-testid="floating-chat-dock" />,
}));
vi.mock('./context/AuthContext', () => ({
    useAuth: () => ({ user: { id: 'u1', name: 'Bob Bot' } }),
}));

import { RouteAwareChatDock, HideOnFeedbackPage } from './App';

const renderAt = (path) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <RouteAwareChatDock />
            <HideOnFeedbackPage><div data-testid="site-menu" /></HideOnFeedbackPage>
        </MemoryRouter>
    );

describe('route-aware floating buttons', () => {
    it('hides the Messenger launcher on /messages', () => {
        renderAt('/messages');
        expect(screen.queryByTestId('floating-chat-dock')).not.toBeInTheDocument();
    });

    it.each(['/feedback', '/feedback/'])('hides the site menus at %s', (path) => {
        renderAt(path);
        expect(screen.queryByTestId('site-menu')).not.toBeInTheDocument();
    });

    it('keeps both everywhere else', () => {
        renderAt('/community');
        expect(screen.getByTestId('floating-chat-dock')).toBeInTheDocument();
        expect(screen.getByTestId('site-menu')).toBeInTheDocument();
    });
});
