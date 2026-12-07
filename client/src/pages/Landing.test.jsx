import { render, screen, act, within, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import Landing from './Landing';
import { shouldShowBuildStory } from '../components/showcase/buildStoryVisibility';
import { createAppTheme } from '../theme';
import { ServerStatusContext } from '../context/ServerStatusContext';
import { AuthContext } from '../context/AuthContext';
import FeedbackContext from '../context/FeedbackContext';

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

function setLocationHostname(hostname) {
	Object.defineProperty(window, 'location', {
		configurable: true,
		value: { ...window.location, hostname },
	});
}

function renderLanding({ ready = true, mode = 'light', user = null, feedbackValue = undefined } = {}) {
	const theme = createAppTheme(mode);
	const tree = (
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

	if (feedbackValue !== undefined) {
		return render(
			<FeedbackContext.Provider value={feedbackValue}>
				{tree}
			</FeedbackContext.Provider>
		);
	}
	return render(tree);
}

describe('shouldShowBuildStory allowlist', () => {
	it('allows only staging and local dev hostnames', () => {
		expect(shouldShowBuildStory('staging.gmubadmintonschedule.bentruong.dev')).toBe(true);
		expect(shouldShowBuildStory('STAGING.GMUBADMINTONSCHEDULE.BENTRUONG.DEV')).toBe(true);
		expect(shouldShowBuildStory('localhost')).toBe(true);
		expect(shouldShowBuildStory('127.0.0.1')).toBe(true);
	});

	it('hides the build story on production and every other host', () => {
		expect(shouldShowBuildStory('gmubadmintonschedule.bentruong.dev')).toBe(false);
		expect(shouldShowBuildStory('www.gmubadmintonschedule.bentruong.dev')).toBe(false);
		expect(shouldShowBuildStory('example.com')).toBe(false);
		expect(shouldShowBuildStory('')).toBe(false);
	});
});

describe('Landing showcase page', () => {
	let originalIntersectionObserver;
	let originalMatchMedia;
	let originalFetch;
	let originalLocation;
	let playSpy;
	let pauseSpy;

	beforeEach(() => {
		intersectionCallbacks = [];
		originalIntersectionObserver = globalThis.IntersectionObserver;
		originalMatchMedia = window.matchMedia;
		originalFetch = globalThis.fetch;
		originalLocation = window.location;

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
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: originalLocation,
		});
		vi.restoreAllMocks();
	});

	it('renders the hero h1, one-liner, CTA links, responsive picture, and no visits counter or Live at line', () => {
		const { container } = renderLanding();

		expect(
			screen.getByRole('heading', { level: 1, name: 'Mason Badminton Connect' })
		).toBeInTheDocument();
		expect(
			screen.getByText(
				'The club app for George Mason badminton players: court times, partners, tournaments and chat in one place.'
			)
		).toBeInTheDocument();

		expect(screen.getByRole('link', { name: /sign up/i })).toHaveAttribute('href', '/auth?mode=signup');
		expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/auth');
		expect(screen.getByRole('link', { name: /browse tournaments/i })).toHaveAttribute('href', '/tournaments');

		expect(screen.queryByText(/live at/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/online now/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/visitors/i)).not.toBeInTheDocument();

		const picture = container.querySelector('picture');
		expect(picture).not.toBeNull();
		const phoneSource = picture.querySelector('source[media="(max-width:599.95px)"]');
		expect(phoneSource).not.toBeNull();
		expect(phoneSource).toHaveAttribute('srcset', '/showcase/hero-phone.webp');
		expect(phoneSource).toHaveAttribute('width', '696');
		expect(phoneSource).toHaveAttribute('height', '616');

		const heroImg = picture.querySelector('img');
		expect(heroImg).toHaveAttribute('src', '/showcase/hero.jpg');
		expect(heroImg).toHaveAttribute('width', '1280');
		expect(heroImg).toHaveAttribute('height', '800');
		expect(heroImg).toHaveAttribute('fetchpriority', 'high');
	});

	it('offers signed-in members "Open the app" instead of Sign up and Sign in (the /about link)', () => {
		renderLanding({ user: { id: 'u1', name: 'Maya Chen' } });

		expect(screen.getByRole('link', { name: /open the app/i })).toHaveAttribute('href', '/');
		expect(screen.queryByRole('link', { name: /sign up/i })).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /sign in/i })).not.toBeInTheDocument();
		expect(screen.getByRole('link', { name: /browse tournaments/i })).toBeInTheDocument();
	});

	it('shows the preparing pill while warming and leaves the aria-live status region empty when ready', () => {
		const { rerender } = renderLanding({ ready: false });
		const statusRegion = screen.getByRole('status');
		expect(statusRegion).toHaveAttribute('aria-live', 'polite');
		expect(within(statusRegion).getByText('Preparing the app…')).toBeInTheDocument();

		rerender(
			<ThemeProvider theme={createAppTheme('light')}>
				<AuthContext.Provider value={{ user: null }}>
					<ServerStatusContext.Provider value={{ ready: true }}>
						<MemoryRouter>
							<Landing />
						</MemoryRouter>
					</ServerStatusContext.Provider>
				</AuthContext.Provider>
			</ThemeProvider>
		);
		const readyStatus = screen.getByRole('status');
		expect(readyStatus).toHaveAttribute('aria-live', 'polite');
		expect(readyStatus).toBeEmptyDOMElement();
		expect(screen.queryByText(/^Ready$/)).not.toBeInTheDocument();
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

	it('lazy-loads all 5 build story chapters on staging and local dev hosts', async () => {
		setLocationHostname('staging.gmubadmintonschedule.bentruong.dev');
		const { container } = renderLanding();

		expect(await screen.findByRole('heading', { level: 2, name: /how i built it/i })).toBeInTheDocument();

		const chapterTitles = [
			'2025: The idea',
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

	it('hides the build story section on the production hostname', async () => {
		setLocationHostname('gmubadmintonschedule.bentruong.dev');
		renderLanding();

		await act(async () => {
			await Promise.resolve();
		});
		expect(screen.queryByRole('heading', { level: 2, name: /how i built it/i })).not.toBeInTheDocument();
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

	it('removes the recruiter section and renders the footer with Privacy, GitHub, Send feedback, and domain', () => {
		const openFeedbackModal = vi.fn();
		renderLanding({ feedbackValue: { openFeedbackModal } });

		expect(
			screen.queryByRole('heading', { level: 2, name: /for recruiters/i })
		).not.toBeInTheDocument();
		expect(screen.queryByRole('img', { name: /architecture/i })).not.toBeInTheDocument();

		const footer = screen.getByRole('contentinfo');
		expect(within(footer).getByText(/gmubadmintonschedule\.bentruong\.dev/i)).toBeInTheDocument();

		const privacyLink = within(footer).getByRole('link', { name: /^Privacy$/i });
		expect(privacyLink).toHaveAttribute('href', '/privacy');

		const githubLink = within(footer).getByRole('link', { name: /source on github/i });
		expect(githubLink).toHaveAttribute('href', 'https://github.com/SuperHuyGaming/GMU-Badminton-App');
		expect(githubLink).toHaveAttribute('target', '_blank');
		expect(githubLink.getAttribute('rel')).toContain('noopener');

		const feedbackButton = within(footer).getByRole('button', { name: /send feedback/i });
		fireEvent.click(feedbackButton);
		expect(openFeedbackModal).toHaveBeenCalledWith({ type: 'feedback' });
	});

	it('handles clicking Send feedback safely when rendered without a FeedbackProvider', () => {
		renderLanding();
		const footer = screen.getByRole('contentinfo');
		const feedbackButton = within(footer).getByRole('button', { name: /send feedback/i });
		expect(() => fireEvent.click(feedbackButton)).not.toThrow();
	});

	it('makes no fetch requests on mount', () => {
		renderLanding();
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
		const h4s = container.querySelectorAll('h4');
		expect(h4s).toHaveLength(0);
	});
});
