import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import EmptyState from './EmptyState';

describe('EmptyState Component', () => {
    const theme = createTheme();

    const renderWithTheme = (ui) => {
        return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);
    };

    it('renders default no-results state with standard copy and labelled icon', () => {
        renderWithTheme(<EmptyState />);
        expect(screen.getByText('No results')).toBeInTheDocument();
        expect(screen.getByText(/Check the spelling or try a broader search/i)).toBeInTheDocument();
        const svg = screen.getByRole('img', { name: /no results/i });
        expect(svg).toBeInTheDocument();
    });

    it('renders no-players empty state with icon', () => {
        renderWithTheme(<EmptyState type="no-players" />);
        expect(screen.getByText('No players found')).toBeInTheDocument();
        expect(screen.getByText(/Try a different skill level/i)).toBeInTheDocument();
        expect(screen.getByRole('img', { name: /no players/i })).toBeInTheDocument();
    });

    it('renders no-tournaments empty state with icon', () => {
        renderWithTheme(<EmptyState type="no-tournaments" />);
        expect(screen.getByText('No tournaments match these filters')).toBeInTheDocument();
        expect(screen.getByText(/Clear a filter/i)).toBeInTheDocument();
        expect(screen.getByRole('img', { name: /no tournaments/i })).toBeInTheDocument();
    });

    it('renders no-buddies empty state with icon', () => {
        renderWithTheme(<EmptyState type="no-buddies" />);
        expect(screen.getByText('No friends yet')).toBeInTheDocument();
        expect(screen.getByText(/Add players at your level/i)).toBeInTheDocument();
        expect(screen.getByRole('img', { name: /no friends/i })).toBeInTheDocument();
    });

    it('resolves legacy aliases (court-empty, events, find-partners, search)', () => {
        const { unmount: u1 } = renderWithTheme(<EmptyState type="court-empty" />);
        expect(screen.getByText('No players found')).toBeInTheDocument();
        u1();

        const { unmount: u2 } = renderWithTheme(<EmptyState type="events" />);
        expect(screen.getByText('No tournaments match these filters')).toBeInTheDocument();
        u2();

        const { unmount: u3 } = renderWithTheme(<EmptyState type="find-partners" />);
        expect(screen.getByText('No friends yet')).toBeInTheDocument();
        u3();

        renderWithTheme(<EmptyState type="search" />);
        expect(screen.getByText('No results')).toBeInTheDocument();
    });

    it('allows overriding title and description props', () => {
        renderWithTheme(
            <EmptyState 
                type="no-players" 
                title="Custom Court Empty Title" 
                description="Custom description text for testing." 
            />
        );
        expect(screen.getByText('Custom Court Empty Title')).toBeInTheDocument();
        expect(screen.getByText('Custom description text for testing.')).toBeInTheDocument();
        expect(screen.queryByText('No players found')).not.toBeInTheDocument();
    });

    it('supports backward-compatible subtitle prop alias for description', () => {
        renderWithTheme(
            <EmptyState 
                type="no-results" 
                title="Search Query Failed" 
                subtitle="Legacy subtitle string support" 
            />
        );
        expect(screen.getByText('Search Query Failed')).toBeInTheDocument();
        expect(screen.getByText('Legacy subtitle string support')).toBeInTheDocument();
    });

    it('renders primary action button and triggers onAction callback when clicked', () => {
        const handleAction = vi.fn();
        renderWithTheme(
            <EmptyState 
                type="no-players" 
                actionLabel="Clear Filters" 
                onAction={handleAction} 
            />
        );

        const button = screen.getByRole('button', { name: /clear filters/i });
        expect(button).toBeInTheDocument();
        fireEvent.click(button);
        expect(handleAction).toHaveBeenCalledTimes(1);
    });

    it('renders secondary action button and triggers onSecondaryAction when clicked', () => {
        const handleSecondary = vi.fn();
        renderWithTheme(
            <EmptyState 
                type="no-tournaments" 
                actionLabel="Reset Search" 
                onAction={() => {}} 
                secondaryActionLabel="Submit Discovery" 
                onSecondaryAction={handleSecondary} 
            />
        );

        const secondaryBtn = screen.getByRole('button', { name: /submit discovery/i });
        expect(secondaryBtn).toBeInTheDocument();
        fireEvent.click(secondaryBtn);
        expect(handleSecondary).toHaveBeenCalledTimes(1);
    });

    it('renders compact mode', () => {
        renderWithTheme(
            <EmptyState 
                type="no-buddies" 
                compact 
                title="Compact Buddy List" 
            />
        );
        expect(screen.getByText('Compact Buddy List')).toBeInTheDocument();
        const svg = screen.getByRole('img', { name: /no friends/i });
        expect(svg).toBeInTheDocument();
    });

    it('renders custom children slot', () => {
        renderWithTheme(
            <EmptyState type="no-results">
                <div data-testid="custom-child-slot">Suggested filters</div>
            </EmptyState>
        );
        expect(screen.getByTestId('custom-child-slot')).toBeInTheDocument();
        expect(screen.getByText('Suggested filters')).toBeInTheDocument();
    });

    it('renders no-posts empty state ', () => {
        renderWithTheme(<EmptyState type="no-posts" />);
        expect(screen.getByText('No posts yet')).toBeInTheDocument();
        expect(screen.getByRole('img', { name: /no posts/i })).toBeInTheDocument();
    });

    it('renders no-messages empty state ', () => {
        renderWithTheme(<EmptyState type="no-messages" />);
        expect(screen.getByText('No messages yet')).toBeInTheDocument();
        expect(screen.getByRole('img', { name: /no messages/i })).toBeInTheDocument();
    });

    it('uses no decorative SVG gradients or glow', () => {
        for (const type of ['no-players', 'no-tournaments', 'no-posts', 'no-messages']) {
            const { container, unmount } = renderWithTheme(<EmptyState type={type} />);
            expect(container.querySelector('linearGradient, radialGradient, filter')).toBeNull();
            unmount();
        }
    });
});
