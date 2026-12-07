import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import Privacy from './Privacy';
import { createAppTheme } from '../theme';

const renderPrivacy = (mode = 'light') =>
	render(
		<ThemeProvider theme={createAppTheme(mode)}>
			<MemoryRouter initialEntries={['/privacy']}>
				<Privacy />
			</MemoryRouter>
		</ThemeProvider>
	);

describe('Privacy page', () => {
	it('renders the title, summary, data table with all required rows, bullets, mailto link, and last updated date', () => {
		renderPrivacy('light');

		expect(screen.getByRole('heading', { level: 1, name: /^Privacy$/i })).toBeInTheDocument();
		expect(
			screen.getByText(/we collect only what runs the club app, never sell it, and you can delete your account yourself at any time/i)
		).toBeInTheDocument();
		expect(screen.getByText(/Data & Privacy, then Delete account/i)).toBeInTheDocument();
		expect(screen.queryByText(/to delete your account .* email/i)).toBeNull();

		const table = screen.getByRole('table');
		expect(within(table).getByRole('columnheader', { name: /^Data$/i })).toBeInTheDocument();
		expect(within(table).getByRole('columnheader', { name: /^Where it comes from$/i })).toBeInTheDocument();
		expect(within(table).getByRole('columnheader', { name: /^Why$/i })).toBeInTheDocument();

		expect(within(table).getByText(/name, email address, profile photo and Google account ID/i)).toBeInTheDocument();
		expect(within(table).getByText(/Continue with Google/i)).toBeInTheDocument();
		expect(within(table).getByText(/password \(scrambled, never readable\)/i)).toBeInTheDocument();
		expect(within(table).getByText(/profile details \(level, play style, bio, school\)/i)).toBeInTheDocument();
		expect(within(table).getByText(/posts, comments, messages, friends/i)).toBeInTheDocument();
		expect(within(table).getByText(/photos you upload/i)).toBeInTheDocument();
		expect(within(table).getByText(/stored with Cloudinary/i)).toBeInTheDocument();
		expect(within(table).getByText(/usage analytics \(pages visited, buttons used\)/i)).toBeInTheDocument();
		expect(within(table).getByText(/via PostHog/i)).toBeInTheDocument();
		expect(within(table).getByText(/visit counts \(a scrambled random ID for your browser plus first and last visit times, no name or IP address\)/i)).toBeInTheDocument();
		expect(within(table).getByText(/stored in our database/i)).toBeInTheDocument();
		expect(within(table).getByText(/seen only by club admins/i)).toBeInTheDocument();
		expect(within(table).queryByText(/visitor counter on the home page/i)).toBeNull();

		expect(screen.getByText(/nothing is sold or used for advertising/i)).toBeInTheDocument();
		expect(screen.getByText(/never see your Google password and cannot read your Gmail, contacts or Drive/i)).toBeInTheDocument();
		expect(screen.getByText(/MongoDB Atlas, Cloudinary and PostHog/i)).toBeInTheDocument();
		expect(screen.getByText(/remove the app's access any time from your Google Account's security settings/i)).toBeInTheDocument();

		const emailLink = screen.getByRole('link', { name: /bentruong\.swe@gmail\.com/i });
		expect(emailLink).toHaveAttribute('href', 'mailto:bentruong.swe@gmail.com');

		expect(screen.getByText(/Last updated: December 2026/i)).toBeInTheDocument();
	});

	it('renders cleanly in dark mode without errors and with a single h1', () => {
		const { container } = renderPrivacy('dark');
		expect(container.querySelectorAll('h1')).toHaveLength(1);
		expect(screen.getByRole('heading', { level: 1, name: /^Privacy$/i })).toBeInTheDocument();
	});
});
