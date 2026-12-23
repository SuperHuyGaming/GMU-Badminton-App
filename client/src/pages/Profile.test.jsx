import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Profile from './Profile';
import apiFetch from '../utils/api';
import { AuthContext } from '../context/AuthContext';

vi.mock('../utils/api', () => ({ default: vi.fn() }));

const listenersByEvent = {};
vi.mock('../utils/socket', () => ({
	default: {
		on: vi.fn((event, cb) => {
			if (!listenersByEvent[event]) listenersByEvent[event] = new Set();
			listenersByEvent[event].add(cb);
		}),
		off: vi.fn((event, cb) => {
			if (!listenersByEvent[event]) return;
			if (!cb) {
				listenersByEvent[event].clear();
			} else {
				listenersByEvent[event].delete(cb);
			}
		}),
		emit: vi.fn()
	}
}));

vi.mock('../components/PostCard', () => ({
	default: ({ post, isBookmarked, onBookmarkToggle, onDelete }) => (
		<div data-testid={`profile-post-${post._id}`}>
			<span>{post.title}</span>
			<button
				type="button"
				data-testid={`profile-bookmark-${post._id}`}
				onClick={() => onBookmarkToggle && onBookmarkToggle(!isBookmarked)}
			>
				{isBookmarked ? 'Unsave Post' : 'Save Post'}
			</button>
			<button type="button" data-testid={`profile-delete-${post._id}`} onClick={() => onDelete && onDelete(post._id)}>
				Delete
			</button>
		</div>
	)
}));

vi.mock('../components/profile/ImageCropModal', () => ({
	default: ({ open, onCropComplete }) =>
		open ? (
			<button
				type="button"
				onClick={() => onCropComplete(new Blob(['fake-image'], { type: 'image/jpeg' }))}
			>
				Apply cropped photo
			</button>
		) : null
}));

const emitSocket = (event, payload) => {
	(listenersByEvent[event] || new Set()).forEach((cb) => cb(payload));
};

const currentUser = { id: 'user-a', _id: 'user-a', name: 'Alice' };

const renderProfile = (initialEntries, viewer = currentUser) => {
	const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return render(
		<QueryClientProvider client={qc}>
			<AuthContext.Provider value={{ user: viewer, setUser: vi.fn(), setToastMessage: vi.fn() }}>
				<MemoryRouter initialEntries={initialEntries}>
					<Routes>
						<Route path="/profile/:id?" element={<Profile />} />
					</Routes>
				</MemoryRouter>
			</AuthContext.Provider>
		</QueryClientProvider>
	);
};

describe('Profile posts read path & live sync', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		Object.keys(listenersByEvent).forEach((k) => delete listenersByEvent[k]);
	});

	it('removes a post from the profile when deleted via PostCard onDelete and via live postDeleted socket event', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/profile') {
				return { ok: true, json: async () => ({ _id: 'user-a', name: 'Alice', friends: [] }) };
			}
			if (url === '/api/forum/user/user-a') {
				return {
					ok: true,
					json: async () => ([
						{ _id: 'p1', authorId: 'user-a', title: 'First Post', content: 'Body 1' },
						{ _id: 'p2', authorId: 'user-a', title: 'Second Post', content: 'Body 2' }
					])
				};
			}
			return { ok: true, json: async () => ({}) };
		});

		renderProfile(['/profile']);

		await waitFor(() => {
			expect(screen.getByTestId('profile-post-p1')).toBeInTheDocument();
			expect(screen.getByTestId('profile-post-p2')).toBeInTheDocument();
		});

		// 1. Author deletes p1 via PostCard onDelete callback
		fireEvent.click(screen.getByTestId('profile-delete-p1'));
		await waitFor(() => {
			expect(screen.queryByTestId('profile-post-p1')).not.toBeInTheDocument();
		});

		// 2. Live socket postDeleted removes p2 (e.g. deleted from another tab or turned private)
		act(() => {
			emitSocket('postDeleted', 'p2');
		});
		await waitFor(() => {
			expect(screen.queryByTestId('profile-post-p2')).not.toBeInTheDocument();
		});
	});

	it("keeps the friends count when the person's profile changes while I'm looking at it", async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/profile/user-b') {
				return { ok: true, json: async () => ({ _id: 'user-b', name: 'Bob', bio: 'Old bio', friends: ['f1', 'f2', 'f3'], friendshipStatus: 'none' }) };
			}
			if (url.startsWith('/api/forum/user/')) return { ok: true, json: async () => [] };
			return { ok: true, json: async () => ({}) };
		});
		renderProfile(['/profile/user-b']);
		const friends = () => screen.getByRole('button', { name: /friends$/i });
		await waitFor(() => expect(friends()).toHaveTextContent('3'));

		// Live updates carry only the public card.
		act(() => emitSocket('profileUpdated', { _id: 'user-b', name: 'Bob', bio: 'New bio' }));
		expect(await screen.findByText('New bio')).toBeInTheDocument();
		expect(friends()).toHaveTextContent('3');
	});

	it('clears previous user posts when navigating to a profile with zero posts', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/profile/user-b') {
				return { ok: true, json: async () => ({ _id: 'user-b', name: 'Bob', friends: [] }) };
			}
			if (url === '/api/profile/user-c') {
				return { ok: true, json: async () => ({ _id: 'user-c', name: 'Charlie', friends: [] }) };
			}
			if (url === '/api/forum/user/user-b') {
				return { ok: true, json: async () => ([{ _id: 'pb1', authorId: 'user-b', title: 'Bob Post', content: 'Hi' }]) };
			}
			if (url === '/api/forum/user/user-c') {
				return { ok: true, json: async () => ([]) };
			}
			return { ok: true, json: async () => ({}) };
		});

		const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		let navTo;
		const { useNavigate } = await import('react-router-dom');
		const NavHelper = () => { navTo = useNavigate(); return null; };

		render(
			<QueryClientProvider client={qc}>
				<AuthContext.Provider value={{ user: currentUser, setUser: vi.fn(), setToastMessage: vi.fn() }}>
					<MemoryRouter initialEntries={['/profile/user-b']}>
						<NavHelper />
						<Routes>
							<Route path="/profile/:id?" element={<Profile />} />
						</Routes>
					</MemoryRouter>
				</AuthContext.Provider>
			</QueryClientProvider>
		);

		await waitFor(() => {
			expect(screen.getByTestId('profile-post-pb1')).toBeInTheDocument();
		});

		act(() => { navTo('/profile/user-c'); });

		await waitFor(() => {
			expect(screen.queryByTestId('profile-post-pb1')).not.toBeInTheDocument();
			expect(screen.getByText(/No Recent Posts/i)).toBeInTheDocument();
		});
	});

	it('unmounts without stripping other components postUpdated socket listeners', async () => {
		const externalListener = vi.fn();
		listenersByEvent.postUpdated = new Set([externalListener]);

		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/profile') return { ok: true, json: async () => ({ _id: 'user-a', name: 'Alice', friends: [] }) };
			if (url === '/api/forum/user/user-a') return { ok: true, json: async () => ([]) };
			return { ok: true, json: async () => ({}) };
		});

		const { unmount } = renderProfile(['/profile']);
		await waitFor(() => {
			expect(screen.getByText(/No Recent Posts/i)).toBeInTheDocument();
		});

		unmount();
		expect(listenersByEvent.postUpdated.has(externalListener)).toBe(true);
	});

	it('links to a member\'s chat logs for admins only, and not from their own profile', async () => {
		apiFetch.mockImplementation(async (url) => ({
			ok: true,
			json: async () => (url === '/api/profile/user-b' ? { _id: 'user-b', name: 'Bob' } : url === '/api/profile' ? { _id: 'user-a', name: 'Alice', friends: [] } : []),
		}));
		for (const [path, role, shown] of [['/profile/user-b', 'admin', true], ['/profile/user-b', 'user', false], ['/profile', 'admin', false]]) {
			const { unmount } = renderProfile([path], { ...currentUser, role });
			await screen.findByRole('button', { name: 'Share profile' });
			const link = screen.queryByRole('link', { name: 'Chat logs' });
			if (shown) expect(link).toHaveAttribute('href', '/admin/users/user-b?tab=chats');
			else expect(link).toBeNull();
			unmount();
		}
	});

	it('derives friend action button state from friendshipStatus when friends and request arrays are omitted', async () => {
		const cases = [
			{ id: 'user-b', name: 'Bob', friendshipStatus: 'friends', buttonLabel: 'Friends for Bob', hasMessage: true },
			{ id: 'user-c', name: 'Charlie', friendshipStatus: 'request_sent', buttonLabel: 'Request Sent, tap to cancel friend request to Charlie', hasMessage: false },
			{ id: 'user-d', name: 'Dave', friendshipStatus: 'request_received', buttonLabel: 'Accept Request for Dave', hasMessage: false },
			{ id: 'user-e', name: 'Eve', friendshipStatus: 'none', buttonLabel: 'Add friend for Eve', hasMessage: false },
		];

		for (const c of cases) {
			apiFetch.mockImplementation(async (url) => {
				if (url === `/api/profile/${c.id}`) {
					return {
						ok: true,
						json: async () => ({
							_id: c.id,
							name: c.name,
							friendshipStatus: c.friendshipStatus,
						}),
					};
				}
				if (url === '/api/profile') {
					return { ok: true, json: async () => ({ _id: 'user-a', name: 'Alice', friends: [] }) };
				}
				if (url === `/api/forum/user/${c.id}`) {
					return { ok: true, json: async () => ([]) };
				}
				return { ok: true, json: async () => ({}) };
			});

			const { unmount } = renderProfile([`/profile/${c.id}`]);
			expect(await screen.findByRole('button', { name: c.buttonLabel })).toBeInTheDocument();
			if (c.hasMessage) {
				expect(screen.getByRole('button', { name: 'Message' })).toBeInTheDocument();
			} else {
				expect(screen.queryByRole('button', { name: 'Message' })).not.toBeInTheDocument();
			}
			unmount();
		}
	});
});

describe('Profile friend button keeps a just-taken action', () => {
	it('does not revert "Request Sent" when the viewer\'s own profile refetches in the background', async () => {
		let ownProfileLoads = 0;
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/profile/user-e') {
				return { ok: true, json: async () => ({ _id: 'user-e', name: 'Eve', friendshipStatus: 'none' }) };
			}
			if (url === '/api/profile') {
				ownProfileLoads += 1;
				return { ok: true, json: async () => ({ _id: 'user-a', name: 'Alice', friends: [], loadNo: ownProfileLoads }) };
			}
			if (url === '/api/forum/user/user-e') {
				return { ok: true, json: async () => ([]) };
			}
			return { ok: true, json: async () => ({}) };
		});

		const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		render(
			<QueryClientProvider client={qc}>
				<AuthContext.Provider value={{ user: currentUser, setUser: vi.fn(), setToastMessage: vi.fn() }}>
					<MemoryRouter initialEntries={['/profile/user-e']}>
						<Routes>
							<Route path="/profile/:id?" element={<Profile />} />
						</Routes>
					</MemoryRouter>
				</AuthContext.Provider>
			</QueryClientProvider>
		);

		fireEvent.click(await screen.findByRole('button', { name: 'Add friend for Eve' }));
		expect(await screen.findByRole('button', { name: 'Request Sent, tap to cancel friend request to Eve' })).toBeInTheDocument();

		const before = ownProfileLoads;
		await act(async () => {
			await qc.invalidateQueries({ queryKey: ['profile', 'self'] });
		});
		await waitFor(() => expect(ownProfileLoads).toBeGreaterThan(before));
		// Wait until the refetched own-profile data has landed in the cache and re-rendered.
		await waitFor(() => expect(qc.getQueryData(['profile', 'self', 'user-a'])?.loadNo).toBe(ownProfileLoads));
		await act(async () => {});

		expect(screen.getByRole('button', { name: 'Request Sent, tap to cancel friend request to Eve' })).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Add friend for Eve' })).not.toBeInTheDocument();
	});
});

describe('Profile Friends tab navigation wiring', () => {
	it('navigates cleanly to a friend profile and resets to posts tab when clicking a friend row', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/profile') {
				return { ok: true, json: async () => ({ _id: 'user-a', name: 'Alice', friends: ['user-b'] }) };
			}
			if (url === '/api/profile/user-b') {
				return { ok: true, json: async () => ({ _id: 'user-b', name: 'Bob', friends: ['user-a'], friendshipStatus: 'friends' }) };
			}
			if (url.startsWith('/api/friends/user-a/list')) {
				return { ok: true, json: async () => ({ friends: [{ _id: 'user-b', name: 'Bob', profilePic: '', mutualFriendsCount: 2 }], nextCursor: null }) };
			}
			if (url === '/api/forum/user/user-a' || url === '/api/forum/user/user-b') {
				return { ok: true, json: async () => ([]) };
			}
			return { ok: true, json: async () => ({}) };
		});

		renderProfile(['/profile']);

		fireEvent.click(await screen.findByRole('tab', { name: /friends/i }));
		const bobLink = await screen.findByRole('link', { name: 'Bob' });
		fireEvent.click(bobLink);

		await waitFor(() => {
			expect(screen.getByRole('heading', { level: 1, name: 'Bob' })).toBeInTheDocument();
			expect(screen.getByRole('tab', { name: /posts/i })).toHaveAttribute('aria-selected', 'true');
		});
	});

	it('opens straight on the Friends tab from the side menu shortcut (?tab=friends)', async () => {
		apiFetch.mockImplementation(async (url) => {
			if (url === '/api/profile') return { ok: true, json: async () => ({ _id: 'user-a', name: 'Alice', friends: ['user-b'] }) };
			if (url.startsWith('/api/friends/user-a/list')) {
				return { ok: true, json: async () => ({ friends: [{ _id: 'user-b', name: 'Bob', profilePic: '', mutualFriendsCount: 2 }], nextCursor: null }) };
			}
			if (url.startsWith('/api/forum/user/')) return { ok: true, json: async () => ([]) };
			return { ok: true, json: async () => ({}) };
		});

		renderProfile(['/profile?tab=friends']);

		const selected = await screen.findAllByRole('tab', { selected: true });
		expect(selected.length).toBeGreaterThan(0);
		selected.forEach((tab) => expect(tab).toHaveTextContent(/friends/i));
		expect(await screen.findByRole('link', { name: 'Bob' })).toBeInTheDocument();

		// Picking another tab really switches (the ?tab=friends link no longer pins Friends).
		fireEvent.click(screen.getAllByRole('tab', { name: /posts/i })[0]);
		await waitFor(() => screen.getAllByRole('tab', { selected: true }).forEach((tab) => expect(tab).toHaveTextContent(/posts/i)));
	});
});

describe('Profile cache sync after edits and error handling', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('keeps saved profile edits when leaving and returning within the 5-minute query cache window', async () => {
		let serverProfile = {
			_id: 'user-a',
			name: 'Alice Smith',
			firstName: 'Alice',
			lastName: 'Smith',
			bio: 'Old bio',
			skillLevel: 'C Level',
			preferredPlay: 'Doubles',
			racket: 'Astrox 77',
			homeUniversity: 'George Mason University',
			friends: [],
		};

		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === '/api/profile' && opts.method === 'PUT') {
				const patch = JSON.parse(opts.body);
				serverProfile = { ...serverProfile, ...patch };
				return { ok: true, status: 200, json: async () => ({ ...serverProfile }) };
			}
			if (url === '/api/profile') {
				return { ok: true, status: 200, json: async () => ({ ...serverProfile }) };
			}
			if (url === '/api/forum/user/user-a') {
				return { ok: true, status: 200, json: async () => [] };
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		const qc = new QueryClient({
			defaultOptions: { queries: { retry: false, staleTime: 1000 * 60 * 5 } },
		});
		const mountProfile = () =>
			render(
				<QueryClientProvider client={qc}>
					<AuthContext.Provider value={{ user: currentUser, setUser: vi.fn(), setToastMessage: vi.fn() }}>
						<MemoryRouter initialEntries={['/profile']}>
							<Routes>
								<Route path="/profile/:id?" element={<Profile />} />
							</Routes>
						</MemoryRouter>
					</AuthContext.Provider>
				</QueryClientProvider>
			);

		const firstMount = mountProfile();
		expect(await screen.findByText('Old bio')).toBeInTheDocument();

		fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
		const bioField = await screen.findByLabelText(/Bio/i);
		fireEvent.change(bioField, { target: { value: 'Updated bio text' } });
		fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

		await waitFor(() => expect(qc.getQueryData(['profile', 'user-a'])?.bio).toBe('Updated bio text'));
		expect(await screen.findByText('Updated bio text', { ignore: 'textarea' })).toBeInTheDocument();

		// Simulate navigating away and coming back while the 5-minute cache is still active
		firstMount.unmount();
		mountProfile();

		expect(await screen.findByText('Updated bio text')).toBeInTheDocument();
		fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
		expect(await screen.findByLabelText(/Bio/i)).toHaveValue('Updated bio text');
	});

	it('shows the server error message when saving fails and clears it on retry', async () => {
		let attempt = 0;
		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === '/api/profile' && opts.method === 'PUT') {
				attempt += 1;
				if (attempt === 1) {
					const err = new Error('Bio is too long.');
					err.status = 400;
					throw err;
				}
				const patch = JSON.parse(opts.body);
				return { ok: true, status: 200, json: async () => ({ _id: 'user-a', ...patch, friends: [] }) };
			}
			if (url === '/api/profile') {
				return {
					ok: true,
					status: 200,
					json: async () => ({ _id: 'user-a', name: 'Alice Smith', firstName: 'Alice', lastName: 'Smith', bio: 'Hello', friends: [] }),
				};
			}
			if (url === '/api/forum/user/user-a') return { ok: true, status: 200, json: async () => [] };
			return { ok: true, status: 200, json: async () => ({}) };
		});

		renderProfile(['/profile']);
		await screen.findByText('Hello');

		fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
		fireEvent.click(await screen.findByRole('button', { name: /Save Changes/i }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Bio is too long.');

		fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
		await waitFor(() => {
			expect(screen.queryByRole('alert')).not.toBeInTheDocument();
		});
		// Re-open edit form to verify the error state itself was cleared
		fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
		expect(await screen.findByLabelText(/Bio/i)).toBeInTheDocument();
		expect(screen.queryByRole('alert')).not.toBeInTheDocument();
	});

	it('keeps unsaved edits in the form when uploading a photo or receiving a live profileUpdated event', async () => {
		const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-avatar');
		const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
		let savedPayload = null;
		let serverProfile = {
			_id: 'user-a',
			name: 'Alice Smith',
			firstName: 'Alice',
			lastName: 'Smith',
			bio: 'Original bio',
			profilePic: 'https://cdn.example/old.jpg',
			coverPic: 'https://cdn.example/cover.jpg',
			friends: [],
		};

		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === '/api/upload/image' && opts.method === 'POST') {
				serverProfile = { ...serverProfile, profilePic: 'https://cdn.example/new-avatar.jpg' };
				return { ok: true, status: 200, json: async () => ({ user: { ...serverProfile } }) };
			}
			if (url === '/api/profile' && opts.method === 'PUT') {
				savedPayload = JSON.parse(opts.body);
				serverProfile = { ...serverProfile, ...savedPayload };
				return { ok: true, status: 200, json: async () => ({ ...serverProfile }) };
			}
			if (url === '/api/profile') {
				return { ok: true, status: 200, json: async () => ({ ...serverProfile }) };
			}
			if (url === '/api/forum/user/user-a') return { ok: true, status: 200, json: async () => [] };
			return { ok: true, status: 200, json: async () => ({}) };
		});

		try {
			const { container } = renderProfile(['/profile']);
			await screen.findByText('Original bio');

			fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
			const bioField = await screen.findByLabelText(/Bio/i);
			fireEvent.change(bioField, { target: { value: 'Unsaved draft bio' } });

			// Upload a new profile picture while editing
			const fileInputs = container.querySelectorAll('input[type="file"]');
			const profileFileInput = fileInputs[fileInputs.length - 1];
			fireEvent.change(profileFileInput, {
				target: { files: [new File(['img'], 'avatar.jpg', { type: 'image/jpeg' })] },
			});
			fireEvent.click(await screen.findByRole('button', { name: 'Apply cropped photo' }));

			await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/upload/image', expect.objectContaining({ method: 'POST' })));
			expect(screen.getByLabelText(/Bio/i)).toHaveValue('Unsaved draft bio');

			// Another tab changes the name, the photo and the bio while this form is still open
			act(() => {
				emitSocket('profileUpdated', { _id: 'user-a', name: 'Alicia Jones', profilePic: 'https://cdn.example/other-tab.jpg', bio: 'Remote change' });
			});
			expect(screen.getByLabelText(/Bio/i)).toHaveValue('Unsaved draft bio');

			// Saving sends only what was changed here, so the other tab's name and photo stay
			fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
			await waitFor(() => expect(savedPayload).not.toBeNull());
			expect(savedPayload.bio).toBe('Unsaved draft bio');
			for (const field of ['name', 'firstName', 'lastName', 'profilePic', 'coverPic']) expect(savedPayload).not.toHaveProperty(field);
		} finally {
			createUrlSpy.mockRestore();
			revokeUrlSpy.mockRestore();
		}
	});

	it('updates firstName and lastName when a live profileUpdated carries a new name without them', async () => {
		let savedPayload = null;
		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === '/api/profile' && opts.method === 'PUT') {
				savedPayload = JSON.parse(opts.body);
				return { ok: true, status: 200, json: async () => ({ _id: 'user-a', ...savedPayload, friends: [] }) };
			}
			if (url === '/api/profile') {
				return {
					ok: true,
					status: 200,
					json: async () => ({
						_id: 'user-a',
						name: 'Alice Smith',
						firstName: 'Alice',
						lastName: 'Smith',
						bio: 'Old bio',
						friends: [],
					}),
				};
			}
			if (url === '/api/forum/user/user-a') return { ok: true, status: 200, json: async () => [] };
			return { ok: true, status: 200, json: async () => ({}) };
		});

		renderProfile(['/profile']);
		await screen.findByText('Old bio');

		// Public broadcast updates name without private firstName/lastName fields
		act(() => {
			emitSocket('profileUpdated', { _id: 'user-a', name: 'Alicia Jones' });
		});

		fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
		expect(await screen.findByLabelText(/First Name/i)).toHaveValue('Alicia');
		expect(screen.getByLabelText(/Last Name/i)).toHaveValue('Jones');

		fireEvent.change(screen.getByLabelText(/Bio/i), { target: { value: 'Updated bio' } });
		fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

		await waitFor(() => expect(savedPayload).not.toBeNull());
		// The name wasn't edited here, so it isn't sent and the new one stays.
		expect(savedPayload.bio).toBe('Updated bio');
		expect(savedPayload).not.toHaveProperty('name');
		expect(savedPayload).not.toHaveProperty('firstName');
	});

	it('sends the whole name when one part of it is edited', async () => {
		let savedPayload = null;
		const alice = { _id: 'user-a', name: 'Alice Smith', firstName: 'Alice', lastName: 'Smith', bio: 'Old bio', skillLevel: 'C Level', preferredPlay: 'Any', racket: '', homeUniversity: '', hideFromSearch: false, friends: [] };
		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === '/api/profile' && opts.method === 'PUT') savedPayload = JSON.parse(opts.body);
			if (url === '/api/profile') return { ok: true, status: 200, json: async () => ({ ...alice, ...savedPayload }) };
			return { ok: true, status: 200, json: async () => [] };
		});

		renderProfile(['/profile']);
		await screen.findByText('Old bio');
		fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
		fireEvent.change(await screen.findByLabelText(/Last Name/i), { target: { value: 'Jones' } });
		fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

		await waitFor(() => expect(savedPayload).toEqual({ firstName: 'Alice', lastName: 'Jones', name: 'Alice Jones' }));
	});

	it('keeps friend button and bookmarks up to date when returning within the 5-minute query cache window', async () => {
		let bobServerStatus = 'none';
		let aliceBookmarks = [];
		apiFetch.mockImplementation(async (url, opts = {}) => {
			if (url === '/api/friends/request' && opts.method === 'POST') {
				bobServerStatus = 'request_sent';
				return { ok: true, status: 200, json: async () => ({ message: 'Friend request sent' }) };
			}
			if (url === '/api/profile/user-b') {
				return { ok: true, status: 200, json: async () => ({ _id: 'user-b', name: 'Bob', friendshipStatus: bobServerStatus, friends: [] }) };
			}
			if (url === '/api/profile') {
				return { ok: true, status: 200, json: async () => ({ _id: 'user-a', name: 'Alice', friends: [], bookmarkedPosts: [...aliceBookmarks], savedPosts: [...aliceBookmarks] }) };
			}
			if (url === '/api/forum/user/user-b') {
				return { ok: true, status: 200, json: async () => [{ _id: 'bp1', authorId: 'user-b', title: 'Bob Post' }] };
			}
			return { ok: true, status: 200, json: async () => ({}) };
		});

		const qc = new QueryClient({
			defaultOptions: { queries: { retry: false, staleTime: 1000 * 60 * 5 } },
		});
		const mountBob = () =>
			render(
				<QueryClientProvider client={qc}>
					<AuthContext.Provider value={{ user: currentUser, setUser: vi.fn(), setToastMessage: vi.fn() }}>
						<MemoryRouter initialEntries={['/profile/user-b']}>
							<Routes>
								<Route path="/profile/:id?" element={<Profile />} />
							</Routes>
						</MemoryRouter>
					</AuthContext.Provider>
				</QueryClientProvider>
			);

		// 1. Add friend via button, then leave and return within 5 minutes
		const first = mountBob();
		fireEvent.click(await screen.findByRole('button', { name: 'Add friend for Bob' }));
		expect(await screen.findByRole('button', { name: 'Request Sent, tap to cancel friend request to Bob' })).toBeInTheDocument();
		await waitFor(() => expect(qc.getQueryData(['profile', 'user-b'])?.friendshipStatus).toBe('request_sent'));

		// 2. Toggle bookmark on Bob's post
		aliceBookmarks = ['bp1'];
		fireEvent.click(screen.getByTestId('profile-bookmark-bp1'));
		expect(screen.getByTestId('profile-bookmark-bp1')).toHaveTextContent('Unsave Post');

		// 3. Receive live friendRequestAccepted event, then leave and return within 5 minutes
		bobServerStatus = 'friends';
		act(() => {
			emitSocket('friendRequestAccepted', { userId: 'user-b' });
		});
		expect(await screen.findByRole('button', { name: 'Friends for Bob' })).toBeInTheDocument();

		first.unmount();

		// Returning within 5 minutes must reflect both the friend status and bookmark state
		mountBob();
		expect(await screen.findByRole('button', { name: 'Friends for Bob' })).toBeInTheDocument();
		expect(await screen.findByTestId('profile-bookmark-bp1')).toHaveTextContent('Unsave Post');
	});
});
