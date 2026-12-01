import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import NotFound from './NotFound';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

describe('NotFound Page Component', () => {
    const theme = createTheme();

    const renderNotFound = () => {
        return render(
            <ThemeProvider theme={theme}>
                <BrowserRouter>
                    <NotFound />
                </BrowserRouter>
            </ThemeProvider>
        );
    };

    it('renders a plain 404 heading', () => {
        renderNotFound();
        expect(screen.getByText('Error 404')).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    });

    it('uses no decorative illustration', () => {
        const { container } = renderNotFound();
        expect(container.querySelector('svg[role="img"]')).toBeNull();
    });

    it('navigates to home when Go to home is clicked', () => {
        renderNotFound();
        fireEvent.click(screen.getByRole('button', { name: /go to home/i }));
        expect(mockNavigate).toHaveBeenCalledWith('/');
    });

    it('navigates to community when Open community feed is clicked', () => {
        renderNotFound();
        fireEvent.click(screen.getByRole('button', { name: /community feed/i }));
        expect(mockNavigate).toHaveBeenCalledWith('/community');
    });
});
