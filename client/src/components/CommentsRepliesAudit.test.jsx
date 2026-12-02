import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import PostCard from './PostCard';
import PostCommentsInline from './PostCommentsInline';
import { renderContentWithMentions } from '../hooks/useMentionAutocomplete';
import apiFetch from '../utils/api';
import socket from '../utils/socket';
import { toast } from 'react-hot-toast';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
	const actual = await vi.importActual('react-router-dom');
	return {
		...actual,
		useNavigate: () => mockNavigate,
	};
});

vi.mock('../utils/api', () => ({
	default: vi.fn().mockResolvedValue({
		ok: true,
		json: async () => ({ users: [] }),
	}),
}));

vi.mock('react-hot-toast', () => ({
	toast: Object.assign(vi.fn(), {
		success: vi.fn(),
		error: vi.fn(),
	}),
}));

const alice = { id: 'alice-1', name: 'Bot Alice' };

const getSocketHandlers = (eventName) => {
	const handlers = [];
	const calls = socket.on.mock?.calls || [];
	for (const [evt, fn] of calls) {
		if (evt === eventName && typeof fn === 'function') handlers.push(fn);
	}
	return handlers;
};

describe('Comments & Replies Client Audit Proofs', () => {
	let socketOnSpy;
	let socketOffSpy;
	let socketEmitSpy;

	beforeEach(() => {
		vi.clearAllMocks();
		socketOnSpy = vi.spyOn(socket, 'on');
		socketOffSpy = vi.spyOn(socket, 'off');
		socketEmitSpy = vi.spyOn(socket, 'emit');
	});

	afterEach(() => {
		socketOnSpy?.mockRestore();
		socketOffSpy?.mockRestore();
		socketEmitSpy?.mockRestore();
		vi.useRealTimers();
	});

	it('Suspect #5: deleting the last comment does not resurrect it from postCommentsMemoryCache when parent rerenders with commentCount: 0', () => {
		const initialPost = {
			_id: 'post-zombie-1',
			referenceId: 'post-zombie-1',
			authorId: alice.id,
			authorName: alice.name,
			title: 'Zombie test',
			content: 'Zombie post body',
			createdAt: new Date().toISOString(),
			comments: [
				{
					_id: 'c-last',
					authorId: alice.id,
					authorName: alice.name,
					content: 'Last comment standing',
					timestamp: '2026-11-01T12:00:00Z',
					replies: [],
				},
			],
		};

		const { rerender } = render(
			<AuthContext.Provider value={{ user: alice, token: 'tok' }}>
				<BrowserRouter>
					<PostCard post={initialPost} currentUser={alice} />
				</BrowserRouter>
			</AuthContext.Provider>
		);

		expect(screen.getByRole('button', { name: /^Comment \(1\)$/ })).toBeInTheDocument();

		const handlers = getSocketHandlers('postUpdated');
		expect(handlers.length).toBeGreaterThan(0);

		act(() => {
			handlers.forEach((fn) => fn({ ...initialPost, comments: [] }));
		});

		// Simulate Forum.jsx updating feed item count to 0 and re-rendering PostCard
		rerender(
			<AuthContext.Provider value={{ user: alice, token: 'tok' }}>
				<BrowserRouter>
					<PostCard
						post={{ ...initialPost, comments: [], commentCount: 0 }}
						currentUser={alice}
					/>
				</BrowserRouter>
			</AuthContext.Provider>
		);

		expect(screen.getByRole('button', { name: /^Comment$/ })).toBeInTheDocument();
		expect(screen.queryByText('Last comment standing')).not.toBeInTheDocument();
	});

	it('Suspect #10 (client - mergePostData): PostCard resets stale numeric commentCount when postUpdated arrives with empty comments []', () => {
		const feedPost = {
			_id: 'post-count-reset-1',
			referenceId: 'post-count-reset-1',
			authorId: alice.id,
			authorName: alice.name,
			title: 'Count reset test',
			content: 'Count reset body',
			createdAt: new Date().toISOString(),
			comments: [],
			commentCount: 1,
		};

		render(
			<AuthContext.Provider value={{ user: alice, token: 'tok' }}>
				<BrowserRouter>
					<PostCard post={feedPost} currentUser={alice} />
				</BrowserRouter>
			</AuthContext.Provider>
		);

		expect(screen.getByRole('button', { name: /^Comment \(1\)$/ })).toBeInTheDocument();

		const handlers = getSocketHandlers('postUpdated');
		act(() => {
			handlers.forEach((fn) => fn({ _id: feedPost._id, comments: [] }));
		});

		expect(screen.getByRole('button', { name: /^Comment$/ })).toBeInTheDocument();
	});

	it('Suspect #10 (client - panel header): PostCommentsInline header counts top-level comments plus nested replies to match PostCard', () => {
		const postWithReplies = {
			_id: 'post-header-count-1',
			authorId: alice.id,
			authorName: alice.name,
			comments: [
				{
					_id: 'c1',
					authorId: alice.id,
					authorName: alice.name,
					content: 'Parent comment',
					timestamp: '2026-11-01T10:00:00Z',
					replies: [
						{ _id: 'r1', authorId: 'bob-1', authorName: 'Bot Bob', content: 'Reply 1', timestamp: '2026-11-01T10:01:00Z' },
						{ _id: 'r2', authorId: alice.id, authorName: alice.name, content: 'Reply 2', timestamp: '2026-11-01T10:02:00Z' },
					],
				},
			],
		};

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={postWithReplies}
					setLocalPost={vi.fn()}
					currentUser={alice}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		expect(screen.getByText('3 Comments')).toBeInTheDocument();
	});

	it('Suspect #11: Newest and Oldest sort options sort real server comments by timestamp', () => {
		const post = {
			_id: 'post-sort-1',
			authorId: alice.id,
			authorName: alice.name,
			comments: [
				{
					_id: 'c-old',
					authorId: alice.id,
					authorName: alice.name,
					content: 'Older comment body',
					timestamp: '2026-10-01T10:00:00Z',
					likedBy: [],
					replies: [],
				},
				{
					_id: 'c-new',
					authorId: 'bob-1',
					authorName: 'Bot Bob',
					content: 'Newer comment body',
					timestamp: '2026-10-05T10:00:00Z',
					likedBy: [],
					replies: [],
				},
			],
		};

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={post}
					setLocalPost={vi.fn()}
					currentUser={alice}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		const selectInput = screen.getByTestId('comment-sort-select').querySelector('input');
		fireEvent.change(selectInput, { target: { value: 'newest' } });

		const older = screen.getByText('Older comment body');
		const newer = screen.getByText('Newer comment body');
		expect(newer.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

		fireEvent.change(selectInput, { target: { value: 'oldest' } });
		const olderAfter = screen.getByText('Older comment body');
		const newerAfter = screen.getByText('Newer comment body');
		expect(olderAfter.compareDocumentPosition(newerAfter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('Suspect #12: editing a comment or reply updates localPost from the PUT response and resets stale editContent on cancel', async () => {
		const post = {
			_id: 'post-edit-1',
			authorId: alice.id,
			authorName: alice.name,
			comments: [
				{
					_id: 'c-edit',
					authorId: alice.id,
					authorName: alice.name,
					content: 'Original comment text',
					timestamp: '2026-11-01T10:00:00Z',
					replies: [
						{
							_id: 'r-edit',
							authorId: alice.id,
							authorName: alice.name,
							content: 'Original reply text',
							timestamp: '2026-11-01T10:01:00Z',
						},
					],
				},
			],
		};
		const setLocalPost = vi.fn();
		const editedPost = {
			...post,
			comments: [{ ...post.comments[0], content: 'Saved edited comment', isEdited: true }],
		};
		apiFetch.mockResolvedValueOnce({ ok: true, json: async () => editedPost });

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={post}
					setLocalPost={setLocalPost}
					currentUser={alice}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		// Open edit, type a draft, then cancel -> reopening edit must show original content, not stale draft
		fireEvent.click(screen.getByRole('button', { name: 'Comment options' }));
		fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
		fireEvent.change(screen.getByRole('textbox', { name: 'Edit comment' }), { target: { value: 'Cancelled draft' } });
		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

		fireEvent.click(screen.getByRole('button', { name: 'Comment options' }));
		fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
		const editBox = screen.getByRole('textbox', { name: 'Edit comment' });
		expect(editBox.value).toBe('Original comment text');

		// Save edit -> must pass PUT response to setLocalPost immediately without needing a socket event
		fireEvent.change(editBox, { target: { value: 'Saved edited comment' } });
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(setLocalPost).toHaveBeenCalled());
	});

	it('Suspect #15: shows Edit and Delete (not Report) when currentUser uses _id instead of id', () => {
		const post = {
			_id: 'post-id-fallback-1',
			authorId: 'author-mongo-1',
			authorName: 'Alex Author',
			comments: [
				{
					_id: 'c-own',
					authorId: 'author-mongo-1',
					authorName: 'Alex Author',
					content: 'My own comment',
					timestamp: '2026-11-01T10:00:00Z',
					replies: [
						{
							_id: 'r-own',
							authorId: 'author-mongo-1',
							authorName: 'Alex Author',
							content: 'My own reply',
							timestamp: '2026-11-01T10:01:00Z',
						},
					],
				},
			],
		};

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={post}
					setLocalPost={vi.fn()}
					currentUser={{ _id: 'author-mongo-1', name: 'Alex Author' }}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		fireEvent.click(screen.getByRole('button', { name: 'Comment options' }));
		expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument();
		expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
		expect(screen.queryByRole('menuitem', { name: /Report/i })).not.toBeInTheDocument();

		fireEvent.keyDown(document.activeElement || document.body, { key: 'Escape' });

		// Also check reply options menu
		fireEvent.click(screen.getByTestId('toggle-subthread-btn'));
		fireEvent.click(screen.getByRole('button', { name: 'Reply options' }));
		expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument();
		expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
		expect(screen.queryByRole('menuitem', { name: /Report/i })).not.toBeInTheDocument();
	});

	it('Suspect #16 (client): Enter selects active mention suggestion instead of submitting, and autocomplete finds club members + reply authors', async () => {
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => ({
				users: [{ _id: 'member-99', id: 'member-99', name: 'Diana Smash', role: 'user', profilePic: '' }],
			}),
		});

		const post = {
			_id: 'post-mention-key-1',
			authorId: alice.id,
			authorName: alice.name,
			comments: [
				{
					_id: 'c-1',
					authorId: alice.id,
					authorName: alice.name,
					content: 'Top comment',
					timestamp: '2026-11-01T10:00:00Z',
					replies: [
						{ _id: 'r-1', authorId: 'rep-1', authorName: 'Charlie Reply', content: 'Hi', timestamp: '2026-11-01T10:01:00Z' },
					],
				},
			],
		};

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={post}
					setLocalPost={vi.fn()}
					currentUser={{ id: 'bob-1', name: 'Bot Bob' }}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		const input = screen.getByRole('textbox', { name: 'Write a comment' });
		fireEvent.change(input, { target: { value: 'Hey @Bot' } });
		expect(screen.getByTestId('mention-autocomplete-menu')).toBeInTheDocument();

		// Pressing Enter while popup is open must select @Bot Alice, NOT submit POST /comments
		fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });
		expect(input.value).toBe('Hey @Bot Alice ');
		expect(apiFetch).not.toHaveBeenCalledWith(
			`/api/forum/${post._id}/comments`,
			expect.objectContaining({ method: 'POST' })
		);

		// Typing @Dia fetches remote club member Diana Smash from /api/forum/members
		fireEvent.change(input, { target: { value: 'Ping @Dia' } });
		await waitFor(() => {
			expect(screen.getByText('@Diana Smash')).toBeInTheDocument();
		});
	});

	it('Suspect #20: mention highlighters ignore email addresses, partial prefixes, and trailing lowercase words', () => {
		const post = {
			_id: 'post-mention-regex-1',
			authorId: 'u-al',
			authorName: 'Al',
			comments: [
				{
					_id: 'c-1',
					authorId: 'u-bob',
					authorName: 'Bob',
					content: 'Email test@Al.com or ping @Alex instead',
					timestamp: '2026-11-01T10:00:00Z',
					replies: [],
				},
			],
		};

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={post}
					setLocalPost={vi.fn()}
					currentUser={alice}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		expect(screen.queryByRole('link', { name: "View Al's profile" })).not.toBeInTheDocument();

		// Also verify renderContentWithMentions in useMentionAutocomplete.js
		const { container } = render(
			<div>
				{renderContentWithMentions('Thanks @Bob for playing, email alice@gmu.edu', {
					userMap: new Map([['Bob', 'u-bob']]),
				})}
			</div>
		);
		expect(container.querySelector('[data-testid="mention-chip-gmu.edu"]')).toBeNull();
		expect(container.querySelector('[data-testid="mention-chip-bob-for"]')).toBeNull();
		expect(container.querySelector('[data-testid="mention-chip-bob"]')).not.toBeNull();
	});

	it('Suspect #9 (client): stale commentTyping indicator auto-expires if user disconnects without commentStopTyping', () => {
		vi.useFakeTimers();
		const post = {
			_id: 'post-typing-expiry-1',
			authorId: alice.id,
			authorName: alice.name,
			comments: [],
		};

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={post}
					setLocalPost={vi.fn()}
					currentUser={alice}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		const typingHandlers = getSocketHandlers('commentTyping');
		expect(typingHandlers.length).toBeGreaterThan(0);

		act(() => {
			typingHandlers.forEach((fn) => fn({ postId: post._id, userName: 'Bot Bob' }));
		});
		expect(screen.getByTestId('live-typing-indicator')).toHaveTextContent(/Bot Bob is typing/i);

		act(() => {
			vi.advanceTimersByTime(5000);
		});
		expect(screen.queryByTestId('live-typing-indicator')).not.toBeInTheDocument();
	});

	it('Suspect #21 (client): deep-link scrolls to highlighted comment after async load and opens panel for reply hash', () => {
		vi.useFakeTimers();
		const scrollMock = vi.fn();
		const origScroll = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = scrollMock;

		try {
			const emptyPost = {
				_id: 'post-deeplink-1',
				authorId: alice.id,
				authorName: alice.name,
				comments: [],
			};

			const { rerender } = render(
				<BrowserRouter>
					<PostCommentsInline
						localPost={emptyPost}
						setLocalPost={vi.fn()}
						currentUser={alice}
						highlightId="c-target"
						openLikes={vi.fn()}
					/>
				</BrowserRouter>
			);

			act(() => {
				vi.advanceTimersByTime(400);
			});
			expect(scrollMock).not.toHaveBeenCalled();

			// Now comments finish loading asynchronously
			rerender(
				<BrowserRouter>
					<PostCommentsInline
						localPost={{
							...emptyPost,
							comments: [
								{
									_id: 'c-target',
									authorId: alice.id,
									authorName: alice.name,
									content: 'Deep linked comment',
									timestamp: '2026-11-01T10:00:00Z',
									replies: [],
								},
							],
						}}
						setLocalPost={vi.fn()}
						currentUser={alice}
						highlightId="c-target"
						openLikes={vi.fn()}
					/>
				</BrowserRouter>
			);

			act(() => {
				vi.advanceTimersByTime(400);
			});
			expect(scrollMock).toHaveBeenCalled();

			// Also verify PostCard opens comment panel when URL hash points to a nested replyId
			const postWithReply = {
				_id: 'post-reply-hash-1',
				authorId: alice.id,
				authorName: alice.name,
				title: 'Reply hash post',
				content: 'Body',
				createdAt: new Date().toISOString(),
				comments: [
					{
						_id: 'c-parent',
						authorId: alice.id,
						authorName: alice.name,
						content: 'Parent',
						timestamp: '2026-11-01T10:00:00Z',
						replies: [
							{
								_id: 'r-deep-target',
								authorId: 'bob-1',
								authorName: 'Bot Bob',
								content: 'Nested target reply',
								timestamp: '2026-11-01T10:01:00Z',
							},
						],
					},
				],
			};

			render(
				<AuthContext.Provider value={{ user: alice, token: 'tok' }}>
					<MemoryRouter initialEntries={['/community#comment-r-deep-target']}>
						<PostCard post={postWithReply} currentUser={alice} />
					</MemoryRouter>
				</AuthContext.Provider>
			);

			expect(screen.getByText('Nested target reply')).toBeVisible();
		} finally {
			Element.prototype.scrollIntoView = origScroll;
		}
	});

	it('Suspect #22 (client): clicking Reply while signed out shows a login toast instead of failing silently', () => {
		const post = {
			_id: 'post-signedout-reply-1',
			authorId: alice.id,
			authorName: alice.name,
			comments: [
				{
					_id: 'c-1',
					authorId: alice.id,
					authorName: alice.name,
					content: 'Public comment',
					timestamp: '2026-11-01T10:00:00Z',
					replies: [],
				},
			],
		};

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={post}
					setLocalPost={vi.fn()}
					currentUser={null}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		fireEvent.click(screen.getByRole('button', { name: /Reply to Bot Alice/i }));
		expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/log in/i));
	});
});
