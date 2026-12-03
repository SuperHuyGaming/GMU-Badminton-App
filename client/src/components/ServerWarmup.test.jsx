import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ServerWarmup from './ServerWarmup';

describe('ServerWarmup', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('shows the server wake-up message while waiting for /api/status', () => {
        globalThis.fetch = vi.fn(() => new Promise(() => {}));

        render(
            <ServerWarmup>
                <div data-testid="app-content">Ready</div>
            </ServerWarmup>
        );

        expect(
            screen.getByText('Waking up the server, this can take up to a minute')
        ).toBeInTheDocument();
        expect(screen.queryByTestId('app-content')).not.toBeInTheDocument();
    });

    it('renders children once /api/status responds ok', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });

        render(
            <ServerWarmup>
                <div data-testid="app-content">Ready</div>
            </ServerWarmup>
        );

        await waitFor(() => {
            expect(screen.getByTestId('app-content')).toBeInTheDocument();
        });
    });
});
