import { render, screen, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import Forum from './Forum';
import apiFetch from '../utils/api';
import { AuthContext } from '../context/AuthContext';

vi.mock('../utils/api', () => ({ default: vi.fn() }));

vi.mock('react-hot-toast', () => {
	const fn = vi.fn();
	fn.success = vi.fn();
	fn.error = vi.fn();
	return { default: fn, toast: fn };
});

let socketHandlers = {};
vi.mock('../utils/socket', () => ({
	default: {
		on: vi.fn((event, cb) => { socketHandlers[event] = cb; }),
		off: vi.fn((event) => { delete socketHandlers[event]; }),
		emit: vi.fn()
	}
}));

vi.mock('../components/PostCard', () => ({
	default: ({ post }) => (
		<div data-testid={`audit-card-${post._id}`}>
			<span data-testid={`audit-pinned-${post._id}`}>{String(Boolean(post.isPinned))}</span>
			<span data-testid={`audit-role-${post._id}`}>{post.authorRole || ''}</span>
			<span data-testid={`audit-video-${post._id}`}>{post.videoUrl || ''}</span>
			<span data-testid={`audit-audio-${post._id}`}>{post.audioUrl || ''}</span>
			<span data-testid={`audit-previews-${post._id}`}>{JSON.stringify(post.linkPreviews || [])}</span>
		</div>
	)
}));

const mockUser = { id: 'user1', name: 'Alice', role: 'admin' };

describe('Forum post fields & live pin sync audit', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		socketHandlers = {};
		window.history.pushState({}, 'Test', '/community');
		window.scrollTo = vi.fn();
	});

	it('forwards linkPreviews, videoUrl, audioUrl, and authorRole from /api/feed items to PostCard', async () => {
		const preview = { url: 'https://badminton.gmu.edu', title: 'GMU Club', domain: 'badminton.gmu.edu' };
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith('/api/feed?')) {
				return {
					ok: true,
					json: async () => ({
						feed: [{
							_id: 'feed-1',
							referenceId: 'post-1',
							type: 'post',
							title: 'Media & Link Post',
							content: 'Check this out https://badminton.gmu.edu',
							authorId: 'admin-1',
							authorName: 'Club Prez',
							authorRole: 'admin',
							videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/rally.mp4',
							audioUrl: 'https://res.cloudinary.com/demo/video/upload/v1/note.mp3',
							linkPreviews: [preview],
							isPinned: false,
							createdAt: new Date().toISOString()
						}],
						hasMore: false
					})
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		render(
			<AuthContext.Provider value={{ user: mockUser, token: 'fake-token' }}>
				<BrowserRouter>
					<Forum />
				</BrowserRouter>
			</AuthContext.Provider>
		);

		await waitFor(() => {
			expect(screen.getByTestId('audit-card-post-1')).toBeInTheDocument();
		});

		expect(screen.getByTestId('audit-previews-post-1').textContent).toContain('badminton.gmu.edu');
		expect(screen.getByTestId('audit-video-post-1').textContent).toContain('rally.mp4');
		expect(screen.getByTestId('audit-audio-post-1').textContent).toContain('note.mp3');
		expect(screen.getByTestId('audit-role-post-1').textContent).toBe('admin');
	});

	it('updates isPinned in feed state when postUpdated arrives over socket', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url.startsWith('/api/feed?')) {
				return {
					ok: true,
					json: async () => ({
						feed: [{
							_id: 'feed-2',
							referenceId: 'post-2',
							type: 'post',
							title: 'Announcement',
							content: 'Practice moved to RAC 3',
							authorId: 'admin-1',
							authorName: 'Admin',
							isPinned: false,
							createdAt: new Date().toISOString()
						}],
						hasMore: false
					})
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		render(
			<AuthContext.Provider value={{ user: mockUser, token: 'fake-token' }}>
				<BrowserRouter>
					<Forum />
				</BrowserRouter>
			</AuthContext.Provider>
		);

		await waitFor(() => {
			expect(screen.getByTestId('audit-pinned-post-2')).toHaveTextContent('false');
		});

		act(() => {
			socketHandlers.postUpdated({
				_id: 'post-2',
				title: 'Announcement',
				content: 'Practice moved to RAC 3',
				isPinned: true
			});
		});

		await waitFor(() => {
			expect(screen.getByTestId('audit-pinned-post-2')).toHaveTextContent('true');
		});
	});
});
