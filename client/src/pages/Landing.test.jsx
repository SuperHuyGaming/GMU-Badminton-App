import { render, screen, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import Landing from './Landing';
import { createAppTheme } from '../theme';
import { ServerStatusContext } from '../context/ServerStatusContext';
import { AuthContext } from '../context/AuthContext';

vi.mock('../hooks/useVisits', () => ({
	useVisits: vi.fn(),
}));

import { useVisits } from '../hooks/useVisits';

let intersectionCallbacks = [];

class MockIntersectionObserver {
	constructor(callback) {
		this.callback = callback;
		this.elements = new Set();
		intersectionCallbacks.push(this);
	}
	observe(el) {
		this.elements.add(el);
	}
	unobserve(el) {
		this.elements.delete(el);
	}
	disconnect() {
		this.elements.clear();
	}
	trigger(isIntersecting) {
		const entries = Array.from(this.elements).map((target) => ({
			target,
			isIntersecting,
			intersectionRatio: isIntersecting ? 0.6 : 0,
		}));
		this.callback(entries, this);
	}
}

function mockMatchMedia({ reducedMotion = false, mobile = false } = {}) {
	return vi.fn().mockImplementation((query) => {
		let matches = false;
		if (query === '(prefers-reduced-motion: reduce)') {
			matches = reducedMotion;
		} else if (query.includes('max-width')) {
			matches = mobile;
		}
		return {
			matches,
			media: query,
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		};
	});
}

function renderLanding({ ready = true, mode = 'light', visits = null, user = null } = {}) {
	useVisits.mockReturnValue(visits);
	const theme = createAppTheme(mode);
	return render(
		<ThemeProvider theme={theme}>
			<AuthContext.Provider value={{ user }}>
				<ServerStatusContext.Provider value={{ ready }}>
					<MemoryRouter>
						<Landing />
					</MemoryRouter>
				</ServerStatusContext.Provider>
			</AuthContext.Provider>
		</ThemeProvider>
	);
}

describe('Landing showcase page', () => {
	let originalIntersectionObserver;
	let originalMatchMedia;
	let originalFetch;
	let playSpy;
	let pauseSpy;

	beforeEach(() => {
		intersectionCallbacks = [];
		originalIntersectionObserver = globalThis.IntersectionObserver;
		originalMatchMedia = window.matchMedia;
		originalFetch = globalThis.fetch;

		globalThis.IntersectionObserver = MockIntersectionObserver;
		window.matchMedia = mockMatchMedia({ reducedMotion: false });
		globalThis.fetch = vi.fn();

		playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
		pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	});

	afterEach(() => {
		globalThis.IntersectionObserver = originalIntersectionObserver;
		window.matchMedia = originalMatchMedia;
		globalThis.fetch = originalFetch;
		vi.restoreAllMocks();
	});

	it('renders the hero h1, one-liner, hard facts, and three CTA links with correct destinations', () => {
		renderLanding({ visits: { live: 4, total: 1250 } });

		expect(
			screen.getByRole('heading', { level: 1, name: 'Mason Badminton Connect' })
		).toBeInTheDocument();
		expect(
			screen.getByText(
				'The club app for George Mason badminton players: court times, partners, tournaments and chat in one place.'
			)
		).toBeInTheDocument();

		const signUp = screen.getByRole('link', { name: /sign up/i });
		const signIn = screen.getByRole('link', { name: /sign in/i });
		const tournaments = screen.getByRole('link', { name: /browse tournaments/i });

		expect(signUp).toHaveAttribute('href', '/auth?mode=signup');
		expect(signIn).toHaveAttribute('href', '/auth');
		expect(tournaments).toHaveAttribute('href', '/tournaments');

		expect(screen.getByText(/4 online now/i)).toBeInTheDocument();
		expect(screen.getByText(/1,250 visitors/i)).toBeInTheDocument();
		expect(screen.getAllByText(/gmubadmintonschedule\.bentruong\.dev/i).length).toBeGreaterThanOrEqual(1);
	});

	it('offers signed-in members "Open the app" instead of Sign up and Sign in (the /about link)', () => {
		renderLanding({ user: { id: 'u1', name: 'Maya Chen' } });

		expect(screen.getByRole('link', { name: /open the app/i })).toHaveAttribute('href', '/');
		expect(screen.queryByRole('link', { name: /sign up/i })).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /sign in/i })).not.toBeInTheDocument();
		expect(screen.getByRole('link', { name: /browse tournaments/i })).toBeInTheDocument();
	});

	it('renders the server status pill with aria-live="polite" for both warming and ready states', () => {
		const { rerender } = renderLanding({ ready: false });
		const statusPill = screen.getByRole('status');
		expect(statusPill).toHaveAttribute('aria-live', 'polite');
		expect(within(statusPill).getByText('Preparing the app…')).toBeInTheDocument();

		rerender(
			<ThemeProvider theme={createAppTheme('light')}>
				<ServerStatusContext.Provider value={{ ready: true }}>
					<MemoryRouter>
						<Landing />
					</MemoryRouter>
				</ServerStatusContext.Provider>
			</ThemeProvider>
		);
		expect(within(screen.getByRole('status')).getByText('Ready')).toBeInTheDocument();
	});

	it('renders 4 feature blocks each with a lazy video media slot, webm source, and poster', () => {
		const { container } = renderLanding();

		expect(screen.getByRole('heading', { level: 2, name: /what you can do/i })).toBeInTheDocument();
		expect(screen.getByRole('heading', { level: 3, name: /live court status at the rac/i })).toBeInTheDocument();
		expect(screen.getByRole('heading', { level: 3, name: /find partners and friends/i })).toBeInTheDocument();
		expect(screen.getByRole('heading', { level: 3, name: /chat like messenger/i })).toBeInTheDocument();
		expect(screen.getByRole('heading', { level: 3, name: /tournaments in one list/i })).toBeInTheDocument();

		const videos = container.querySelectorAll('video');
		expect(videos).toHaveLength(4);

		const expectedSlugs = ['rac-courts', 'partners-friends', 'messenger-chat', 'tournaments'];
		// Off-screen cards download nothing, so the hero image gets the bandwidth first.
		videos.forEach((video) => {
			expect(video).toHaveAttribute('preload', 'none');
			expect(video).not.toHaveAttribute('poster');
		});

		// Once a card comes within about a screen of view, its small WebP poster and clip metadata load.
		act(() => {
			intersectionCallbacks.forEach((observer) => observer.trigger(true));
		});
		videos.forEach((video, idx) => {
			expect(video.muted).toBe(true);
			expect(video.loop).toBe(true);
			expect(video).toHaveAttribute('playsinline');
			expect(video).toHaveAttribute('preload', 'metadata');
			expect(video).toHaveAttribute('poster', `/showcase/clips/${expectedSlugs[idx]}-poster.webp`);
			const sources = Array.from(video.querySelectorAll('source')).map((s) => s.getAttribute('src'));
			expect(sources).toEqual([`/showcase/clips/${expectedSlugs[idx]}.webm`]);
		});
	});

	it('renders all 5 build story chapters with their titles and lazy photo slots', () => {
		const { container } = renderLanding();

		expect(screen.getByRole('heading', { level: 2, name: /how i built it/i })).toBeInTheDocument();

		const chapterTitles = [
			'2025 — The idea',
			'Proposing it',
			'The first version',
			'Real players',
			'Today',
		];
		chapterTitles.forEach((title) => {
			expect(screen.getByRole('heading', { level: 3, name: title })).toBeInTheDocument();
		});

		const storyImgs = Array.from(container.querySelectorAll('img[src^="/showcase/story/"]'));
		expect(storyImgs.length).toBeGreaterThanOrEqual(5);
		storyImgs.forEach((img) => {
			expect(img).toHaveAttribute('loading', 'lazy');
		});
	});

	it('renders the About me section with name, school, email and LinkedIn links and no resume/phone', () => {
		renderLanding();

		expect(screen.getByRole('heading', { level: 2, name: /about me/i })).toBeInTheDocument();
		expect(screen.getByText(/built by huy truong/i)).toBeInTheDocument();
		expect(screen.getByText(/george mason university/i)).toBeInTheDocument();

		const emailLink = screen.getByRole('link', { name: /bentruong\.swe@gmail\.com/i });
		expect(emailLink).toHaveAttribute('href', 'mailto:bentruong.swe@gmail.com');

		const linkedInLink = screen.getByRole('link', { name: /linkedin/i });
		expect(linkedInLink).toHaveAttribute('href', 'https://www.linkedin.com/in/huy-nm-truong');
		expect(linkedInLink).toHaveAttribute('target', '_blank');
		expect(linkedInLink.getAttribute('rel')).toContain('noopener');
		expect(linkedInLink.getAttribute('rel')).toContain('noreferrer');

		expect(screen.queryByText(/résumé|resume/i)).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /tel:/i })).not.toBeInTheDocument();
	});

	it('renders the recruiter section with stack chips, accessible architecture diagram, exact numbers, GitHub link, and footer domain', () => {
		renderLanding();

		expect(
			screen.getByRole('heading', { level: 2, name: /for recruiters: how it's built/i })
		).toBeInTheDocument();

		const expectedTech = [
			'React 19',
			'Vite',
			'Material UI',
			'Node.js + Express',
			'MongoDB (Mongoose)',
			'Socket.IO',
			'Render',
			'GitHub Actions',
			'Vitest',
			'Jest',
			'Playwright',
		];
		const stackList = screen.getByRole('list', { name: /built with technologies/i });
		expectedTech.forEach((tech) => {
			expect(within(stackList).getByText(tech)).toBeInTheDocument();
		});

		const diagram = screen.getByRole('img', { name: /architecture/i });
		expect(diagram.tagName.toLowerCase()).toBe('svg');
		expect(diagram.querySelector('title')).not.toBeNull();

		expect(screen.getByText('About 1,440 server tests and 990 client tests')).toBeInTheDocument();
		expect(screen.getByText('A two-user browser test runs on every pull request')).toBeInTheDocument();
		expect(
			screen.getByText('Race conditions in friend requests verified against a real MongoDB')
		).toBeInTheDocument();

		const githubLink = screen.getByRole('link', { name: /source code on github/i });
		expect(githubLink).toHaveAttribute('href', 'https://github.com/SuperHuyGaming/GMU-Badminton-App');
		expect(githubLink).toHaveAttribute('target', '_blank');
		expect(githubLink.getAttribute('rel')).toContain('noopener');

		const footer = screen.getByRole('contentinfo');
		expect(within(footer).getByText(/gmubadmintonschedule\.bentruong\.dev/i)).toBeInTheDocument();
		const privacyLink = within(footer).getByRole('link', { name: /^Privacy$/i });
		expect(privacyLink).toHaveAttribute('href', '/privacy');
	});

	it('makes no fetch requests besides the mocked visits hook', () => {
		renderLanding();
		expect(useVisits).toHaveBeenCalledWith('badminton', 'gmubadmintonschedule.bentruong.dev');
		expect(globalThis.fetch).not.toHaveBeenCalled();
	});

	it('does not autoplay videos when prefers-reduced-motion is enabled', () => {
		window.matchMedia = mockMatchMedia({ reducedMotion: true });
		const { container } = renderLanding();

		act(() => {
			intersectionCallbacks.forEach((obs) => obs.trigger(true));
		});

		const videos = container.querySelectorAll('video');
		expect(videos).toHaveLength(4);
		videos.forEach((video) => {
			expect(video.autoplay).toBe(false);
			expect(video).not.toHaveAttribute('autoplay');
		});
		expect(playSpy).not.toHaveBeenCalled();
	});

	it('plays videos when scrolled into view and pauses them when scrolled out of view', () => {
		window.matchMedia = mockMatchMedia({ reducedMotion: false });
		renderLanding();

		// Before entering viewport, play is not called
		expect(playSpy).not.toHaveBeenCalled();

		act(() => {
			intersectionCallbacks.forEach((obs) => obs.trigger(true));
		});
		expect(playSpy).toHaveBeenCalled();

		act(() => {
			intersectionCallbacks.forEach((obs) => obs.trigger(false));
		});
		expect(pauseSpy).toHaveBeenCalled();
	});

	it('keeps a clean heading hierarchy with exactly one h1 and renders cleanly in dark mode', () => {
		const { container } = renderLanding({ mode: 'dark' });
		const h1s = container.querySelectorAll('h1');
		expect(h1s).toHaveLength(1);
		// No h4+ skipped without h3
		const h4s = container.querySelectorAll('h4');
		expect(h4s).toHaveLength(0);
	});

	it('renders the stacked vertical architecture SVG on phone viewports', () => {
		window.matchMedia = mockMatchMedia({ mobile: true });
		renderLanding();
		const diagram = screen.getByRole('img', { name: /architecture/i });
		expect(diagram).toHaveAttribute('viewBox', '0 0 340 430');
	});
});
