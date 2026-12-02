import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import apiFetch from '../utils/api';

const capturedMotionProps = [];
const dragStartCalls = [];

vi.mock('framer-motion', async () => {
	const actual = await vi.importActual('framer-motion');
	const MotionDiv = React.forwardRef(function MockMotionDiv(props, ref) {
		const {
			drag,
			dragControls,
			dragListener,
			onDragEnd,
			onPointerDown,
			children,
			...rest
		} = props;

		const domProps = { ...rest };
		for (const key of ['dragConstraints', 'dragElastic', 'animate', 'initial', 'exit', 'transition', 'whileHover', 'whileTap']) {
			delete domProps[key];
		}

		if (drag) {
			capturedMotionProps.push({
				drag,
				dragListener,
				dragControls,
				onDragEnd,
				onPointerDown,
			});
		}

		return (
			<div
				ref={ref}
				{...domProps}
				onPointerDown={(e) => {
					if (onPointerDown) onPointerDown(e);
					// Framer Motion starts drag automatically for ALL pointers when dragListener !== false
					if (drag && dragListener !== false) {
						dragStartCalls.push({ source: 'auto', pointerType: e.pointerType });
					}
				}}
			>
				{children}
			</div>
		);
	});

	return {
		...actual,
		motion: new Proxy(
			{},
			{
				get: (_target, prop) => (prop === 'div' ? MotionDiv : actual.motion[prop]),
			}
		),
		useAnimation: () => ({ start: vi.fn() }),
		useDragControls: () => ({
			start: vi.fn((event) => {
				dragStartCalls.push({ source: 'controls', pointerType: event?.pointerType });
			}),
		}),
	};
});

vi.mock('../utils/api', () => ({
	default: vi.fn(),
}));

vi.mock('../utils/socket', () => ({
	default: {
		on: vi.fn(),
		off: vi.fn(),
		emit: vi.fn(),
	},
}));

vi.mock('react-hot-toast', () => ({
	toast: Object.assign(vi.fn(), {
		success: vi.fn(),
		error: vi.fn(),
	}),
}));

import PostCard from './PostCard';

const mockPost = {
	_id: 'post-swipe-1',
	authorId: 'user-other',
	authorName: 'Other Player',
	title: 'Swipe Gesture Post',
	content: 'Testing desktop vs touch swipe',
	createdAt: new Date().toISOString(),
	likedBy: [],
	reactions: [],
	comments: [],
};

const mockUser = { id: 'user-viewer', name: 'Viewer' };

const renderCard = (extraProps = {}) =>
	render(
		<AuthContext.Provider value={{ user: mockUser, token: 'fake-token' }}>
			<BrowserRouter>
				<PostCard post={mockPost} currentUser={mockUser} {...extraProps} />
			</BrowserRouter>
		</AuthContext.Provider>
	);

describe('PostCard swipe-to-save touch-only guard (Issue C3)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		capturedMotionProps.length = 0;
		dragStartCalls.length = 0;
		apiFetch.mockResolvedValue({
			ok: true,
			json: async () => ({ isBookmarked: true, bookmarkedPosts: [mockPost._id] }),
		});
	});

	it('does not initiate drag or bookmark when dragging left >100px with a desktop mouse pointer', () => {
		const onBookmarkToggle = vi.fn();
		const { container } = renderCard({ onBookmarkToggle });
		const card = container.querySelector(`#post-${mockPost._id}`);
		expect(card).not.toBeNull();

		const mouseDown = new Event('pointerdown', { bubbles: true });
		Object.defineProperty(mouseDown, 'pointerType', { value: 'mouse' });
		fireEvent(card, mouseDown);

		// Desktop mouse pointer must not initiate a drag gesture
		expect(dragStartCalls).toHaveLength(0);

		// Even if onDragEnd is invoked with a mouse event, it must not bookmark
		const cardMotion = capturedMotionProps.at(-1);
		expect(cardMotion).toBeDefined();
		const mouseEnd = { type: 'pointerup', pointerType: 'mouse' };
		cardMotion.onDragEnd(mouseEnd, { offset: { x: -150, y: 0 } });

		expect(apiFetch).not.toHaveBeenCalledWith(
			`/api/forum/${mockPost._id}/bookmark`,
			expect.anything()
		);
		expect(onBookmarkToggle).not.toHaveBeenCalled();
	});

	it('still initiates drag and toggles bookmark when swiping left >100px with touch input', async () => {
		const onBookmarkToggle = vi.fn();
		const { container } = renderCard({ onBookmarkToggle });
		const card = container.querySelector(`#post-${mockPost._id}`);
		expect(card).not.toBeNull();

		const touchDown = new Event('pointerdown', { bubbles: true });
		Object.defineProperty(touchDown, 'pointerType', { value: 'touch' });
		fireEvent(card, touchDown);

		expect(dragStartCalls).toHaveLength(1);
		expect(dragStartCalls[0].pointerType).toBe('touch');

		const cardMotion = capturedMotionProps.at(-1);
		// Vertical page scrolling stays native; only horizontal touch swipes move the card.
		expect(card.style.touchAction).toBe('pan-y');
		const touchEnd = { type: 'pointerup', pointerType: 'touch' };
		cardMotion.onDragEnd(touchEnd, { offset: { x: -150, y: 0 } });

		await waitFor(() => {
			expect(apiFetch).toHaveBeenCalledWith(
				`/api/forum/${mockPost._id}/bookmark`,
				expect.objectContaining({ method: 'PUT' })
			);
		});
		await waitFor(() => {
			expect(onBookmarkToggle).toHaveBeenCalledWith(true);
		});
	});
});
