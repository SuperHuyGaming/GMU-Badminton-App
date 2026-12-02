import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import PostCard from './PostCard';
import LikesModal from './LikesModal';
import PostCommentsInline from './PostCommentsInline';
import CommentBubble from './comments/CommentBubble';
import ReplyBubble from './comments/ReplyBubble';
import apiFetch from '../utils/api';
import socket from '../utils/socket';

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
		json: async () => ({ reactions: [] }),
	}),
}));

vi.mock('react-hot-toast', () => ({
	toast: Object.assign(vi.fn(), {
		success: vi.fn(),
		error: vi.fn(),
	}),
}));

const alice = { id: 'alice-1', name: 'Alice' };
const basePost = {
	_id: 'post-audit-1',
	referenceId: 'post-audit-1',
	authorId: 'author-1',
	authorName: 'Author',
	title: 'Audit Post',
	content: 'This is an audit post body',
	createdAt: new Date().toISOString(),
	likedBy: [],
	reactions: [],
	comments: [],
};

const renderPostCard = (post = basePost, user = alice) =>
	render(
		<AuthContext.Provider value={{ user, token: 'tok' }}>
			<BrowserRouter>
				<PostCard post={post} currentUser={user} />
			</BrowserRouter>
		</AuthContext.Provider>
	);

const getSocketHandlers = (eventName) => {
	const handlers = [];
	const calls = socket.on.mock?.calls || [];
	for (const [evt, fn] of calls) {
		if (evt === eventName && typeof fn === 'function') handlers.push(fn);
	}
	return handlers;
};

describe('Likes & Reactions Client Audit Proofs', () => {
	let socketOnSpy;
	let socketOffSpy;

	beforeEach(() => {
		vi.clearAllMocks();
		socketOnSpy = vi.spyOn(socket, 'on');
		socketOffSpy = vi.spyOn(socket, 'off');
	});

	afterEach(() => {
		socketOnSpy?.mockRestore();
		socketOffSpy?.mockRestore();
		vi.useRealTimers();
	});

	it('Suspect #3 (client): prevents duplicate in-flight POST /react requests on rapid double-click', async () => {
		let resolveReq;
		apiFetch.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveReq = resolve;
				})
		);

		renderPostCard();
		const btn = screen.getByRole('button', { name: 'React to post' });
		fireEvent.click(btn);
		fireEvent.click(btn);

		expect(apiFetch).toHaveBeenCalledTimes(1);

		await act(async () => {
			resolveReq({
				ok: true,
				json: async () => ({
					reactions: [{ userId: alice.id, userName: alice.name, emoji: '👍', reactionType: 'like' }],
				}),
			});
		});
	});

	it('Suspect #4 (client): displays legacy likedBy entries in reaction stats when reactions array is empty', () => {
		renderPostCard({
			...basePost,
			likedBy: [alice.id],
			likedByDetails: [{ id: alice.id, name: alice.name, profilePic: '' }],
			reactions: [],
		});

		const reactionsBtn = screen.getByTestId('view-reactions-btn');
		expect(within(reactionsBtn).getByText('1')).toBeInTheDocument();
	});

	it('Suspect #5 (client): LikesModal puts mismatched emoji/reactionType in exactly one tab and falls back when initialTab has 0 items', () => {
		const mixed = [
			{ userId: 'u1', userName: 'Alice', emoji: '👍', reactionType: 'love' },
			{ userId: 'u2', userName: 'Bob', emoji: '❤️', reactionType: 'love' },
		];
		render(
			<BrowserRouter>
				<LikesModal open={true} title="Post Reactions" reactions={mixed} list={[]} initialTab="all" onClose={vi.fn()} />
			</BrowserRouter>
		);

		// Alice has emoji 👍 so she belongs in Like only, NOT in Love
		fireEvent.click(screen.getByTestId('likes-modal-tab-love'));
		expect(screen.getByText('Bob')).toBeInTheDocument();
		expect(screen.queryByText('Alice')).not.toBeInTheDocument();
	});

	it('Suspect #6 (client): stale HTTP response does not overwrite newer live socket reactions', async () => {
		let resolveAliceReq;
		apiFetch.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveAliceReq = resolve;
				})
		);

		renderPostCard();
		fireEvent.click(screen.getByRole('button', { name: 'React to post' }));

		// While Alice's HTTP request is still in flight, Bob reacts and socket delivers both
		const handlers = getSocketHandlers('reactionUpdated');
		expect(handlers.length).toBeGreaterThan(0);
		await act(async () => {
			handlers.forEach((h) =>
				h({
					postId: basePost._id,
					reactions: [
						{ userId: alice.id, userName: 'Alice', emoji: '👍', reactionType: 'like' },
						{ userId: 'bob-2', userName: 'Bob', emoji: '❤️', reactionType: 'love' },
					],
				})
			);
		});

		expect(within(screen.getByTestId('view-reactions-btn')).getByText('2')).toBeInTheDocument();

		// Now Alice's stale HTTP response resolves with only Alice
		await act(async () => {
			resolveAliceReq({
				ok: true,
				json: async () => ({
					reactions: [{ userId: alice.id, userName: 'Alice', emoji: '👍', reactionType: 'like' }],
				}),
			});
		});

		expect(within(screen.getByTestId('view-reactions-btn')).getByText('2')).toBeInTheDocument();
	});

	it('Suspect #6 (client): failed HTTP reaction rolls back only current user and keeps other users live reactions', async () => {
		let rejectAliceReq;
		apiFetch.mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					rejectAliceReq = reject;
				})
		);

		renderPostCard();
		fireEvent.click(screen.getByRole('button', { name: 'React to post' }));

		const handlers = getSocketHandlers('reactionUpdated');
		await act(async () => {
			handlers.forEach((h) =>
				h({
					postId: basePost._id,
					reactions: [
						{ userId: alice.id, userName: 'Alice', emoji: '👍', reactionType: 'like' },
						{ userId: 'bob-2', userName: 'Bob', emoji: '❤️', reactionType: 'love' },
					],
				})
			);
		});

		await act(async () => {
			rejectAliceReq(new Error('Network fail'));
		});

		// Alice's optimistic reaction is reverted, but Bob's live reaction must remain!
		await waitFor(() => {
			const btn = screen.getByTestId('view-reactions-btn');
			expect(within(btn).getByText('1')).toBeInTheDocument();
		});
	});

	it('Suspect #9 (client): open LikesModal updates live when reactionUpdated arrives', async () => {
		renderPostCard({
			...basePost,
			reactions: [{ userId: alice.id, userName: 'Alice', emoji: '👍', reactionType: 'like' }],
		});

		fireEvent.click(screen.getByTestId('view-reactions-btn'));
		const modal = screen.getByTestId('likes-modal');
		expect(within(modal).getByText('Alice')).toBeInTheDocument();
		expect(within(modal).queryByText('Bob')).not.toBeInTheDocument();

		const handlers = getSocketHandlers('reactionUpdated');
		await act(async () => {
			handlers.forEach((h) =>
				h({
					postId: basePost._id,
					reactions: [
						{ userId: alice.id, userName: 'Alice', emoji: '👍', reactionType: 'like' },
						{ userId: 'bob-2', userName: 'Bob', emoji: '❤️', reactionType: 'love' },
					],
				})
			);
		});

		expect(within(screen.getByTestId('likes-modal')).getByText('Bob')).toBeInTheDocument();
	});

	it('Suspect #13 (client): CommentBubble and ReplyBubble detect isLiked when currentUser uses _id and PostCommentsInline preserves metadata on like', async () => {
		const mongoUser = { _id: 'mongo-456', name: 'Mongo Bob' };
		const { unmount } = render(
			<BrowserRouter>
				<CommentBubble
					comment={{ _id: 'c1', authorId: 'u1', authorName: 'A', content: 'Liked comment', likedBy: ['mongo-456'] }}
					localPostId="p1"
					postAuthorId="u1"
					currentUser={mongoUser}
					openLikes={vi.fn()}
					handleToggleLike={vi.fn()}
					formatTime={() => 'now'}
					renderContentWithTags={(t) => <span>{t}</span>}
					clickableStyle={{}}
					promptDelete={vi.fn()}
					onReply={vi.fn()}
				/>
				<CommentBubble
					comment={{ _id: 'c2', authorId: 'u1', authorName: 'A', content: 'Unliked comment', likedBy: [] }}
					localPostId="p1"
					postAuthorId="u1"
					currentUser={mongoUser}
					openLikes={vi.fn()}
					handleToggleLike={vi.fn()}
					formatTime={() => 'now'}
					renderContentWithTags={(t) => <span>{t}</span>}
					clickableStyle={{}}
					promptDelete={vi.fn()}
					onReply={vi.fn()}
				/>
				<ReplyBubble
					reply={{ _id: 'r1', authorId: 'u1', authorName: 'A', content: 'Liked reply', likedBy: ['mongo-456'] }}
					commentId="c1"
					localPostId="p1"
					postAuthorId="u1"
					currentUser={mongoUser}
					openLikes={vi.fn()}
					handleToggleLike={vi.fn()}
					formatTime={() => 'now'}
					renderContentWithTags={(t) => <span>{t}</span>}
					clickableStyle={{}}
					promptDelete={vi.fn()}
					onReply={vi.fn()}
				/>
			</BrowserRouter>
		);

		const likeButtons = screen.getAllByRole('button', { name: 'Like' });
		const likedCommentColor = window.getComputedStyle(likeButtons[0]).color;
		const unlikedCommentColor = window.getComputedStyle(likeButtons[1]).color;
		const likedReplyColor = window.getComputedStyle(likeButtons[2]).color;
		expect(likedCommentColor).not.toBe(unlikedCommentColor);
		expect(likedReplyColor).not.toBe(unlikedCommentColor);
		unmount();

		// PostCommentsInline should merge returned post data (keeping referenceId / commentCount)
		let latestPostState = {
			_id: 'feed-row-99',
			referenceId: 'real-post-99',
			commentCount: 5,
			authorId: 'u1',
			authorName: 'A',
			comments: [{ _id: 'c1', authorId: 'u1', authorName: 'A', content: 'Hi', likedBy: [], replies: [] }],
		};
		const setLocalPost = vi.fn((updater) => {
			latestPostState = typeof updater === 'function' ? updater(latestPostState) : updater;
		});
		apiFetch.mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				_id: 'real-post-99',
				authorId: 'u1',
				comments: [{ _id: 'c1', authorId: 'u1', authorName: 'A', content: 'Hi', likedBy: ['mongo-456'], replies: [] }],
			}),
		});

		render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={latestPostState}
					setLocalPost={setLocalPost}
					currentUser={mongoUser}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		fireEvent.click(screen.getByRole('button', { name: 'Like' }));
		await waitFor(() => expect(setLocalPost).toHaveBeenCalled());
		expect(latestPostState.referenceId).toBe('real-post-99');
		expect(latestPostState._id).toBe('feed-row-99');
	});

	it('Suspect #15 (client): CommentBubble renders comment.reactions, PostCommentsInline ranks them in Top sort, and PostCard handles commentReactionUpdated', async () => {
		const postWithCommentReactions = {
			...basePost,
			comments: [
				{
					_id: 'c-low',
					authorId: 'u1',
					authorName: 'Low',
					content: 'One like comment',
					likedBy: ['u2'],
					reactions: [],
					replies: [],
				},
				{
					_id: 'c-high',
					authorId: 'u2',
					authorName: 'High',
					content: 'Three emoji reactions comment',
					likedBy: [],
					reactions: [
						{ userId: 'u1', userName: 'A', emoji: '❤️', reactionType: 'love' },
						{ userId: 'u3', userName: 'C', emoji: '😂', reactionType: 'haha' },
						{ userId: 'u4', userName: 'D', emoji: '👍', reactionType: 'like' },
					],
					replies: [],
				},
			],
		};

		const { unmount } = render(
			<BrowserRouter>
				<PostCommentsInline
					localPost={postWithCommentReactions}
					setLocalPost={vi.fn()}
					currentUser={alice}
					openLikes={vi.fn()}
				/>
			</BrowserRouter>
		);

		// Badge with count 3 must render on c-high
		expect(screen.getByText('3')).toBeInTheDocument();

		// Top sort should put c-high before c-low
		const items = screen.getAllByText(/comment$/i);
		expect(items[0].textContent).toBe('Three emoji reactions comment');
		unmount();

		// PostCard should listen for commentReactionUpdated and update comment reactions live
		renderPostCard({
			...basePost,
			comments: [
				{ _id: 'c-live', authorId: 'u1', authorName: 'A', content: 'Live comment', likedBy: [], reactions: [], replies: [] },
			],
		});
		fireEvent.click(screen.getByRole('button', { name: /^Comment/i }));
		const handlers = getSocketHandlers('commentReactionUpdated');
		expect(handlers.length).toBeGreaterThan(0);
		await act(async () => {
			handlers.forEach((h) =>
				h({
					postId: basePost._id,
					commentId: 'c-live',
					reactions: [{ userId: 'bob-2', userName: 'Bob', emoji: '❤️', reactionType: 'love' }],
				})
			);
		});
		expect(screen.getByLabelText('View users who liked this comment')).toHaveTextContent('1');
	});

	it('Suspect #16 (client): PostCard collapses 🎉 and 👍 into a single thumbs-up token in the reaction cluster', () => {
		renderPostCard({
			...basePost,
			reactions: [
				{ userId: 'u1', userName: 'A', emoji: '👍', reactionType: 'like' },
				{ userId: 'u2', userName: 'B', emoji: '🎉', reactionType: 'custom' },
			],
		});

		const btn = screen.getByTestId('view-reactions-btn');
		expect(within(btn).getAllByText('👍')).toHaveLength(1);
		expect(within(btn).getByText('2')).toBeInTheDocument();
	});

	it('Suspect #17 (client): double-clicking post body displays ❤️ overlay matching the ❤️ reaction sent', () => {
		renderPostCard();
		fireEvent.doubleClick(screen.getByText('This is an audit post body'));

		// Double-tap adds ❤️ (not 👍), so the animated overlay must NOT render 👍 and must render a ❤️ icon
		expect(screen.queryByText('👍')).not.toBeInTheDocument();
		expect(screen.getAllByText('❤️').length).toBeGreaterThanOrEqual(3);
	});

	it('Suspect #18 (client): touch long-press reaction dock dismisses on outside pointerdown and Escape', async () => {
		renderPostCard();
		const reactBtn = screen.getByRole('button', { name: 'React to post' });

		// Open dock via touch long-press
		fireEvent.touchStart(reactBtn.parentElement);
		expect(await screen.findByTestId('reactions-dock')).toBeInTheDocument();

		// Dismiss via outside pointerdown
		fireEvent.pointerDown(document.body);
		await waitFor(() => {
			expect(screen.queryByTestId('reactions-dock')).not.toBeInTheDocument();
		});

		// Open again and dismiss via Escape
		fireEvent.touchStart(reactBtn.parentElement);
		expect(await screen.findByTestId('reactions-dock')).toBeInTheDocument();
		fireEvent.keyDown(document, { key: 'Escape' });
		await waitFor(() => {
			expect(screen.queryByTestId('reactions-dock')).not.toBeInTheDocument();
		});
	});
});
