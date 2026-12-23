import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PostCard from './PostCard';
import { createAppTheme } from '../theme';
import { BrowserRouter } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import apiFetch from '../utils/api';
import socket from '../utils/socket';
import { toast } from 'react-hot-toast';

// Mock the API calls and navigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate
    };
});

vi.mock('../utils/api', () => ({
    default: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ reactions: [] })
    })
}));

vi.mock('react-hot-toast', () => ({
    toast: Object.assign(vi.fn(), {
        success: vi.fn(),
        error: vi.fn(),
    }),
}));

describe('PostCard Component QA Tests', () => {
    const mockPost = {
        _id: 'post-123',
        authorId: 'user-123',
        authorName: 'Test Author',
        title: 'Test Post Title',
        content: 'This is a test post content',
        createdAt: new Date().toISOString(),
        likes: ['user-123'],
        comments: []
    };

    const mockUser = { id: 'user-123', name: 'Test Author' };
    
    const renderWithContext = (post, user, extraProps = {}) => {
        return render(
            <AuthContext.Provider value={{ user, token: 'fake-token' }}>
                <BrowserRouter>
                    <PostCard post={post} currentUser={user} onLike={vi.fn()} onComment={vi.fn()} {...extraProps} />
                </BrowserRouter>
            </AuthContext.Provider>
        );
    };

    it('renders the post title and content correctly', () => {
        renderWithContext(mockPost, mockUser);
        expect(screen.getByText('Test Post Title')).toBeInTheDocument();
        expect(screen.getByText('This is a test post content')).toBeInTheDocument();
    });

    it('prevents text selection during rapid double clicking', () => {
        const { container } = renderWithContext(mockPost, mockUser);
        const cardArea = container.querySelector(`#post-${mockPost._id}`);
        expect(cardArea).toHaveStyle({ userSelect: 'none' });
    });

    it('renders pinned megathread badge when post.isPinned is true', () => {
        const pinnedPost = { ...mockPost, isPinned: true };
        renderWithContext(pinnedPost, mockUser);
        expect(screen.getByText('Pinned')).toBeInTheDocument();
    });

    it('renders Facebook-style reaction emoji cluster and total count', () => {
        const postWithReactions = {
            ...mockPost,
            reactions: [
                { userId: 'user-123', emoji: '👍' },
                { userId: 'user-456', emoji: '👍' },
                { userId: 'user-789', emoji: '❤️' },
            ],
        };
        renderWithContext(postWithReactions, mockUser);
        const reactionsBtn = screen.getByTestId('view-reactions-btn');
        expect(within(reactionsBtn).getByText('👍')).toBeInTheDocument();
        expect(within(reactionsBtn).getByText('❤️')).toBeInTheDocument();
        expect(within(reactionsBtn).getByText('3')).toBeInTheDocument();
    });

    it('toggles comment accordion when Comment button is clicked', () => {
        renderWithContext(mockPost, mockUser);
        const commentButton = screen.getByRole('button', { name: /Comment/i });
        expect(commentButton).toBeInTheDocument();
        commentButton.click();
    });

    it('renders Facebook Reaction cluster (👍, ❤️, 😂)', () => {
        const postWithTrio = {
            ...mockPost,
            reactions: [
                { userId: 'user-1', emoji: '👍', reactionType: 'like' },
                { userId: 'user-2', emoji: '👍', reactionType: 'like' },
                { userId: 'user-3', emoji: '❤️', reactionType: 'love' },
                { userId: 'user-4', emoji: '😂', reactionType: 'haha' },
            ],
        };
        renderWithContext(postWithTrio, mockUser);
        const reactionsBtn = screen.getByTestId('view-reactions-btn');
        expect(within(reactionsBtn).getByText('👍')).toBeInTheDocument();
        expect(within(reactionsBtn).getByText('❤️')).toBeInTheDocument();
        expect(within(reactionsBtn).getByText('😂')).toBeInTheDocument();
        expect(within(reactionsBtn).getByText('4')).toBeInTheDocument();
    });

    it('renders category badge when category is specified', () => {
        const postWithCategory = {
            ...mockPost,
            category: 'match_result',
        };
        renderWithContext(postWithCategory, mockUser);
        expect(screen.getByText('Match Result')).toBeInTheDocument();
    });

    it('renders match scorecard banner when matchDetails are provided', () => {
        const postWithScorecard = {
            ...mockPost,
            category: 'match_result',
            matchDetails: {
                partner: 'Alex Wong',
                opponents: ['David Kim', 'Chris Lee'],
                score: '21-19, 18-21, 22-20',
                court: 'RAC Court 1',
                winner: 'Team Us',
            },
        };
        renderWithContext(postWithScorecard, mockUser);
        expect(screen.getByText('Match Scorecard')).toBeInTheDocument();
        expect(screen.getByText('21-19, 18-21, 22-20')).toBeInTheDocument();
        expect(screen.getByText('Court: RAC Court 1')).toBeInTheDocument();
        expect(screen.getByText('Winner: Team Us')).toBeInTheDocument();
        expect(screen.getByText(/Alex Wong/)).toBeInTheDocument();
        expect(screen.getByText(/David Kim, Chris Lee/)).toBeInTheDocument();
    });

    it('renders Like label on primary reaction button when user has not reacted', () => {
        renderWithContext(mockPost, mockUser);
        const reactButton = screen.getByRole('button', { name: /React to post/i });
        expect(reactButton).toBeInTheDocument();
        expect(screen.getByText('Like')).toBeInTheDocument();
    });

    it('renders active reaction label on primary button when user has reacted with Love', () => {
        const reactedPost = {
            ...mockPost,
            reactions: [
                { userId: mockUser.id, emoji: '❤️', reactionType: 'love' }
            ],
        };
        renderWithContext(reactedPost, mockUser);
        const reactButton = screen.getByRole('button', { name: /React to post/i });
        expect(within(reactButton).getByText('Love')).toBeInTheDocument();
        expect(within(reactButton).getByText('❤️')).toBeInTheDocument();
    });

    it('renders active reaction label on primary button when user has reacted with Haha', () => {
        const reactedPost = {
            ...mockPost,
            reactions: [
                { userId: mockUser.id, emoji: '😂', reactionType: 'haha' }
            ],
        };
        renderWithContext(reactedPost, mockUser);
        const reactButton = screen.getByRole('button', { name: /React to post/i });
        expect(within(reactButton).getByText('Haha')).toBeInTheDocument();
        expect(within(reactButton).getByText('😂')).toBeInTheDocument();
    });

    it('supports user objects with _id instead of id for reaction detection', () => {
        const userWithMongoId = { _id: 'mongo-user-456', name: 'Mongo User' };
        const reactedPost = {
            ...mockPost,
            reactions: [
                { userId: 'mongo-user-456', emoji: '❤️', reactionType: 'love' }
            ],
        };
        renderWithContext(reactedPost, userWithMongoId);
        const reactButton = screen.getByRole('button', { name: /React to post/i });
        expect(within(reactButton).getByText('Love')).toBeInTheDocument();
        expect(within(reactButton).getByText('❤️')).toBeInTheDocument();
    });

    it('renders scorecard banner when matchDetails only contains winner', () => {
        const postWithWinnerOnly = {
            ...mockPost,
            category: 'match_result',
            matchDetails: {
                winner: 'Challenger Duo',
            },
        };
        renderWithContext(postWithWinnerOnly, mockUser);
        expect(screen.getByText('Match Scorecard')).toBeInTheDocument();
        expect(screen.getByText('Winner: Challenger Duo')).toBeInTheDocument();
    });

    it('optimistically adds reaction when clicking Like reaction button', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                ...mockPost,
                reactions: [{ userId: mockUser.id, emoji: '👍', reactionType: 'like' }]
            })
        });
        renderWithContext(mockPost, mockUser);
        const reactButton = screen.getByRole('button', { name: /React to post/i });
        fireEvent.click(reactButton);
        await waitFor(() => {
            const reactionsBtn = screen.getByTestId('view-reactions-btn');
            expect(within(reactionsBtn).getByText('👍')).toBeInTheDocument();
            expect(within(reactionsBtn).getByText('1')).toBeInTheDocument();
        });
    });

    it('renders Player Matchmaking banner and allows toggling RSVP for non-author', async () => {
        const otherPlayer = { id: 'other-user-999', name: 'Other Player' };
        const matchmakingPost = {
            ...mockPost,
            category: 'find_partner',
            playerMatchmaking: {
                format: 'Doubles',
                preferredCourt: 'RAC Courts 1-3',
                skillLevelRequired: 'Intermediate',
                slotsNeeded: 2,
                timeWindow: 'Tonight 7:00 PM',
                rsvpList: [],
                isFilled: false
            }
        };

        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                ...matchmakingPost,
                playerMatchmaking: {
                    ...matchmakingPost.playerMatchmaking,
                    rsvpList: [{ userId: otherPlayer.id, userName: otherPlayer.name, status: 'confirmed' }]
                }
            })
        });

        renderWithContext(matchmakingPost, otherPlayer);
        expect(screen.getAllByText('Player Matchmaking').length).toBeGreaterThan(0);
        expect(screen.getByText('RAC Courts 1-3')).toBeInTheDocument();
        expect(screen.getByText('Need 2 more')).toBeInTheDocument();

        const joinBtn = screen.getByRole('button', { name: /\+ Join Rally \(RSVP\)/i });
        fireEvent.click(joinBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/rsvp'), expect.any(Object));
        });
    });

    it('displays Host badge instead of Join Rally button when viewing own matchmaking rally', () => {
        const matchmakingPost = {
            ...mockPost,
            category: 'find_partner',
            playerMatchmaking: {
                format: 'Doubles',
                preferredCourt: 'RAC Courts 1-3',
                skillLevelRequired: 'Intermediate',
                slotsNeeded: 2,
                timeWindow: 'Tonight 7:00 PM',
                rsvpList: [],
                isFilled: false
            }
        };
        renderWithContext(matchmakingPost, mockUser);
        expect(screen.getByText('Host')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /\+ Join Rally/i })).not.toBeInTheDocument();
    });

    it('renders Match Challenge banner and allows non-author to accept challenge', async () => {
        const challengePost = {
            ...mockPost,
            authorId: 'other-user',
            category: 'challenge_match',
            challengeMatch: {
                matchType: 'Ranked Ladder Challenge',
                gameFormat: 'Best of 3 to 21',
                stipulations: 'Bring feathers',
                matchStatus: 'open',
                acceptedBy: []
            }
        };

        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                ...challengePost,
                challengeMatch: {
                    ...challengePost.challengeMatch,
                    matchStatus: 'accepted',
                    acceptedBy: [{ userId: mockUser.id, userName: mockUser.name }]
                }
            })
        });

        renderWithContext(challengePost, mockUser);
        expect(screen.getAllByText('Match Challenge').length).toBeGreaterThan(0);
        expect(screen.getByText('Ranked Ladder Challenge')).toBeInTheDocument();
        expect(screen.getByText('Open Challenge')).toBeInTheDocument();

        const acceptBtn = screen.getByRole('button', { name: /Accept Challenge/i });
        fireEvent.click(acceptBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/accept-challenge'), expect.any(Object));
        });
    });

    it('renders Q&A Forum banner with subtopic and resolved solution status', () => {
        const qaPost = {
            ...mockPost,
            category: 'qa_forum',
            qaDetails: {
                subtopic: 'Rackets & Strings',
                isResolved: true
            }
        };

        renderWithContext(qaPost, mockUser);
        expect(screen.getAllByText('Badminton Q&A').length).toBeGreaterThan(0);
        expect(screen.getByText('Rackets & Strings')).toBeInTheDocument();
        expect(screen.getByText('Solution Accepted')).toBeInTheDocument();
    });

    it('renders Gear Exchange banner with gear specs and price chip', () => {
        const gearPost = {
            ...mockPost,
            category: 'gear_exchange',
            gearDetails: {
                gearType: 'Racket',
                brand: 'Yonex Astrox 100ZZ',
                condition: 'Mint',
                tradeType: 'For Sale',
                price: 180,
                specs: {
                    weightCode: '4U',
                    currentString: 'BG80 @ 27 lbs'
                }
            }
        };

        renderWithContext(gearPost, mockUser);
        expect(screen.getByText(/Racket • Yonex Astrox 100ZZ/i)).toBeInTheDocument();
        expect(screen.getByText('$180')).toBeInTheDocument();
        expect(screen.getByText('Condition: Mint')).toBeInTheDocument();
        expect(screen.getByText('String: BG80 @ 27 lbs')).toBeInTheDocument();
    });

    it('one tap on Share opens the share modal only; Copy Direct Link copies the canonical /post/:id link', async () => {
        const writeTextMock = vi.fn().mockResolvedValue();
        Object.assign(navigator, {
            clipboard: {
                writeText: writeTextMock,
            },
        });

        renderWithContext(mockPost, mockUser);
        const shareBtn = screen.getByRole('button', { name: /^share$/i });
        fireEvent.click(shareBtn);

        // Opening the modal must not copy anything by itself.
        expect(screen.getByTestId('share-modal')).toBeInTheDocument();
        expect(writeTextMock).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId('copy-link-btn'));
        await waitFor(() => {
            expect(writeTextMock).toHaveBeenCalledWith(`${window.location.origin}/post/${mockPost._id}`);
        });
        expect(writeTextMock).toHaveBeenCalledTimes(1);
    });

    it('renders Club Exec badge on author header (win streak chip disabled per UI standards)', () => {
        const authorWithStats = {
            ...mockPost,
            authorRole: 'admin',
            authorStreak: 7
        };

        renderWithContext(authorWithStats, mockUser);
        expect(screen.getByText('Club Exec')).toBeInTheDocument();
        expect(screen.queryByText('⚡ 7 Streak')).not.toBeInTheDocument();
    });

    it('allows a non-author to open Report Post dialog and submit report', async () => {
        const viewerUser = { id: 'viewer-456', name: 'Other Member' };
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ success: true, reportCount: 1 })
        });

        renderWithContext(mockPost, viewerUser);

        // Click 3 dots menu
        const moreBtn = screen.getByRole('button', { name: /more options/i });
        fireEvent.click(moreBtn);

        // Click Report Post in menu
        const reportOption = screen.getByRole('menuitem', { name: /Report Post/i });
        fireEvent.click(reportOption);

        // Dialog should be open
        expect(screen.getByText(/Report Community Post/i)).toBeInTheDocument();
        expect(screen.getByText(/Help keep our badminton community safe/i)).toBeInTheDocument();

        // Submit report
        const submitBtn = screen.getByRole('button', { name: /Submit Report/i });
        fireEvent.click(submitBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(
                expect.stringContaining(`/api/forum/${mockPost._id}/report`),
                expect.objectContaining({
                    method: 'POST',
                    body: expect.stringContaining('spam_advertising')
                })
            );
        });
    });

    it('lets any logged-in user save a post from the 3-dots menu', async () => {
        const viewerUser = { id: 'viewer-456', name: 'Other Member' };
        const onBookmarkToggle = vi.fn();
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ isBookmarked: true, bookmarkedPosts: [mockPost._id] })
        });

        renderWithContext(mockPost, viewerUser, { isBookmarked: false, onBookmarkToggle });

        fireEvent.click(screen.getByRole('button', { name: /more options/i }));
        fireEvent.click(screen.getByRole('menuitem', { name: /Save Post/i }));

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(
                `/api/forum/${mockPost._id}/bookmark`,
                expect.objectContaining({ method: 'PUT' })
            );
            expect(onBookmarkToggle).toHaveBeenCalledWith(true);
        });
    });

    it('shows Unsave Post for an already-saved post and un-saves it', async () => {
        const onBookmarkToggle = vi.fn();
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ isBookmarked: false, bookmarkedPosts: [] })
        });

        renderWithContext(mockPost, mockUser, { isBookmarked: true, onBookmarkToggle });

        fireEvent.click(screen.getByRole('button', { name: /more options/i }));
        fireEvent.click(screen.getByRole('menuitem', { name: /Unsave Post/i }));

        await waitFor(() => expect(onBookmarkToggle).toHaveBeenCalledWith(false));
    });

    it('does not offer post actions (incl. Save Post) to logged-out visitors', () => {
        renderWithContext(mockPost, null);
        expect(screen.queryByRole('button', { name: /more options/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: /Save Post/i })).not.toBeInTheDocument();
    });

    it('supports compact feed density mode and renders with post-card-compact testid', () => {
        renderWithContext(mockPost, mockUser, { compact: true });
        expect(screen.getByTestId('post-card-compact')).toBeInTheDocument();
    });

    it('renders comfortable mode by default with post-card-comfortable testid', () => {
        renderWithContext(mockPost, mockUser, { compact: false });
        expect(screen.getByTestId('post-card-comfortable')).toBeInTheDocument();
    });

    // ── Phase 6: Real-Time Presence, Collage Grid ─────────────────────────────

    it('renders online presence badge when isAuthorOnline is true', () => {
        renderWithContext(mockPost, mockUser, { isAuthorOnline: true });
        expect(screen.getByTestId('author-online-indicator')).toBeInTheDocument();
    });

    it('does NOT render online badge when isAuthorOnline is false (default)', () => {
        renderWithContext(mockPost, mockUser);
        expect(screen.queryByTestId('author-online-indicator')).not.toBeInTheDocument();
    });

    it('renders single image as full-width hero (collage-grid-1)', () => {
        const postWithOneImage = {
            ...mockPost,
            mediaUrls: ['https://example.com/photo1.jpg']
        };
        renderWithContext(postWithOneImage, mockUser);
        expect(screen.getByTestId('collage-grid-1')).toBeInTheDocument();
    });

    it('renders 2-image collage grid (collage-grid-2)', () => {
        const postWithTwoImages = {
            ...mockPost,
            mediaUrls: [
                'https://example.com/photo1.jpg',
                'https://example.com/photo2.jpg'
            ]
        };
        renderWithContext(postWithTwoImages, mockUser);
        expect(screen.getByTestId('collage-grid-2')).toBeInTheDocument();
    });

    it('renders 3-image collage grid (collage-grid-3)', () => {
        const postWithThreeImages = {
            ...mockPost,
            mediaUrls: [
                'https://example.com/photo1.jpg',
                'https://example.com/photo2.jpg',
                'https://example.com/photo3.jpg'
            ]
        };
        renderWithContext(postWithThreeImages, mockUser);
        expect(screen.getByTestId('collage-grid-3')).toBeInTheDocument();
    });

    it('renders 4+ image collage with "+N more" overlay (collage-grid-4)', () => {
        const postWithSixImages = {
            ...mockPost,
            mediaUrls: [
                'https://example.com/photo1.jpg',
                'https://example.com/photo2.jpg',
                'https://example.com/photo3.jpg',
                'https://example.com/photo4.jpg',
                'https://example.com/photo5.jpg',
                'https://example.com/photo6.jpg'
            ]
        };
        renderWithContext(postWithSixImages, mockUser);
        expect(screen.getByTestId('collage-grid-4')).toBeInTheDocument();
        expect(screen.getByText('+2 more')).toBeInTheDocument();
    });

    it('opens lightbox with download button when clicking collage image', () => {
        const postWithImage = {
            ...mockPost,
            mediaUrls: ['https://example.com/photo1.jpg']
        };
        renderWithContext(postWithImage, mockUser);
        const cell = screen.getByTestId('collage-grid-1');
        fireEvent.click(cell);
        expect(screen.getByTestId('download-photo-btn')).toBeInTheDocument();
    });

    // ── Phase 7: Interactive Reactions, Who Reacted Modal & Badges ───────────

    it('renders view-reactions-btn and opens Who Reacted modal on click', () => {
        const postWithReactions = {
            ...mockPost,
            reactions: [
                { userId: 'u-1', userName: 'Alex', emoji: '💥', reactionType: 'smash' },
                { userId: 'u-2', userName: 'Ben', emoji: '🧊', reactionType: 'ice_drop' }
            ]
        };
        renderWithContext(postWithReactions, mockUser);

        const viewReactionsBtn = screen.getByTestId('view-reactions-btn');
        expect(viewReactionsBtn).toBeInTheDocument();
        expect(viewReactionsBtn).toHaveTextContent('2');

        fireEvent.click(viewReactionsBtn);
        expect(screen.getByTestId('likes-modal')).toBeInTheDocument();
        expect(screen.getByText('Post Reactions')).toBeInTheDocument();
    });

    it('keeps synthetic gamification badges disabled per UI content standards', () => {
        const gamifiedPost = {
            ...mockPost,
            authorBadges: ['smash_master', 'clutch_performer', 'community_guide', 'top_contributor']
        };
        renderWithContext(gamifiedPost, mockUser);

        expect(screen.queryByTestId('badge-smash-master')).not.toBeInTheDocument();
        expect(screen.queryByText('Smash Master')).not.toBeInTheDocument();

        expect(screen.queryByTestId('badge-clutch-performer')).not.toBeInTheDocument();
        expect(screen.queryByText('Clutch Performer')).not.toBeInTheDocument();

        expect(screen.queryByTestId('badge-community-guide')).not.toBeInTheDocument();
        expect(screen.queryByText('Community Guide')).not.toBeInTheDocument();
    });

    // ── Milestone 2: J1 Facebook Reactions Dock ─────────────────────────────

    it('reveals 6 Facebook reactions in dock on hover and allows reacting with Love', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                ...mockPost,
                reactions: [{ userId: mockUser.id, emoji: '❤️', reactionType: 'love' }]
            })
        });

        const { container } = renderWithContext(mockPost, mockUser);
        const reactBtn = screen.getByRole('button', { name: /React to post/i });
        const reactionBox = reactBtn.closest('.MuiBox-root');

        // Hover over the reaction box to trigger the dock
        fireEvent.mouseEnter(reactionBox || container);

        const dock = await screen.findByTestId('reactions-dock');
        expect(dock).toBeInTheDocument();
        expect(within(dock).getByText('👍')).toBeInTheDocument();
        expect(within(dock).getByText('❤️')).toBeInTheDocument();
        expect(within(dock).getByText('😡')).toBeInTheDocument();
        expect(within(dock).getByText('😮')).toBeInTheDocument();
        expect(within(dock).getByText('😂')).toBeInTheDocument();
        expect(within(dock).getByText('😢')).toBeInTheDocument();

        // Click Love reaction
        const loveBtn = within(dock).getByRole('button', { name: /React with Love/i });
        fireEvent.click(loveBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(
                expect.stringContaining(`/api/forum/${mockPost._id}/react`),
                expect.objectContaining({
                    method: 'POST',
                    body: JSON.stringify({ emoji: '❤️' })
                })
            );
            expect(within(reactBtn).getByText('❤️')).toBeInTheDocument();
            expect(within(reactBtn).getByText('Love')).toBeInTheDocument();
        });
    });

    it('updates reactions in real-time when socket reactionUpdated event is emitted', async () => {
        renderWithContext(mockPost, mockUser);

        // Emit reactionUpdated on client socket
        socket.emit('reactionUpdated', {
            postId: mockPost._id,
            reactions: [
                { userId: 'u-1', emoji: '❤️', reactionType: 'love' },
                { userId: 'u-2', emoji: '😮', reactionType: 'wow' }
            ],
            action: 'added'
        });

        // Trigger the socket callback registered in PostCard
        const listeners = socket.listeners ? socket.listeners('reactionUpdated') : [];
        if (listeners.length > 0) {
            listeners.forEach(fn => fn({
                postId: mockPost._id,
                reactions: [
                    { userId: 'u-1', emoji: '❤️', reactionType: 'love' },
                    { userId: 'u-2', emoji: '😮', reactionType: 'wow' }
                ]
            }));
        }

        await waitFor(() => {
            const reactionsBtn = screen.getByTestId('view-reactions-btn');
            expect(reactionsBtn).toHaveTextContent('2');
        });
    });

    // ── Milestone 2: J5 Post Pinning Hierarchy ──────────────────────────────

    it('allows admin user to toggle pin megathread from 3-dots card menu', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ message: 'Post pin toggled', isPinned: true })
        });

        const adminUser = { ...mockUser, role: 'admin' };
        renderWithContext(mockPost, adminUser);

        const moreBtn = screen.getByRole('button', { name: /more options/i });
        fireEvent.click(moreBtn);

        const pinOption = screen.getByRole('menuitem', { name: /Pin Megathread/i });
        expect(pinOption).toBeInTheDocument();
        fireEvent.click(pinOption);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(
                `/api/forum/${mockPost._id}/pin`,
                expect.objectContaining({ method: 'PUT' })
            );
        });
    });
    it('hides pin megathread option for non-admin author', () => {
        renderWithContext(mockPost, mockUser);
        const moreBtn = screen.getByRole('button', { name: /more options/i });
        fireEvent.click(moreBtn);
        expect(screen.queryByRole('menuitem', { name: /Pin Megathread/i })).not.toBeInTheDocument();
    });


    // ── Milestone 2: J6 Audience Privacy Indicators ─────────────────────────

    it('renders audience privacy icons (Public, Friends Only, Only Me) with tooltips', () => {
        const publicPost = { ...mockPost, visibility: 'PUBLIC' };
        const { unmount: unmount1 } = renderWithContext(publicPost, mockUser);
        expect(screen.getByLabelText(/Privacy: Public/i)).toBeInTheDocument();
        unmount1();

        const friendsPost = { ...mockPost, visibility: 'FRIENDS_ONLY' };
        const { unmount: unmount2 } = renderWithContext(friendsPost, mockUser);
        expect(screen.getByLabelText(/Privacy: Friends Only/i)).toBeInTheDocument();
        unmount2();

        const privatePost = { ...mockPost, visibility: 'ONLY_ME' };
        renderWithContext(privatePost, mockUser);
        expect(screen.getByLabelText(/Privacy: Only Me/i)).toBeInTheDocument();
    });

    // ── Milestone 2: J7 ShareModal & Quote Preview Card ─────────────────────

    it('renders quote preview card when post is a repost of originalPost', () => {
        const repost = {
            ...mockPost,
            _id: 'repost-999',
            title: 'My thoughts on tournament',
            content: 'Great event announced by the club!',
            originalPostId: 'orig-post-1',
            originalPost: {
                _id: 'orig-post-1',
                authorName: 'President Alex',
                title: 'Spring Open 2026 Announcement',
                content: 'Full bracket and registration details inside.',
                category: 'meetup_rally'
            }
        };

        renderWithContext(repost, mockUser);

        const quoteCard = screen.getByTestId('post-quote-card');
        expect(quoteCard).toBeInTheDocument();
        expect(within(quoteCard).getByText('President Alex')).toBeInTheDocument();
        expect(within(quoteCard).getByText('Spring Open 2026 Announcement')).toBeInTheDocument();
        expect(within(quoteCard).getByText(/Full bracket and registration details/)).toBeInTheDocument();
    });

    it('opens ShareModal dialog when clicking share button', () => {
        renderWithContext(mockPost, mockUser);
        const shareBtn = screen.getByRole('button', { name: /share/i });
        fireEvent.click(shareBtn);

        expect(screen.getByTestId('share-modal')).toBeInTheDocument();
        expect(screen.getByText('Share Post')).toBeInTheDocument();
    });

    // ── Milestone 2: J9 Post Edit Transparency ──────────────────────────────

    it('renders (Edited) badge with tooltip when post.isEdited is true', () => {
        const editedPost = {
            ...mockPost,
            isEdited: true,
            editedAt: new Date().toISOString()
        };

        renderWithContext(editedPost, mockUser);
        const editedBadge = screen.getByTestId('post-edited-badge');
        expect(editedBadge).toBeInTheDocument();
        expect(editedBadge).toHaveTextContent('(Edited)');
    });

    it('allows author to edit post content and change audience privacy visibility', async () => {
        apiFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                ...mockPost,
                title: 'Updated Post Title',
                content: 'Updated post content body',
                visibility: 'FRIENDS_ONLY',
                isEdited: true
            })
        });

        renderWithContext(mockPost, mockUser);

        const menuBtn = screen.getByRole('button', { name: /more options/i });
        fireEvent.click(menuBtn);

        const editOption = screen.getByText(/edit post/i);
        fireEvent.click(editOption);

        expect(screen.getByLabelText(/edit title/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/edit details/i)).toBeInTheDocument();
        const audienceSelect = screen.getByLabelText(/edit audience privacy/i);
        expect(audienceSelect).toBeInTheDocument();

        const saveBtn = screen.getByRole('button', { name: /save changes/i });
        fireEvent.click(saveBtn);

        await waitFor(() => {
            expect(apiFetch).toHaveBeenCalledWith(
                `/api/forum/${mockPost._id}`,
                expect.objectContaining({
                    method: 'PUT',
                    body: expect.stringContaining('"visibility":"PUBLIC"')
                })
            );
        });
    });

    // ── Milestone 4: Community Matchmaking, RSVP Waitlists & Scheduled Matches ──

    it('renders RSVP waitlist roster chip and user waitlist position', () => {
        const waitlistPost = {
            ...mockPost,
            authorId: 'host-user',
            category: 'meetup_rally',
            playerMatchmaking: {
                format: 'Doubles',
                slotsNeeded: 1,
                rsvpList: [
                    { userId: 'player-1', userName: 'Player 1', status: 'confirmed' },
                    { userId: mockUser.id, userName: mockUser.name, status: 'waitlist' },
                    { userId: 'player-3', userName: 'Player 3', status: 'waitlist' }
                ],
                isFilled: true
            }
        };

        renderWithContext(waitlistPost, mockUser);
        expect(screen.getByTestId('waitlist-roster-chip')).toHaveTextContent('Waitlist (2)');
        expect(screen.getByTestId('user-waitlist-status')).toHaveTextContent('In Waitlist (Position #1)');
        expect(screen.getByRole('button', { name: /Leave Waitlist/i })).toBeInTheDocument();
    });

    it('renders Join Waitlist button when confirmed slots are filled', () => {
        const fullPost = {
            ...mockPost,
            authorId: 'host-user',
            category: 'meetup_rally',
            playerMatchmaking: {
                format: 'Singles',
                slotsNeeded: 1,
                rsvpList: [
                    { userId: 'player-1', userName: 'Player 1', status: 'confirmed' }
                ],
                isFilled: true
            }
        };

        const spectatorUser = { id: 'spectator-999', name: 'New Spectator' };
        renderWithContext(fullPost, spectatorUser);
        expect(screen.getByRole('button', { name: /⏳ Join Waitlist/i })).toBeInTheDocument();
    });

    it('renders Scheduled Match badge and linked match link when challenge is accepted', () => {
        const scheduledPost = {
            ...mockPost,
            authorId: 'host-user',
            category: 'challenge_match',
            challengeMatch: {
                matchType: 'Competitive Ranked',
                gameFormat: 'Best of 3 to 21',
                matchStatus: 'accepted',
                linkedMatchId: '660000000000000000000999',
                challengerTeam: [{ userId: 'host-user', userName: 'Host' }],
                acceptedBy: [{ userId: mockUser.id, userName: mockUser.name }]
            }
        };

        renderWithContext(scheduledPost, mockUser);
        const badge = screen.getByTestId('scheduled-match-badge');
        expect(badge).toBeInTheDocument();
        expect(badge).toHaveTextContent('Scheduled Match');

        const matchLink = screen.getByTestId('linked-match-link');
        expect(matchLink).toBeInTheDocument();
        expect(matchLink).toHaveTextContent(/View Scheduled Match #000999/i);

        fireEvent.click(matchLink);
        // Scheduled matches are listed as "Upcoming" on the participant's Dashboard
        expect(mockNavigate).toHaveBeenCalledWith('/');
    });

    it('hides the scheduled match link from non-participants', () => {
        const scheduledPost = {
            ...mockPost,
            authorId: 'host-user',
            category: 'challenge_match',
            challengeMatch: {
                matchStatus: 'accepted',
                linkedMatchId: '660000000000000000000999',
                challengerTeam: [{ userId: 'host-user', userName: 'Host' }],
                acceptedBy: [{ userId: 'someone-else', userName: 'Other' }]
            }
        };

        renderWithContext(scheduledPost, { id: 'spectator-999', name: 'Spectator' });
        expect(screen.getByTestId('scheduled-match-badge')).toBeInTheDocument();
        expect(screen.queryByTestId('linked-match-link')).not.toBeInTheDocument();
    });

    it('preserves populated comments in memory cache across re-render updates', () => {
        const populatedPost = {
            ...mockPost,
            comments: [
                { _id: 'comment-1', content: 'Preserved comment', text: 'Preserved comment', authorName: 'Alice' }
            ]
        };

        const { rerender } = renderWithContext(populatedPost, mockUser);

        // Expand comments
        const commentBtn = screen.getByRole('button', { name: /^Comment/i });
        fireEvent.click(commentBtn);
        expect(screen.getByText('Preserved comment')).toBeInTheDocument();

        // Rerender with empty comments array (simulating feed summary re-render)
        const emptyStubPost = {
            ...mockPost,
            comments: []
        };

        rerender(
            <AuthContext.Provider value={{ user: mockUser, token: 'fake-token' }}>
                <BrowserRouter>
                    <PostCard post={emptyStubPost} currentUser={mockUser} onLike={vi.fn()} onComment={vi.fn()} />
                </BrowserRouter>
            </AuthContext.Provider>
        );

        // Comment should remain preserved from cache
        expect(screen.getByText('Preserved comment')).toBeInTheDocument();
    });

    // ── Community audit fixes: delete contract, server error toasts, edit rule, a11y ──
    describe('community audit fixes', () => {
        beforeEach(() => {
            vi.clearAllMocks();
        });

        const openDeleteDialogAndConfirm = () => {
            fireEvent.click(screen.getByRole('button', { name: /more options/i }));
            fireEvent.click(screen.getByRole('menuitem', { name: /Delete Post/i }));
            fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
        };

        it('calls onDelete(postId) and shows a success toast only after the server confirms the delete', async () => {
            const onDelete = vi.fn();
            apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Post deleted' }) });
            renderWithContext(mockPost, mockUser, { onDelete });

            openDeleteDialogAndConfirm();

            await waitFor(() => expect(onDelete).toHaveBeenCalledWith(mockPost._id));
            expect(apiFetch).toHaveBeenCalledWith(
                `/api/forum/${mockPost._id}`,
                expect.objectContaining({ method: 'DELETE' })
            );
            expect(toast.success).toHaveBeenCalledWith('Post deleted');
            expect(toast.error).not.toHaveBeenCalled();
        });

        it('keeps the post, does not call onDelete and shows the server message when the delete fails', async () => {
            const onDelete = vi.fn();
            apiFetch.mockRejectedValueOnce(new Error('You can only delete your own posts.'));
            renderWithContext(mockPost, mockUser, { onDelete });

            openDeleteDialogAndConfirm();

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith('You can only delete your own posts.'));
            expect(onDelete).not.toHaveBeenCalled();
            expect(toast.success).not.toHaveBeenCalled();
            expect(screen.getByText('This is a test post content')).toBeInTheDocument();
        });

        it('treats an offline { ok: false } response as a failed delete', async () => {
            const onDelete = vi.fn();
            apiFetch.mockResolvedValueOnce({ ok: false, status: 0, json: async () => ({ message: 'Network offline' }) });
            renderWithContext(mockPost, mockUser, { onDelete });

            openDeleteDialogAndConfirm();

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Network offline'));
            expect(onDelete).not.toHaveBeenCalled();
        });

        it('disables Save with helper text when both title and body are empty, and allows a body-only edit', async () => {
            apiFetch.mockResolvedValueOnce({
                ok: true,
                json: async () => ({ ...mockPost, title: 'Only body now', content: 'Only body now' }),
            });
            renderWithContext(mockPost, mockUser);

            fireEvent.click(screen.getByRole('button', { name: /more options/i }));
            fireEvent.click(screen.getByText(/edit post/i));

            const titleInput = screen.getByLabelText(/edit title/i);
            const bodyInput = screen.getByLabelText(/edit details/i);
            const saveBtn = screen.getByRole('button', { name: /save changes/i });

            fireEvent.change(titleInput, { target: { value: '   ' } });
            fireEvent.change(bodyInput, { target: { value: '  ' } });
            expect(saveBtn).toBeDisabled();
            expect(screen.getByText(/Add a title or some details before saving/i)).toBeInTheDocument();

            // Title is optional, like when creating a post.
            fireEvent.change(bodyInput, { target: { value: 'Only body now' } });
            expect(saveBtn).not.toBeDisabled();
            expect(screen.queryByText(/Add a title or some details before saving/i)).not.toBeInTheDocument();

            fireEvent.click(saveBtn);
            await waitFor(() => {
                expect(apiFetch).toHaveBeenCalledWith(
                    `/api/forum/${mockPost._id}`,
                    expect.objectContaining({ method: 'PUT' })
                );
            });
            const body = JSON.parse(apiFetch.mock.calls[0][1].body);
            // The server needs a title, so it is filled from the body's first line (same as the composer).
            expect(body.title).toBe('Only body now');
            expect(body.content).toBe('Only body now');
            await waitFor(() => expect(screen.queryByLabelText(/edit title/i)).not.toBeInTheDocument());
        });

        it('keeps the editor open and shows the server message when saving an edit fails', async () => {
            apiFetch.mockRejectedValueOnce(new Error('Post title cannot exceed 200 characters.'));
            renderWithContext(mockPost, mockUser);

            fireEvent.click(screen.getByRole('button', { name: /more options/i }));
            fireEvent.click(screen.getByText(/edit post/i));
            fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Post title cannot exceed 200 characters.'));
            expect(screen.getByLabelText(/edit title/i)).toBeInTheDocument();
        });

        it("shows the server's reason when a report is rejected", async () => {
            apiFetch.mockRejectedValueOnce(new Error('You have already reported this post.'));
            renderWithContext(mockPost, { id: 'viewer-456', name: 'Other Member' });

            fireEvent.click(screen.getByRole('button', { name: /more options/i }));
            fireEvent.click(screen.getByRole('menuitem', { name: /Report Post/i }));
            fireEvent.click(screen.getByRole('button', { name: /Submit Report/i }));

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith('You have already reported this post.'));
            expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/Network error/i));
        });

        it("shows the server's reason and rolls back when an RSVP is rejected", async () => {
            const rallyPost = {
                ...mockPost,
                category: 'meetup_rally',
                playerMatchmaking: { isEnabled: true, slotsNeeded: 2, rsvpList: [], isFilled: false },
            };
            apiFetch.mockRejectedValueOnce(new Error('This rally has already started.'));
            renderWithContext(rallyPost, { id: 'viewer-456', name: 'Other Member' });

            fireEvent.click(screen.getByRole('button', { name: /Join Rally/i }));

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This rally has already started.'));
            expect(screen.getByRole('button', { name: /Join Rally/i })).toBeInTheDocument();
        });

        it("shows the server's reason and reverts the optimistic reaction when reacting fails", async () => {
            apiFetch.mockRejectedValueOnce(new Error('Too many reactions, slow down.'));
            renderWithContext({ ...mockPost, reactions: [] }, mockUser);

            fireEvent.click(screen.getByRole('button', { name: /React to post/i }));

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Too many reactions, slow down.'));
            expect(screen.queryByTestId('view-reactions-btn')).not.toBeInTheDocument();
        });

        it('exposes the audience icon as an image with an accessible name', () => {
            renderWithContext({ ...mockPost, visibility: 'FRIENDS_ONLY' }, mockUser);
            expect(screen.getByRole('img', { name: 'Privacy: Friends Only' })).toBeInTheDocument();
        });

        it('renders the post title as an h3 heading', () => {
            renderWithContext(mockPost, mockUser);
            expect(screen.getByRole('heading', { level: 3, name: 'Test Post Title' })).toBeInTheDocument();
        });
    });

    // ── Two-user live test fixes: edit reset, live RSVP, reaction wipe, privacy, auto-title ──
    describe('two-user live update fixes', () => {
        beforeEach(() => {
            vi.clearAllMocks();
        });

        // Calls every PostCard listener registered for a socket event, inside act().
        const fireSocket = async (event, payload) => {
            const listeners = socket.listeners(event);
            expect(listeners.length).toBeGreaterThan(0);
            await act(async () => {
                listeners.forEach(fn => fn(payload));
            });
        };

        const tree = (post, user) => (
            <AuthContext.Provider value={{ user, token: 'fake-token' }}>
                <BrowserRouter>
                    <PostCard post={post} currentUser={user} />
                </BrowserRouter>
            </AuthContext.Provider>
        );

        const openEditor = () => {
            fireEvent.click(screen.getByRole('button', { name: /more options/i }));
            fireEvent.click(screen.getByText(/edit post/i));
        };

        it('keeps what the author is typing when the post updates live, and saves the typed text', async () => {
            apiFetch.mockResolvedValue({ ok: true, json: async () => ({ ...mockPost, content: 'My new text', isEdited: true }) });
            const { rerender } = render(tree(mockPost, mockUser));
            openEditor();

            fireEvent.change(screen.getByLabelText(/edit details/i), { target: { value: 'My new text' } });

            // Another user reacts: socket event plus the parent re-rendering with a fresh post object.
            await fireSocket('postUpdated', {
                ...mockPost,
                reactions: [{ userId: 'bob', emoji: '❤️' }],
            });
            rerender(tree({ ...mockPost, reactions: [{ userId: 'bob', emoji: '❤️' }] }, mockUser));

            expect(screen.getByLabelText(/edit details/i)).toHaveValue('My new text');
            expect(screen.getByLabelText(/edit title/i)).toHaveValue('Test Post Title');

            fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
            await waitFor(() => {
                const putCall = apiFetch.mock.calls.find(c => c[1]?.method === 'PUT');
                expect(putCall).toBeTruthy();
                expect(JSON.parse(putCall[1].body).content).toBe('My new text');
            });
        });

        it('refreshes a stale auto-title from the new body when editing', async () => {
            const untitled = { ...mockPost, title: 'Old first line', content: 'Old first line\nmore details' };
            apiFetch.mockResolvedValue({ ok: true, json: async () => ({ ...untitled }) });
            render(tree(untitled, mockUser));
            openEditor();

            fireEvent.change(screen.getByLabelText(/edit details/i), { target: { value: 'Brand new opening\nrest' } });
            fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

            await waitFor(() => {
                const putCall = apiFetch.mock.calls.find(c => c[1]?.method === 'PUT');
                expect(putCall).toBeTruthy();
                expect(JSON.parse(putCall[1].body).title).toBe('Brand new opening');
            });
        });

        it('keeps a hand-written title when only the body changes', async () => {
            apiFetch.mockResolvedValue({ ok: true, json: async () => ({ ...mockPost }) });
            render(tree(mockPost, mockUser));
            openEditor();

            fireEvent.change(screen.getByLabelText(/edit details/i), { target: { value: 'Different body' } });
            fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

            await waitFor(() => {
                const putCall = apiFetch.mock.calls.find(c => c[1]?.method === 'PUT');
                expect(putCall).toBeTruthy();
                expect(JSON.parse(putCall[1].body).title).toBe('Test Post Title');
            });
        });

        it("shows another player's RSVP live on the host's card when the feed item id differs from the Post id", async () => {
            const rally = {
                _id: 'post-rally-1',
                referenceId: 'post-rally-1',
                authorId: mockUser.id,
                authorName: mockUser.name,
                title: 'Rally tonight',
                content: 'Doubles at RAC',
                category: 'meetup_rally',
                createdAt: new Date().toISOString(),
                playerMatchmaking: { isEnabled: true, slotsNeeded: 2, rsvpList: [], isFilled: false },
                comments: [],
            };
            render(tree(rally, mockUser));
            expect(screen.getByText('Attendees (0/2):')).toBeInTheDocument();

            await fireSocket('rallyRsvpUpdated', {
                postId: 'post-rally-1',
                rsvpList: [{ userId: 'bob', userName: 'Bob', status: 'confirmed' }],
                isFilled: false,
                slotsNeeded: 2,
            });
            expect(screen.getByText('Attendees (1/2):')).toBeInTheDocument();
        });

        it('matches a postUpdated payload to a card keyed by its ActivityFeed id via referenceId', async () => {
            const feedCard = {
                _id: 'feed-item-1',
                referenceId: 'post-rally-2',
                authorId: mockUser.id,
                title: 'Rally',
                content: 'x',
                category: 'meetup_rally',
                createdAt: new Date().toISOString(),
                playerMatchmaking: { isEnabled: true, slotsNeeded: 2, rsvpList: [] },
                comments: [],
            };
            render(tree(feedCard, mockUser));
            await fireSocket('postUpdated', {
                _id: 'post-rally-2',
                playerMatchmaking: { isEnabled: true, slotsNeeded: 2, rsvpList: [{ userId: 'bob', userName: 'Bob', status: 'confirmed' }] },
            });
            expect(screen.getByText('Attendees (1/2):')).toBeInTheDocument();
        });

        it('never wipes the reaction count with a partial payload or a re-render of the same post', async () => {
            const withReaction = { ...mockPost, reactions: [{ userId: mockUser.id, emoji: '👍' }] };
            const { rerender } = render(tree(withReaction, mockUser));
            expect(screen.getByTestId('view-reactions-btn')).toHaveTextContent('1');

            // postUpdated without reactions (e.g. a comment update) keeps the count.
            await fireSocket('postUpdated', { _id: mockPost._id, title: mockPost.title });
            expect(screen.getByTestId('view-reactions-btn')).toHaveTextContent('1');

            // reactionUpdated without a list keeps the count.
            await fireSocket('reactionUpdated', { postId: mockPost._id, action: 'added' });
            expect(screen.getByTestId('view-reactions-btn')).toHaveTextContent('1');

            // A real update shows both reactions...
            const both = [{ userId: mockUser.id, emoji: '👍' }, { userId: 'bob', emoji: '❤️' }];
            await fireSocket('reactionUpdated', { postId: mockPost._id, reactions: both });
            expect(screen.getByTestId('view-reactions-btn')).toHaveTextContent('2');

            // ...and the parent re-rendering with an unchanged (stale) post object does not undo it.
            rerender(tree({ ...withReaction }, mockUser));
            expect(screen.getByTestId('view-reactions-btn')).toHaveTextContent('2');
        });

        it('reads the audience from the feed item or its nested post', () => {
            const { unmount } = render(tree({ ...mockPost, visibility: undefined, post: { _id: 'p', visibility: 'FRIENDS_ONLY' } }, mockUser));
            expect(screen.getByRole('img', { name: 'Privacy: Friends Only' })).toBeInTheDocument();
            unmount();

            render(tree({ ...mockPost, visibility: undefined, referenceId: { _id: 'p', visibility: 'ONLY_ME' } }, mockUser));
            expect(screen.getByRole('img', { name: 'Privacy: Only Me' })).toBeInTheDocument();
        });
    });

    describe('Comment loading, error and empty states', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('shows loading indicator and not empty state while comments are loading', async () => {
            vi.stubEnv('MODE', 'development');
            let resolveComments;
            apiFetch.mockImplementation((url) => {
                if (typeof url === 'string' && url.includes('/comments')) {
                    return new Promise((resolve) => {
                        resolveComments = resolve;
                    });
                }
                return Promise.resolve({ ok: true, json: async () => ({}) });
            });

            const postWithoutComments = { ...mockPost, _id: 'post-loading-test', comments: [] };
            renderWithContext(postWithoutComments, mockUser);

            const commentBtn = screen.getByRole('button', { name: /^Comment/i });
            fireEvent.click(commentBtn);

            // While loading with no comments: show inline loading indicator, not empty state
            expect(screen.getByTestId('comments-loading-indicator')).toBeInTheDocument();
            expect(screen.getByText(/Loading comments/i)).toBeInTheDocument();
            expect(screen.queryByTestId('comments-empty-state')).not.toBeInTheDocument();
            expect(screen.queryByText(/No comments yet/i)).not.toBeInTheDocument();

            // Cleanup pending promise
            await act(async () => {
                resolveComments({ ok: true, json: async () => ({ comments: [] }) });
            });
        });

        it('shows error message and retry button when comments load fails with no comments', async () => {
            vi.stubEnv('MODE', 'development');
            apiFetch.mockImplementation((url) => {
                if (typeof url === 'string' && url.includes('/comments')) {
                    return Promise.reject(new Error('Network error loading comments'));
                }
                return Promise.resolve({ ok: true, json: async () => ({}) });
            });

            const postWithoutComments = { ...mockPost, _id: 'post-failed-load-test', comments: [] };
            renderWithContext(postWithoutComments, mockUser);

            const commentBtn = screen.getByRole('button', { name: /^Comment/i });
            fireEvent.click(commentBtn);

            await waitFor(() => {
                expect(screen.getByTestId('comments-error-state')).toBeInTheDocument();
            });
            expect(screen.getByText('Network error loading comments')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
            expect(screen.queryByTestId('comments-empty-state')).not.toBeInTheDocument();
            expect(screen.queryByText(/No comments yet/i)).not.toBeInTheDocument();

            // Retry fetches again and recovers on success
            apiFetch.mockImplementation((url) => {
                if (typeof url === 'string' && url.includes('/comments')) {
                    return Promise.resolve({ ok: true, json: async () => ({ comments: [] }) });
                }
                return Promise.resolve({ ok: true, json: async () => ({}) });
            });

            fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

            await waitFor(() => {
                expect(screen.getByTestId('comments-empty-state')).toBeInTheDocument();
                expect(screen.getByText('No comments yet')).toBeInTheDocument();
            });
            expect(screen.queryByTestId('comments-error-state')).not.toBeInTheDocument();
        });

        it('treats offline response { ok: false, status: 0 } as failure when loading comments', async () => {
            vi.stubEnv('MODE', 'development');
            apiFetch.mockImplementation((url) => {
                if (typeof url === 'string' && url.includes('/comments')) {
                    return Promise.resolve({ ok: false, status: 0, json: async () => ({ message: 'Network offline' }) });
                }
                return Promise.resolve({ ok: true, json: async () => ({}) });
            });

            const postWithoutComments = { ...mockPost, _id: 'post-offline-test', comments: [] };
            renderWithContext(postWithoutComments, mockUser);

            fireEvent.click(screen.getByRole('button', { name: /^Comment/i }));

            await waitFor(() => {
                expect(screen.getByTestId('comments-error-state')).toBeInTheDocument();
            });
            expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
            expect(screen.queryByText(/No comments yet/i)).not.toBeInTheDocument();
        });

        it('keeps showing existing comments with no error if refresh fails', async () => {
            vi.stubEnv('MODE', 'development');
            apiFetch.mockImplementation((url) => {
                if (typeof url === 'string' && url.includes('/comments')) {
                    return Promise.reject(new Error('Server refresh error'));
                }
                return Promise.resolve({ ok: true, json: async () => ({}) });
            });

            const postWithComments = {
                ...mockPost,
                _id: 'post-refresh-fail-test',
                comments: [
                    { _id: 'c-1', authorId: 'u-1', authorName: 'Alice', content: 'Already loaded comment', text: 'Already loaded comment' }
                ]
            };
            renderWithContext(postWithComments, mockUser);

            fireEvent.click(screen.getByRole('button', { name: /^Comment/i }));

            // Wait for comments to be rendered
            await waitFor(() => {
                expect(screen.getByText('Already loaded comment')).toBeInTheDocument();
            });

            // Assert comments are still displayed and no error is shown
            expect(screen.getByText('Already loaded comment')).toBeInTheDocument();
            expect(screen.queryByTestId('comments-error-state')).not.toBeInTheDocument();
            expect(screen.queryByTestId('comments-empty-state')).not.toBeInTheDocument();
        });

        it('shows "No comments yet" only after a successful response with zero comments', async () => {
            vi.stubEnv('MODE', 'development');
            apiFetch.mockImplementation((url) => {
                if (typeof url === 'string' && url.includes('/comments')) {
                    return Promise.resolve({ ok: true, json: async () => ({ comments: [] }) });
                }
                return Promise.resolve({ ok: true, json: async () => ({}) });
            });

            const postWithoutComments = { ...mockPost, _id: 'post-empty-test', comments: [] };
            renderWithContext(postWithoutComments, mockUser);

            fireEvent.click(screen.getByRole('button', { name: /^Comment/i }));

            await waitFor(() => {
                expect(screen.getByTestId('comments-empty-state')).toBeInTheDocument();
                expect(screen.getByText('No comments yet')).toBeInTheDocument();
            });
            expect(screen.queryByTestId('comments-loading-indicator')).not.toBeInTheDocument();
            expect(screen.queryByTestId('comments-error-state')).not.toBeInTheDocument();
        });

        it('ignores responses that arrive after the thread closes', async () => {
            vi.stubEnv('MODE', 'development');
            let resolveComments;
            apiFetch.mockImplementation((url) => {
                if (typeof url === 'string' && url.includes('/comments')) {
                    return new Promise((resolve) => {
                        resolveComments = resolve;
                    });
                }
                return Promise.resolve({ ok: true, json: async () => ({}) });
            });

            const postWithoutComments = { ...mockPost, _id: 'post-late-test', comments: [] };
            renderWithContext(postWithoutComments, mockUser);

            fireEvent.click(screen.getByRole('button', { name: /^Comment/i }));
            expect(screen.getByTestId('comments-loading-indicator')).toBeInTheDocument();

            // Close the thread
            fireEvent.click(screen.getByRole('button', { name: /^Comment/i }));

            // Response arrives after thread is closed
            await act(async () => {
                resolveComments({ ok: true, json: async () => ({ comments: [{ _id: 'late', content: 'Late comment' }] }) });
            });

            expect(screen.queryByText('Late comment')).not.toBeInTheDocument();
        });
    });

    it('uses secondary.contrastText on the repost quote fallback avatar for readable light-mode contrast', () => {
        const repost = {
            ...mockPost,
            _id: 'post-repost-contrast',
            sharedThought: 'Check this out',
            originalPost: {
                _id: 'orig-1',
                authorName: 'Sam Lee',
                authorPic: '',
                title: 'Original Post',
                content: 'Original body',
            },
        };

        render(
            <ThemeProvider theme={createAppTheme('light')}>
                <AuthContext.Provider value={{ user: mockUser }}>
                    <BrowserRouter>
                        <PostCard post={repost} currentUser={mockUser} />
                    </BrowserRouter>
                </AuthContext.Provider>
            </ThemeProvider>
        );

        const quoteCard = screen.getByTestId('post-quote-card');
        const fallbackAvatar = within(quoteCard).getByText('S');
        expect(window.getComputedStyle(fallbackAvatar).color).toBe('rgb(31, 26, 0)');
    });
});
