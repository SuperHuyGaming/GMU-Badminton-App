// The free API sleeps after 15 idle minutes and takes up to a minute to wake. Signed-out
// visitors (recruiters, new players) must see the public pages straight away while it wakes in
// the background; only signed-in users, whose pages need data at once, wait on the warm-up screen.
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ServerWarmup from './ServerWarmup';
import { useServerStatus } from '../context/ServerStatusContext';
import { AuthContext } from '../context/AuthContext';

const WAKING = 'Waking up the server, this can take up to a minute';

const renderAs = (user, children = <div data-testid="app-content">Ready</div>) =>
    render(
        <AuthContext.Provider value={{ user }}>
            <ServerWarmup>{children}</ServerWarmup>
        </AuthContext.Provider>
    );

function StatusProbe() {
    const { ready } = useServerStatus();
    return <span data-testid="server-status">{ready ? 'ready' : 'waking'}</span>;
}

describe('ServerWarmup', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('shows public pages to a signed-out visitor at once, while the server is still asleep', () => {
        globalThis.fetch = vi.fn(() => new Promise(() => {}));

        renderAs(null);

        expect(screen.getByTestId('app-content')).toBeInTheDocument();
        expect(screen.queryByText(WAKING)).not.toBeInTheDocument();
        expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/status'), expect.anything());
    });

    it('keeps a signed-in user on the wake-up screen until /api/status answers', () => {
        globalThis.fetch = vi.fn(() => new Promise(() => {}));

        renderAs({ id: 'u1', name: 'Pat' });

        expect(screen.getByText(WAKING)).toBeInTheDocument();
        expect(screen.queryByTestId('app-content')).not.toBeInTheDocument();
    });

    it('lets a signed-in user in once /api/status responds ok', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });

        renderAs({ id: 'u1', name: 'Pat' });

        await waitFor(() => expect(screen.getByTestId('app-content')).toBeInTheDocument());
    });

    it('tells the page when the server is ready, so buttons can say "Almost ready…" until then', async () => {
        let answer;
        globalThis.fetch = vi.fn(() => new Promise((resolve) => { answer = resolve; }));

        renderAs(null, <StatusProbe />);
        expect(screen.getByTestId('server-status')).toHaveTextContent('waking');

        answer({ ok: true });
        await waitFor(() => expect(screen.getByTestId('server-status')).toHaveTextContent('ready'));
    });
});
