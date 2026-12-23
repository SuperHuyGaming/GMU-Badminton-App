import { useState, useEffect, useRef, useMemo, useCallback, useContext } from 'react';
import PropTypes from 'prop-types';
import { Link as RouterLink } from 'react-router-dom';
import { QueryClientContext } from '@tanstack/react-query';
import {
    Alert, Avatar, Box, Button, Card, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
    IconButton, InputAdornment, Link, Skeleton, Tab, Tabs, TextField, Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import apiFetch from '../../utils/api';
import FriendActionButton from '../FriendActionButton';
import { useAuth } from '../../context/AuthContext';
import { getOptimizedAvatar } from '../../utils/image';
import { syncFriendProfileCache } from '../../utils/profileCache';
import FriendRow from './FriendRow';

const EMPTY = [];

const focusRing = {
    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
};

// Comfortable thumb targets and room between neighbouring buttons wherever Add friend appears.
const addFriendSx = { minHeight: 44, px: 2 };

const listGridSx = {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
    gap: 2,
    mt: 2,
};

const PeopleYouMayKnow = ({ user }) => {
    const [recommendedState, setRecommendedState] = useState({ loaded: false, items: [] });

    useEffect(() => {
        let cancelled = false;
        const fetchRecommended = async () => {
            try {
                const res = await apiFetch('/api/matchmaking/discover');
                const data = await res.json();
                if (!cancelled) {
                    setRecommendedState({ loaded: true, items: data.recommended || [] });
                }
            } catch (err) {
                console.error(err);
                if (!cancelled) {
                    setRecommendedState({ loaded: true, items: [] });
                }
            }
        };
        fetchRecommended();
        return () => {
            cancelled = true;
        };
    }, []);

    if (!recommendedState.loaded) {
        return (
            <Box
                sx={{
                    display: 'flex',
                    gap: 2,
                    overflowX: 'auto',
                    mt: { xs: 2, md: 3 },
                    mx: { xs: -2, sm: -3, md: 0 },
                    px: { xs: 2, sm: 3, md: 0 },
                }}
            >
                {[1, 2, 3].map((n) => (
                    <Card key={n} sx={{ minWidth: 200, p: 2.5, borderRadius: '12px', flexShrink: 0 }}>
                        <Skeleton variant="circular" width={88} height={88} sx={{ mx: 'auto', mb: 1.5 }} />
                        <Skeleton variant="text" width="80%" sx={{ mx: 'auto' }} />
                        <Skeleton variant="rounded" width="100%" height={44} sx={{ mt: 2 }} />
                    </Card>
                ))}
            </Box>
        );
    }

    const recommended = recommendedState.items;
    if (recommended.length === 0) return null;

    return (
        <Box sx={{ mt: { xs: 2.5, md: 4 }, textAlign: 'left' }}>
            <Typography variant="h6" fontWeight="bold" sx={{ mb: { xs: 1.5, md: 2 } }}>
                People You May Know
            </Typography>
            <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                {recommended.length > 3 ? (
                    <IconButton
                        aria-label="Scroll people you may know left"
                        onClick={() => document.getElementById('pymk-scroll')?.scrollBy({ left: -250, behavior: 'smooth' })}
                        sx={{
                            display: { xs: 'none', md: 'inline-flex' },
                            position: 'absolute',
                            left: -16,
                            zIndex: 2,
                            width: 44,
                            height: 44,
                            bgcolor: 'background.paper',
                            boxShadow: 3,
                            transition: 'transform 0.1s ease, background-color 0.2s ease',
                            '&:hover': { bgcolor: 'action.hover' },
                            '&:active': { transform: 'scale(0.94)' },
                            ...focusRing,
                        }}
                    >
                        <ChevronLeftIcon />
                    </IconButton>
                ) : null}
                <Box
                    id="pymk-scroll"
                    sx={{
                        display: 'flex',
                        gap: { xs: 1.5, md: 2 },
                        overflowX: 'auto',
                        scrollSnapType: 'x mandatory',
                        scrollPaddingLeft: { xs: '16px', sm: '24px', md: '4px' },
                        py: 1,
                        mx: { xs: -2, sm: -3, md: 0 },
                        px: { xs: 2, sm: 3, md: 0.5 },
                        WebkitOverflowScrolling: 'touch',
                        overscrollBehaviorX: 'contain',
                        scrollbarWidth: 'none',
                        '&::-webkit-scrollbar': { display: 'none' },
                    }}
                >
                    {recommended.map(player => (
                        <Card
                            key={player._id}
                            data-testid={`pymk-card-${player._id}`}
                            sx={{
                                width: { xs: 184, md: 200 },
                                p: { xs: 2, md: 2.5 },
                                borderRadius: '12px',
                                flexShrink: 0,
                                scrollSnapAlign: 'start',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                textAlign: 'center',
                                border: '1px solid',
                                borderColor: 'divider',
                                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                                '& img': { transition: 'transform 0.3s ease' },
                                '& .pymk-name': { transition: 'color 0.15s ease' },
                                '@media (hover: hover)': {
                                    '&:hover': {
                                        transform: 'translateY(-2px)',
                                        boxShadow: 2,
                                        '& img': { transform: 'scale(1.02)' },
                                        '& .pymk-name': { color: 'primary.main' },
                                    },
                                },
                                '@media (prefers-reduced-motion: reduce)': {
                                    transition: 'none',
                                    '& img': { transition: 'none' },
                                    '&:hover': { transform: 'none', '& img': { transform: 'none' } },
                                },
                            }}
                        >
                            <Box
                                component={RouterLink}
                                to={`/profile/${player._id}`}
                                aria-label={`${player.name}'s profile photo`}
                                sx={{ textDecoration: 'none', color: 'inherit', display: 'inline-block', borderRadius: '50%', overflow: 'hidden', lineHeight: 0, mb: 1.5, ...focusRing }}
                            >
                                <Avatar src={getOptimizedAvatar(player.profilePic)} alt="" sx={{ width: 88, height: 88, fontSize: 32 }}>
                                    {player.name?.charAt(0)?.toUpperCase()}
                                </Avatar>
                            </Box>
                            <Link
                                component={RouterLink}
                                to={`/profile/${player._id}`}
                                underline="hover"
                                color="text.primary"
                                className="pymk-name"
                                sx={{
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                    wordBreak: 'break-word',
                                    lineHeight: 1.35,
                                    minHeight: '2.7em',
                                    fontWeight: 700,
                                    fontSize: '1rem',
                                    borderRadius: 0.5,
                                    ...focusRing,
                                }}
                            >
                                {player.name}
                            </Link>
                            <Box sx={{ mt: 'auto', pt: 2, width: '100%' }}>
                                <FriendActionButton
                                    targetUserId={player._id}
                                    targetUserName={player.name}
                                    initialStatus={player.friendshipStatus || (user?.friends?.includes(player._id) ? 'friends' : 'none')}
                                    fullWidth
                                    sx={addFriendSx}
                                />
                            </Box>
                        </Card>
                    ))}
                </Box>
                {recommended.length > 3 ? (
                    <IconButton
                        aria-label="Scroll people you may know right"
                        onClick={() => document.getElementById('pymk-scroll')?.scrollBy({ left: 250, behavior: 'smooth' })}
                        sx={{
                            display: { xs: 'none', md: 'inline-flex' },
                            position: 'absolute',
                            right: -16,
                            zIndex: 2,
                            width: 44,
                            height: 44,
                            bgcolor: 'background.paper',
                            boxShadow: 3,
                            transition: 'transform 0.1s ease, background-color 0.2s ease',
                            '&:hover': { bgcolor: 'action.hover' },
                            '&:active': { transform: 'scale(0.94)' },
                            ...focusRing,
                        }}
                    >
                        <ChevronRightIcon />
                    </IconButton>
                ) : null}
            </Box>
        </Box>
    );
};

PeopleYouMayKnow.propTypes = { user: PropTypes.object };

const RowsSkeleton = () => (
    <Box sx={listGridSx}>
        {[1, 2, 3, 4].map(n => (
            <Box key={n} sx={{ display: 'flex', alignItems: 'center', gap: 2, p: 2, borderRadius: '12px', border: '1px solid', borderColor: 'divider' }}>
                <Skeleton variant="circular" width={88} height={88} />
                <Box sx={{ flexGrow: 1 }}>
                    <Skeleton variant="text" width="60%" />
                    <Skeleton variant="text" width="40%" />
                </Box>
            </Box>
        ))}
    </Box>
);

export default function FriendsTab({ profileId, isOwnProfile }) {
    const { user } = useAuth();
    const queryClient = useContext(QueryClientContext);
    const [subTab, setSubTab] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
    const [friendsState, setFriendsState] = useState({ key: null, items: [], cursor: null, hasMore: false });
    const [requestsState, setRequestsState] = useState({ key: null, items: [] });
    const [confirmUnfriend, setConfirmUnfriend] = useState(null);
    const [actionError, setActionError] = useState('');
    const [reloads, setReloads] = useState(0);
    const observerTarget = useRef(null);
    const isLoadingMoreRef = useRef(false);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearchQuery(searchQuery);
        }, 250);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const currentUserId = (user?.id || user?._id)?.toString();
    // Requests are only on your own profile, friends in common only on other people's.
    const activeSubTab = subTab === (isOwnProfile ? 'mutual' : 'requests') ? 'all' : subTab;
    const showingRequests = isOwnProfile && activeSubTab === 'requests';

    const listQueryKey = profileId && !showingRequests ? `${profileId}:${activeSubTab}:${debouncedSearchQuery}` : null;
    const loading = Boolean(listQueryKey && friendsState.key !== listQueryKey);
    const friends = friendsState.key === listQueryKey ? friendsState.items : EMPTY;
    const cursor = friendsState.key === listQueryKey ? friendsState.cursor : null;
    const hasMore = friendsState.key === listQueryKey ? friendsState.hasMore : false;
    const failed = friendsState.key === listQueryKey && Boolean(friendsState.failed);

    const requestsLoading = Boolean(showingRequests && profileId && requestsState.key !== profileId);
    const requests = requestsState.key === profileId ? requestsState.items : EMPTY;

    useEffect(() => {
        if (!profileId) return;
        let cancelled = false;

        if (showingRequests) {
            const loadRequests = async () => {
                try {
                    const res = await apiFetch(`/api/friends/${profileId}`);
                    if (!res.ok) throw new Error('Failed to fetch friend requests');
                    const data = await res.json();
                    if (!cancelled) {
                        setRequestsState({ key: profileId, items: data.friendRequests || [] });
                    }
                } catch (err) {
                    console.error(err);
                    if (!cancelled) {
                        setRequestsState({ key: profileId, items: [] });
                    }
                }
            };
            loadRequests();
            return () => {
                cancelled = true;
            };
        }

        const loadFirstPage = async () => {
            try {
                const url = `/api/friends/${profileId}/list?tab=${activeSubTab}&search=${encodeURIComponent(debouncedSearchQuery)}`;
                const res = await apiFetch(url);
                if (!res.ok) throw new Error('Failed to fetch friends');
                const data = await res.json();
                const page = data.friends || [];
                const nextCursor = data.nextCursor || (page.length > 0 ? page[page.length - 1]._id : null);
                // The server answers with nextCursor; older responses used hasMore.
                const more = Boolean(data.nextCursor) || data.hasMore === true;
                if (!cancelled) {
                    setFriendsState({ key: listQueryKey, items: page, cursor: nextCursor, hasMore: more });
                }
            } catch (err) {
                console.error(err);
                if (!cancelled) {
                    setFriendsState({ key: listQueryKey, items: [], cursor: null, hasMore: false, failed: true });
                }
            }
        };

        loadFirstPage();
        return () => {
            cancelled = true;
        };
    }, [profileId, showingRequests, activeSubTab, debouncedSearchQuery, listQueryKey, reloads]);

    const loadMoreFriends = useCallback(async () => {
        if (!profileId || !listQueryKey || !cursor || !hasMore || isLoadingMoreRef.current) return;
        isLoadingMoreRef.current = true;
        try {
            const url = `/api/friends/${profileId}/list?tab=${activeSubTab}&search=${encodeURIComponent(debouncedSearchQuery)}&cursor=${encodeURIComponent(cursor)}`;
            const res = await apiFetch(url);
            if (!res.ok) throw new Error('Failed to fetch friends');
            const data = await res.json();
            const page = data.friends || [];
            const nextCursor = data.nextCursor || (page.length > 0 ? page[page.length - 1]._id : cursor);
            const more = Boolean(data.nextCursor) || data.hasMore === true;

            setFriendsState(prev => {
                if (prev.key !== listQueryKey) return prev;
                return {
                    ...prev,
                    items: [...prev.items, ...page],
                    cursor: nextCursor,
                    hasMore: more,
                };
            });
        } catch (err) {
            console.error(err);
        } finally {
            isLoadingMoreRef.current = false;
        }
    }, [profileId, listQueryKey, cursor, hasMore, activeSubTab, debouncedSearchQuery]);

    useEffect(() => {
        if (showingRequests || !hasMore || loading) return;
        const observer = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) {
                loadMoreFriends();
            }
        }, { threshold: 0.1 });

        if (observerTarget.current) observer.observe(observerTarget.current);
        return () => observer.disconnect();
    }, [showingRequests, hasMore, loading, loadMoreFriends]);

    const searchInputRef = useRef(null);
    const [isFocused, setIsFocused] = useState(false);

    useEffect(() => {
        const handleGlobalKeyDown = (e) => {
            const targetTag = e.target?.tagName;
            const activeTag = document.activeElement?.tagName;
            const isEditing =
                ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag) ||
                ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag) ||
                e.target?.isContentEditable ||
                document.activeElement?.isContentEditable;

            if (isEditing) return;

            const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
            const isK = (e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K');

            if (isSlash || isK) {
                e.preventDefault();
                e.stopPropagation();
                if (typeof e.stopImmediatePropagation === 'function') {
                    e.stopImmediatePropagation();
                }
                searchInputRef.current?.focus();
            }
        };

        window.addEventListener('keydown', handleGlobalKeyDown, true);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown, true);
    }, []);

    const askUnfriend = useCallback((person) => setConfirmUnfriend(person), []);

    const handleUnfriend = async () => {
        const person = confirmUnfriend;
        setConfirmUnfriend(null);
        if (!person) return;
        setActionError('');
        try {
            const res = await apiFetch('/api/friends/remove', {
                method: 'POST',
                body: JSON.stringify({ friendId: person._id }),
            });
            if (res && res.ok === false) throw new Error('Failed to unfriend');
            setFriendsState(prev => ({
                ...prev,
                items: prev.items.filter(f => f._id !== person._id),
            }));
            syncFriendProfileCache(queryClient, {
                targetUserId: person._id,
                currentUserId: currentUserId || profileId,
                status: 'none',
            });
        } catch (err) {
            console.error(err);
            setActionError('Could not remove friend. Please try again.');
        }
    };

    // Requests are fetched whole; search filters them here.
    const visibleRequests = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return q ? requests.filter(r => (r.name || '').toLowerCase().includes(q)) : requests;
    }, [requests, searchQuery]);

    let emptyText = 'No friends yet';
    if (activeSubTab === 'mutual') emptyText = 'No friends in common yet';
    if (debouncedSearchQuery.trim()) emptyText = 'No matching friends.';

    let body;
    if (showingRequests) {
        if (requestsLoading && requests.length === 0) body = <RowsSkeleton />;
        else if (visibleRequests.length > 0) {
            body = (
                <Box sx={listGridSx}>
                    {visibleRequests.map(person => (
                        <FriendRow
                            key={person._id}
                            person={person}
                            actionMode="friend-button"
                            friendshipStatus="request_received"
                        />
                    ))}
                </Box>
            );
        } else {
            body = (
                <Typography variant="body1" color="text.secondary" sx={{ mt: 4, textAlign: 'center' }}>
                    No friend requests right now.
                </Typography>
            );
        }
    } else if (loading && friends.length === 0) {
        body = <RowsSkeleton />;
    } else if (friends.length > 0) {
        body = (
            <Box sx={listGridSx}>
                {friends.map(friend => {
                    const isSelf = Boolean(currentUserId && String(currentUserId) === String(friend._id));
                    const actionMode = isOwnProfile ? 'menu' : (isSelf ? 'none' : 'friend-button');
                    const status = friend.friendshipStatus || (user?.friends?.includes(friend._id) ? 'friends' : 'none');
                    return (
                        <FriendRow
                            key={friend._id}
                            person={friend}
                            actionMode={actionMode}
                            friendshipStatus={status}
                            onUnfriend={isOwnProfile ? askUnfriend : undefined}
                        />
                    );
                })}
                <div ref={observerTarget} style={{ height: 20, gridColumn: '1 / -1' }} />
            </Box>
        );
    } else if (failed) {
        body = (
            <Box sx={{ mt: { xs: 2, md: 4 }, textAlign: 'center' }} role="alert">
                <Typography variant="body1" color="text.secondary">{"Couldn't load friends."}</Typography>
                <Button onClick={() => setReloads((n) => n + 1)} sx={{ mt: 1 }}>Try again</Button>
            </Box>
        );
    } else {
        body = (
            <Box sx={{ mt: { xs: 2, md: 4 }, textAlign: 'center' }}>
                <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 500 }}>
                    {emptyText}
                </Typography>
                <PeopleYouMayKnow user={user} />
            </Box>
        );
    }

    return (
        <Box sx={{ width: '100%', px: { xs: 0, md: 1 } }}>
            <Box
                sx={{
                    position: 'sticky',
                    top: { xs: 'calc(56px + env(safe-area-inset-top))', md: 64 },
                    zIndex: 10,
                    bgcolor: 'background.default',
                    pb: { xs: 1, md: 2 },
                    pt: { xs: 1.5, md: 2 },
                    mx: { xs: -2, sm: -3, md: 0 },
                    px: { xs: 2, sm: 3, md: 0 },
                }}
            >
                <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: { xs: 1.5, md: 2 } }}>
                    <Typography variant="h6" component="h2" fontWeight="bold" sx={{ mr: 'auto' }}>
                        Friends
                    </Typography>
                    <TextField
                        size="small"
                        placeholder="Search friends..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        inputRef={searchInputRef}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                        slotProps={{
                            htmlInput: {
                                'data-page-search': 'true',
                                'aria-label': 'Search friends',
                            },
                            input: {
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <SearchIcon color="action" />
                                    </InputAdornment>
                                ),
                                endAdornment: !isFocused && !searchQuery ? (
                                    <InputAdornment position="end">
                                        <Typography
                                            variant="caption"
                                            sx={{
                                                bgcolor: 'action.hover',
                                                px: 0.9,
                                                py: 0.4,
                                                borderRadius: 1,
                                                color: 'text.secondary',
                                                fontWeight: 'bold',
                                                fontSize: '0.75rem',
                                                display: { xs: 'none', sm: 'inline-flex' },
                                                pointerEvents: 'none',
                                            }}
                                        >
                                            /
                                        </Typography>
                                    </InputAdornment>
                                ) : null,
                            },
                        }}
                        sx={{ width: { xs: '100%', sm: 260 }, bgcolor: 'background.paper', borderRadius: 1, '& .MuiInputBase-root': { minHeight: 44 } }}
                    />
                    {isOwnProfile ? (
                        <Box
                            sx={{
                                display: { xs: 'grid', md: 'flex' },
                                gridTemplateColumns: { xs: '1fr 1fr', md: 'none' },
                                width: { xs: '100%', md: 'auto' },
                                gap: { xs: 1.5, md: 1 },
                            }}
                        >
                            <Button
                                variant="outlined"
                                color="primary"
                                onClick={() => setSubTab('requests')}
                                aria-pressed={showingRequests}
                                sx={{
                                    minHeight: 44,
                                    px: { xs: 1.5, md: 2 },
                                    fontWeight: 600,
                                    whiteSpace: 'nowrap',
                                    bgcolor: showingRequests ? 'action.selected' : undefined,
                                    borderColor: { xs: showingRequests ? 'primary.main' : 'divider', md: 'transparent' },
                                    '&:active': { transform: 'scale(0.97)' },
                                    ...focusRing,
                                }}
                            >
                                Friend requests
                            </Button>
                            <Button
                                variant="outlined"
                                color="primary"
                                component={RouterLink}
                                to="/matchmaking"
                                sx={{
                                    minHeight: 44,
                                    px: { xs: 1.5, md: 2 },
                                    fontWeight: 600,
                                    whiteSpace: 'nowrap',
                                    borderColor: { xs: 'divider', md: 'transparent' },
                                    '&:active': { transform: 'scale(0.97)' },
                                    ...focusRing,
                                }}
                            >
                                Find friends
                            </Button>
                        </Box>
                    ) : null}
                </Box>
                <Tabs
                    value={activeSubTab}
                    onChange={(e, val) => setSubTab(val)}
                    textColor="primary"
                    indicatorColor="primary"
                    variant="scrollable"
                    scrollButtons={false}
                    sx={{
                        mt: 1.5,
                        mx: { xs: -2, sm: -3, md: 0 },
                        px: { xs: 2, sm: 3, md: 0 },
                        borderBottom: { xs: 1, md: 0 },
                        borderColor: 'divider',
                        '& .MuiTab-root': { minHeight: 48, textTransform: 'none', fontWeight: 600, ...focusRing },
                    }}
                >
                    <Tab label="All Friends" value="all" />
                    {isOwnProfile ? null : <Tab label="Mutual Friends" value="mutual" />}
                    <Tab label="Recently Added" value="recent" />
                    {isOwnProfile ? <Tab label="Requests" value="requests" /> : null}
                </Tabs>
            </Box>

            {actionError && (
                <Alert severity="error" onClose={() => setActionError('')} sx={{ mt: 2 }}>
                    {actionError}
                </Alert>
            )}

            {body}

            <Dialog
                open={Boolean(confirmUnfriend)}
                onClose={() => setConfirmUnfriend(null)}
                aria-labelledby="unfriend-dialog-title"
                slotProps={{ paper: { sx: { borderRadius: '12px', p: 1 } } }}
            >
                <DialogTitle id="unfriend-dialog-title">
                    {confirmUnfriend ? `Remove ${confirmUnfriend.name} from your friends?` : ''}
                </DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        You can send a new friend request any time.
                    </DialogContentText>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
                    <Button onClick={() => setConfirmUnfriend(null)} sx={{ minHeight: 44, px: 2, '&:active': { transform: 'scale(0.97)' }, ...focusRing }}>
                        Cancel
                    </Button>
                    <Button onClick={handleUnfriend} variant="contained" color="error" sx={{ minHeight: 44, px: 2, '&:active': { transform: 'scale(0.97)' }, ...focusRing }}>
                        Unfriend
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

FriendsTab.propTypes = {
    profileId: PropTypes.string,
    isOwnProfile: PropTypes.bool,
};
