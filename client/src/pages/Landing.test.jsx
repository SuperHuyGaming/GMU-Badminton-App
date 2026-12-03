
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import Landing from './Landing';
import { ThemeProvider, createTheme } from '@mui/material/styles';

describe('Landing Page Component', () => {
    const renderWithProviders = () => {
        const theme = createTheme();
        return render(
            <ThemeProvider theme={theme}>
                <BrowserRouter>
                    <Landing />
                </BrowserRouter>
            </ThemeProvider>
        );
    };

    it('renders the main hero text', () => {
        renderWithProviders();
        expect(screen.getByText('Mason Badminton Connect')).toBeInTheDocument();
        expect(screen.getByText(/A student-run community platform/i)).toBeInTheDocument();
    });

    it('renders the three feature cards without Elo Leaderboards', () => {
        renderWithProviders();
        expect(screen.getByText('Live RAC Status')).toBeInTheDocument();
        expect(screen.queryByText('Elo Leaderboards')).not.toBeInTheDocument();
        expect(screen.getByText('Active Forum')).toBeInTheDocument();
        expect(screen.getByText('Player Profiles')).toBeInTheDocument();
    });

    it('contains a Join the Club CTA button', () => {
        renderWithProviders();
        const button = screen.getByRole('button', { name: /join the club/i });
        expect(button).toBeInTheDocument();
    });

    it('renders the app name as the page heading and offers the public tournaments page', () => {
        renderWithProviders();
        expect(screen.getByRole('heading', { level: 1, name: 'Mason Badminton Connect' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /browse tournaments/i })).toBeInTheDocument();
    });
});
