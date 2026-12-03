import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import Forum from './Forum';
import apiFetch from '../utils/api';
import { AuthContext } from '../context/AuthContext';
import { FeedbackProvider } from '../context/FeedbackContext';
import ErrorBoundary from '../components/ErrorBoundary';

vi.mock('../utils/api', () => ({ default: vi.fn() }));
vi.mock('react-hot-toast', () => {
	const fn = vi.fn();
	fn.success = vi.fn();
	fn.error = vi.fn();
	return { default: fn, toast: fn };
});
vi.mock('../utils/socket', () => ({
	default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() }
}));

const mockUser = { id: 'u1', _id: 'u1', name: 'Alice' };

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const setNativeValue = (el, val) => {
	const proto = Object.getPrototypeOf(el);
	const desc = Object.getOwnPropertyDescriptor(proto, 'value');
	desc.set.call(el, val);
	el.dispatchEvent(new Event('input', { bubbles: true }));
};

const renderForumWithRoot = (useStrictMode = true) => {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const tree = (
		<BrowserRouter>
			<FeedbackProvider>
				<AuthContext.Provider value={{ user: mockUser, token: 'tok' }}>
					<ErrorBoundary>
						<Forum />
					</ErrorBoundary>
				</AuthContext.Provider>
			</FeedbackProvider>
		</BrowserRouter>
	);
	root.render(useStrictMode ? <StrictMode>{tree}</StrictMode> : tree);
	return { container, root };
};

describe('Forum composer typing stability', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		sessionStorage.clear();
		window.scrollTo = vi.fn();
		apiFetch.mockResolvedValue({ ok: true, json: async () => ({ feed: [], hasMore: false }) });
	});

	it('does not trigger Maximum update depth exceeded when typing in the Create Post composer', async () => {
		const { container, root } = renderForumWithRoot(true);
		const errors = [];
		const errSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
			errors.push(args.map(String).join(' '));
		});

		try {
			await tick(100);
			const card = container.querySelector('[data-testid="facebook-composer-card"]');
			expect(card).toBeTruthy();
			card.click();
			await tick(100);

			const box = document.body.querySelector('textarea:not([aria-hidden="true"])');
			expect(box).toBeTruthy();
			box.focus();
			await tick(20);

			const text = 'QA check: Friday drop-in at 6pm, courts 3 and 4.';
			for (let i = 1; i <= text.length; i++) {
				setNativeValue(box, text.slice(0, i));
			}
			await tick(100);

			const maxDepth = errors.filter((e) => e.includes('Maximum update depth'));
			expect(maxDepth).toEqual([]);
			expect(container.textContent).not.toContain('Something went wrong');
			expect(box.value).toBe(text);

			const savedDraft = JSON.parse(sessionStorage.getItem('mbc_community_post_draft') || '{}');
			expect(savedDraft.content).toBe(text);
		} finally {
			root.unmount();
			container.remove();
			errSpy.mockRestore();
		}
	});

	it('restores a saved draft and keeps typing past 60 characters without crashing', async () => {
		const initialDraft = 'QA check: Friday drop-in a';
		sessionStorage.setItem(
			'mbc_community_post_draft',
			JSON.stringify({ title: '', content: initialDraft })
		);

		const { container, root } = renderForumWithRoot(true);
		const errors = [];
		const errSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
			errors.push(args.map(String).join(' '));
		});

		try {
			await tick(100);
			container.querySelector('[data-testid="facebook-composer-card"]').click();
			await tick(100);

			expect(toast).toHaveBeenCalledWith('Draft restored from previous session');

			const box = document.body.querySelector('textarea:not([aria-hidden="true"])');
			expect(box).toBeTruthy();
			expect(box.value).toBe(initialDraft);
			box.focus();
			await tick(20);

			const suffix = 't 6pm, courts 3 and 4. Bring extra shuttles and water bottles!';
			const fullText = initialDraft + suffix;
			for (let i = initialDraft.length + 1; i <= fullText.length; i++) {
				setNativeValue(box, fullText.slice(0, i));
			}
			await tick(100);

			const maxDepth = errors.filter((e) => e.includes('Maximum update depth'));
			expect(maxDepth).toEqual([]);
			expect(container.textContent).not.toContain('Something went wrong');
			expect(box.value).toBe(fullText);

			const savedDraft = JSON.parse(sessionStorage.getItem('mbc_community_post_draft') || '{}');
			expect(savedDraft.content).toBe(fullText);
		} finally {
			root.unmount();
			container.remove();
			errSpy.mockRestore();
		}
	});

	it('handles long rapid typing without StrictMode without hitting nested update limits', async () => {
		const { container, root } = renderForumWithRoot(false);
		const errors = [];
		const errSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
			errors.push(args.map(String).join(' '));
		});

		try {
			await tick(100);
			container.querySelector('[data-testid="facebook-composer-card"]').click();
			await tick(100);

			const box = document.body.querySelector('textarea:not([aria-hidden="true"])');
			expect(box).toBeTruthy();
			box.focus();
			await tick(20);

			const text = 'QA check: Friday drop-in at 6pm, courts 3 and 4. Bring extra shuttles for doubles play!';
			for (let i = 1; i <= text.length; i++) {
				setNativeValue(box, text.slice(0, i));
			}
			await tick(100);

			const maxDepth = errors.filter((e) => e.includes('Maximum update depth'));
			expect(maxDepth).toEqual([]);
			expect(container.textContent).not.toContain('Something went wrong');
			expect(box.value).toBe(text);
		} finally {
			root.unmount();
			container.remove();
			errSpy.mockRestore();
		}
	});
});
