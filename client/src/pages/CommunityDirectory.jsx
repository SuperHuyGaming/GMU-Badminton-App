import { memo, useCallback, useState, useEffect, useRef } from 'react';
import {
    Box,
    Typography,
    Card,
    CardContent,
    Alert,
    Grid,
    Avatar,
    AvatarGroup,
    Button,
    Chip,
    Stack,
    TextField,
    InputAdornment,
    Skeleton,
    Divider,
    IconButton,
    ClickAwayListener,
    MenuItem,
    Paper,
    MenuList,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ChatBubbleOutlineOutlinedIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import SportsTennisOutlinedIcon from '@mui/icons-material/SportsTennisOutlined';
import { Link, useNavigate } from 'react-router-dom';
import apiFetch from '../utils/api';
import socket from '../utils/socket';
import { isComposingKey } from '../utils/ime';
import FriendActionButton from '../components/FriendActionButton';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/layout/PageHeader';
import InviteFriendsButton from '../components/InviteFriendsButton';

const DEFAULT_BIOS = new Set(["i'm ready to play!", 'ready to play!']);

const getDisplayBio = (bio) => {
    const trimmed = typeof bio === 'string' ? bio.trim() : '';
    if (!trimmed || DEFAULT_BIOS.has(trimmed.toLowerCase())) return '';
    return trimmed;
};

const SKILL_LEVELS = ['All', 'Beginner', 'Intermediate', 'Advanced'];

const focusRing = {
    '&:focus-visible': {
        outline: '2px solid',
        outlineColor: 'primary.main',
        outlineOffset: 2,
    },
};

const cardInteractiveSx = {
    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
    '& .player-card-photo img': { transition: 'transform 0.3s ease' },
    '& .player-card-name': { transition: 'color 0.15s ease' },
    '@media (hover: hover)': {
        '&:hover': {
            transform: 'translateY(-2px)',
            boxShadow: 2,
            '& .player-card-photo img': { transform: 'scale(1.02)' },
            '& .player-card-name': { color: 'primary.main' },
        },
    },
    '@media (prefers-reduced-motion: reduce)': {
        transition: 'none',
        '& .player-card-photo img': { transition: 'none' },
        '&:hover': {
            transform: 'none',
            '& .player-card-photo img': { transform: 'none' },
        },
    },
};

const PlayerCard = memo(function PlayerCard({
    player,
    isRequested,
    onStatusChange,
    onOpenMessage,
}) {
    const displayBio = getDisplayBio(player.bio);
    const playLine = [player.preferredPlay, player.racket].filter(Boolean).join(' · ');

    return (
        <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 2, ...cardInteractiveSx }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, mb: 1.5 }}>
                <Box
                    component={Link}
                    to={`/profile/${player._id}`}
                    aria-label={`${player.name}'s profile photo`}
                    className="player-card-photo"
                    sx={{
                        color: 'inherit',
                        flexShrink: 0,
                        display: 'inline-block',
                        borderRadius: '50%',
                        overflow: 'hidden',
                        lineHeight: 0,
                        textDecoration: 'none',
                        ...focusRing,
                    }}
                >
                    <Avatar
                        src={player.profilePic || undefined}
                        alt=""
                        sx={{ width: 48, height: 48 }}
                    >
                        {player.name?.charAt(0)?.toUpperCase()}
                    </Avatar>
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box
                        component={Link}
                        to={`/profile/${player._id}`}
                        sx={{
                            display: 'block',
                            textDecoration: 'none',
                            color: 'inherit',
                            borderRadius: 0.5,
                            ...focusRing,
                        }}
                    >
                        <Typography
                            variant="subtitle1"
                            noWrap
                            className="player-card-name"
                            sx={{
                                color: 'text.primary',
                                '&:hover': { color: 'primary.main', textDecoration: 'underline' },
                            }}
                        >
                            {player.name}
                        </Typography>
                    </Box>
                    {player.skillLevel && (
                        <Chip
                            label={player.skillLevel}
                            size="small"
                            variant="outlined"
                            sx={{ mt: 0.5 }}
                        />
                    )}
                </Box>
            </Box>

            <CardContent sx={{ flexGrow: 1, p: 0, '&:last-child': { pb: 0 } }}>
                <Stack spacing={0.5}>
                    {player.homeUniversity && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                            <SchoolOutlinedIcon
                                sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }}
                                aria-hidden="true"
                            />
                            <Typography variant="caption" color="text.secondary" noWrap>
                                {player.homeUniversity}
                            </Typography>
                        </Box>
                    )}
                    {playLine && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                            <SportsTennisOutlinedIcon
                                sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }}
                                aria-hidden="true"
                            />
                            <Typography variant="caption" color="text.secondary" noWrap>
                                {playLine}
                            </Typography>
                        </Box>
                    )}
                    {player.mutualFriendsCount > 0 && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, pt: 0.5 }}>
                            <AvatarGroup
                                max={4}
                                sx={{
                                    '& .MuiAvatar-root': {
                                        width: 20,
                                        height: 20,
                                        fontSize: '0.6875rem',
                                        border: '2px solid',
                                        borderColor: 'background.paper',
                                    },
                                }}
                            >
                                {player.mutualFriendsSample?.map((friend) => (
                                    <Avatar
                                        key={friend._id}
                                        src={friend.profilePic || undefined}
                                        alt={friend.name || 'Mutual friend'}
                                    >
                                        {friend.name?.charAt(0)?.toUpperCase()}
                                    </Avatar>
                                ))}
                            </AvatarGroup>
                            <Typography variant="caption" color="text.secondary" noWrap>
                                {player.mutualFriendsCount} mutual friend
                                {player.mutualFriendsCount !== 1 ? 's' : ''}
                            </Typography>
                        </Box>
                    )}
                </Stack>

                {displayBio && (
                    <Typography
                        variant="caption"
                        color="text.secondary"
                        noWrap
                        sx={{ display: 'block', mt: 1 }}
                    >
                        {displayBio}
                    </Typography>
                )}
            </CardContent>

            {/* The two buttons share the row and wrap onto two lines in a narrow card, so neither
                label is ever cut off ("Add frien..."). */}
            <Stack direction="row" useFlexGap sx={{ width: '100%', mt: 'auto', pt: 2, flexWrap: 'wrap', gap: 1 }}>
                <FriendActionButton
                    targetUserId={player._id}
                    targetUserName={player.name}
                    initialStatus={player.friendshipStatus || (isRequested ? 'pending' : 'none')}
                    size="small"
                    onStatusChange={(newStatus) => onStatusChange(player._id, newStatus)}
                    sx={{ flex: '1 1 auto', minWidth: 'max-content', minHeight: 44 }}
                />
                <Button
                    variant="outlined"
                    size="small"
                    startIcon={<ChatBubbleOutlineOutlinedIcon fontSize="small" />}
                    onClick={() => onOpenMessage(player)}
                    sx={{ flex: '1 1 auto', minWidth: 'max-content', minHeight: 44, px: 2, '&:active': { transform: 'scale(0.97)' }, ...focusRing }}
                >
                    Message
                </Button>
            </Stack>
        </Card>
    );
});

const PlayerSearchRow = memo(function PlayerSearchRow({
    player,
    isRequested,
    onStatusChange,
    onOpenMessage,
}) {
    const playLine = [player.preferredPlay, player.racket].filter(Boolean).join(' · ');

    return (
        <Card
            sx={{
                p: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: { xs: 'wrap', sm: 'nowrap' },
                gap: 2,
                ...cardInteractiveSx,
            }}
        >
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    flex: '1 1 200px',
                    minWidth: 0,
                }}
            >
                <Box
                    component={Link}
                    to={`/profile/${player._id}`}
                    aria-label={`${player.name}'s profile photo`}
                    className="player-card-photo"
                    sx={{
                        color: 'inherit',
                        display: 'inline-block',
                        borderRadius: '50%',
                        overflow: 'hidden',
                        lineHeight: 0,
                        textDecoration: 'none',
                        flexShrink: 0,
                        ...focusRing,
                    }}
                >
                    <Avatar
                        src={player.profilePic || undefined}
                        alt=""
                        sx={{ width: 48, height: 48 }}
                    >
                        {player.name?.charAt(0)?.toUpperCase()}
                    </Avatar>
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            flexWrap: 'wrap',
                        }}
                    >
                        <Box
                            component={Link}
                            to={`/profile/${player._id}`}
                            sx={{ textDecoration: 'none', color: 'inherit', borderRadius: 0.5, ...focusRing }}
                        >
                            <Typography
                                variant="subtitle1"
                                className="player-card-name"
                                sx={{
                                    color: 'text.primary',
                                    '&:hover': {
                                        color: 'primary.main',
                                        textDecoration: 'underline',
                                    },
                                }}
                            >
                                {player.name}
                            </Typography>
                        </Box>
                        {player.skillLevel && (
                            <Chip
                                label={player.skillLevel}
                                size="small"
                                variant="outlined"
                            />
                        )}
                    </Box>
                    {player.homeUniversity && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.25 }}>
                            <SchoolOutlinedIcon
                                sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }}
                                aria-hidden="true"
                            />
                            <Typography variant="caption" color="text.secondary" noWrap>
                                {player.homeUniversity}
                            </Typography>
                        </Box>
                    )}
                    {playLine && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                            <SportsTennisOutlinedIcon
                                sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }}
                                aria-hidden="true"
                            />
                            <Typography variant="caption" color="text.secondary" noWrap>
                                {playLine}
                            </Typography>
                        </Box>
                    )}
                    {player.mutualFriendsCount > 0 && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.5 }}>
                            <AvatarGroup
                                max={4}
                                sx={{
                                    '& .MuiAvatar-root': {
                                        width: 20,
                                        height: 20,
                                        fontSize: '0.6875rem',
                                        border: '2px solid',
                                        borderColor: 'background.paper',
                                    },
                                }}
                            >
                                {player.mutualFriendsSample?.map((friend) => (
                                    <Avatar
                                        key={friend._id}
                                        src={friend.profilePic || undefined}
                                        alt={friend.name || 'Mutual friend'}
                                    >
                                        {friend.name?.charAt(0)?.toUpperCase()}
                                    </Avatar>
                                ))}
                            </AvatarGroup>
                            <Typography variant="caption" color="text.secondary">
                                {player.mutualFriendsCount} mutual friend
                                {player.mutualFriendsCount !== 1 ? 's' : ''}
                            </Typography>
                        </Box>
                    )}
                </Box>
            </Box>
            <Stack
                direction="row"
                spacing={1}
                sx={{
                    flexShrink: 0,
                    width: { xs: '100%', sm: 'auto' },
                }}
            >
                <FriendActionButton
                    targetUserId={player._id}
                    targetUserName={player.name}
                    initialStatus={player.friendshipStatus || (isRequested ? 'pending' : 'none')}
                    size="small"
                    onStatusChange={(newStatus) => onStatusChange(player._id, newStatus)}
                    sx={{ flex: { xs: 1, sm: 'none' }, minHeight: 44, px: 2 }}
                />
                <Button
                    variant="outlined"
                    size="small"
                    startIcon={<ChatBubbleOutlineOutlinedIcon fontSize="small" />}
                    onClick={() => onOpenMessage(player)}
                    sx={{
                        flexShrink: 0,
                        minHeight: 44,
                        px: 2,
                        '&:active': { transform: 'scale(0.97)' },
                        ...focusRing,
                    }}
                >
                    Message
                </Button>
            </Stack>
        </Card>
    );
});

export default function CommunityDirectory() {
    const navigate = useNavigate();
    const [matches, setMatches] = useState([]);
    const [recommended, setRecommended] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [retryCount, setRetryCount] = useState(0);

    // Search state
    const [searchQuery, setSearchQuery] = useState('');
    const [submittedQuery, setSubmittedQuery] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [skillFilter, setSkillFilter] = useState('All');
    const [recentSearches, setRecentSearches] = useState(() => {
        const saved = localStorage.getItem('matchmaking_recent_searches');
        if (saved) {
            try {
                return JSON.parse(saved);
            } catch {
                console.error('Failed to parse recent searches');
            }
        }
        return [];
    });

    // Dropdown state
    const [isFocused, setIsFocused] = useState(false);

    // Friend Request state
    const [requestedFriends, setRequestedFriends] = useState(new Set());
    // Remember what each friend button last did, so a re-render (e.g. switching grid/list)
    // cannot bring back an old 'Request Sent' after a cancel.
    const rememberFriendStatus = useCallback((playerId, newStatus) => {
        setRequestedFriends((prev) => {
            const next = new Set(prev);
            if (newStatus === 'pending') next.add(playerId);
            else next.delete(playerId);
            return next;
        });
        const friendshipStatus = newStatus === 'pending' ? 'request_sent' : newStatus;
        const apply = (prev) => prev.map((p) => (p._id === playerId ? { ...p, friendshipStatus } : p));
        setMatches(apply);
        setRecommended(apply);
    }, []);

    const searchContainerRef = useRef(null);
    const searchInputRef = useRef(null);

    // Keyboard shortcut: "/" or Ctrl/Cmd+K focuses the page search input
    useEffect(() => {
        const handleGlobalKeyDown = (e) => {
            const activeTag = document.activeElement?.tagName;
            const isEditing =
                ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag) ||
                document.activeElement?.isContentEditable;

            if (isEditing) return;

            const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
            const isK = (e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K');

            if (isSlash || isK) {
                e.preventDefault();
                searchInputRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handleGlobalKeyDown);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, []);

    useEffect(() => {
        if (!searchQuery.trim()) return;
        const delay = setTimeout(() => {
            setSubmittedQuery(searchQuery);
        }, 250);
        return () => clearTimeout(delay);
    }, [searchQuery]);

    const saveRecentSearch = (query) => {
        const trimmed = query.trim();
        if (!trimmed) return;
        setRecentSearches((prev) => {
            const updated = [trimmed, ...prev.filter((q) => q !== trimmed)].slice(0, 5);
            localStorage.setItem('matchmaking_recent_searches', JSON.stringify(updated));
            return updated;
        });
    };

    const removeRecentSearch = (e, queryToRemove) => {
        e.stopPropagation();
        setRecentSearches((prev) => {
            const updated = prev.filter((q) => q !== queryToRemove);
            localStorage.setItem('matchmaking_recent_searches', JSON.stringify(updated));
            return updated;
        });
    };

    // Infinite Scroll Cursor state
    const [cursor, setCursor] = useState(null);
    const [hasMore, setHasMore] = useState(true);
    const observerTarget = useRef(null);

    useEffect(() => {
        let isCancelled = false;

        const fetchInitialData = async () => {
            setLoading(true);
            setError(null);
            try {
                let url = `/api/matchmaking/discover?`;
                if (submittedQuery) url += `search=${encodeURIComponent(submittedQuery)}&`;
                if (skillFilter !== 'All') url += `skill=${encodeURIComponent(skillFilter)}&`;

                const response = await apiFetch(url);
                if (!response || !response.ok) {
                    const errData = response && typeof response.json === 'function'
                        ? await response.json().catch(() => ({}))
                        : {};
                    throw new Error(errData.message || errData.error || 'Failed to fetch players');
                }
                const data = await response.json();

                if (isCancelled) return;

                const nextMatches = data.matches || [];
                setMatches(nextMatches);
                setRecommended(data.recommended || []);
                setSuggestions(submittedQuery.trim() ? nextMatches.slice(0, 5) : []);

                if (nextMatches.length > 0) {
                    setCursor(nextMatches[nextMatches.length - 1]._id);
                    setHasMore(nextMatches.length === 50);
                } else {
                    setCursor(null);
                    setHasMore(false);
                }
            } catch (err) {
                if (isCancelled) return;
                setError(err.message || 'Failed to fetch players');
            } finally {
                if (!isCancelled) setLoading(false);
            }
        };

        fetchInitialData();

        return () => {
            isCancelled = true;
        };
    }, [skillFilter, submittedQuery, retryCount]);

    useEffect(() => {
        if (!hasMore || loading || !cursor) return;
        let isCancelled = false;
        let isLoadingMore = false;

        const observer = new IntersectionObserver(
            async (entries) => {
                if (!entries[0].isIntersecting || !hasMore || loading || !cursor || isLoadingMore) {
                    return;
                }
                isLoadingMore = true;
                try {
                    let url = `/api/matchmaking/discover?`;
                    if (submittedQuery) url += `search=${encodeURIComponent(submittedQuery)}&`;
                    if (skillFilter !== 'All') url += `skill=${encodeURIComponent(skillFilter)}&`;
                    url += `cursor=${encodeURIComponent(cursor)}&`;

                    const response = await apiFetch(url);
                    if (!response || !response.ok) return;
                    const data = await response.json();
                    if (isCancelled) return;

                    const nextMatches = data.matches || [];
                    setMatches((prev) => {
                        const seen = new Set(prev.map((p) => p._id));
                        const unique = nextMatches.filter((p) => p && !seen.has(p._id));
                        return unique.length > 0 ? [...prev, ...unique] : prev;
                    });

                    if (nextMatches.length > 0) {
                        setCursor(nextMatches[nextMatches.length - 1]._id);
                        setHasMore(nextMatches.length === 50);
                    } else {
                        setHasMore(false);
                    }
                } catch (err) {
                    console.error('Failed to load more players', err);
                } finally {
                    isLoadingMore = false;
                }
            },
            { threshold: 0.1 }
        );

        const currentTarget = observerTarget.current;
        if (currentTarget) {
            observer.observe(currentTarget);
        }

        return () => {
            isCancelled = true;
            if (currentTarget) observer.unobserve(currentTarget);
            observer.disconnect();
        };
    }, [cursor, hasMore, loading, submittedQuery, skillFilter]);

    // Real-Time Socket Listeners for Friend Requests
    useEffect(() => {
        const handleFriendRequestReceived = ({ requesterId }) => {
            setMatches((prev) =>
                prev.map((p) => (p._id === requesterId ? { ...p, friendshipStatus: 'request_received' } : p))
            );
            setRecommended((prev) =>
                prev.map((p) => (p._id === requesterId ? { ...p, friendshipStatus: 'request_received' } : p))
            );
        };

        const handleFriendRequestAccepted = ({ userId }) => {
            setMatches((prev) =>
                prev.map((p) => (p._id === userId ? { ...p, friendshipStatus: 'friends' } : p))
            );
            setRecommended((prev) =>
                prev.map((p) => (p._id === userId ? { ...p, friendshipStatus: 'friends' } : p))
            );
        };

        const handleFriendRequestDeclined = ({ userId }) => {
            setMatches((prev) =>
                prev.map((p) => (p._id === userId ? { ...p, friendshipStatus: 'none' } : p))
            );
            setRecommended((prev) =>
                prev.map((p) => (p._id === userId ? { ...p, friendshipStatus: 'none' } : p))
            );
        };

        const handleFriendRemoved = ({ friendId }) => {
            setMatches((prev) =>
                prev.map((p) => (p._id === friendId ? { ...p, friendshipStatus: 'none' } : p))
            );
            setRecommended((prev) =>
                prev.map((p) => (p._id === friendId ? { ...p, friendshipStatus: 'none' } : p))
            );
        };

        // A pending request with this player was cancelled (by them, or by me in another tab).
        const handleFriendRequestCancelled = ({ requesterId, recipientId } = {}) => {
            const otherId = requesterId || recipientId;
            if (!otherId) return;
            setMatches((prev) =>
                prev.map((p) => (p._id === otherId ? { ...p, friendshipStatus: 'none' } : p))
            );
            setRecommended((prev) =>
                prev.map((p) => (p._id === otherId ? { ...p, friendshipStatus: 'none' } : p))
            );
            setRequestedFriends((prev) => {
                if (!prev.has(otherId)) return prev;
                const next = new Set(prev);
                next.delete(otherId);
                return next;
            });
        };

        socket.on('friendRequestReceived', handleFriendRequestReceived);
        socket.on('friendRequestCancelled', handleFriendRequestCancelled);
        socket.on('friendRequestAccepted', handleFriendRequestAccepted);
        socket.on('friendRequestDeclined', handleFriendRequestDeclined);
        socket.on('friendRemoved', handleFriendRemoved);

        return () => {
            socket.off('friendRequestReceived', handleFriendRequestReceived);
            socket.off('friendRequestCancelled', handleFriendRequestCancelled);
            socket.off('friendRequestAccepted', handleFriendRequestAccepted);
            socket.off('friendRequestDeclined', handleFriendRequestDeclined);
            socket.off('friendRemoved', handleFriendRemoved);
        };
    }, []);

    const handleSearchSubmit = (query) => {
        const q = typeof query === 'string' ? query : searchQuery;
        saveRecentSearch(q);
        setIsFocused(false);
        setSearchQuery(q);
        setSubmittedQuery(q);
    };

    const handleKeyDown = (e) => {
        if (!isFocused) return;
        if (e.key === 'Enter' && !isComposingKey(e)) {
            e.preventDefault();
            handleSearchSubmit(searchQuery);
        } else if (e.key === 'Escape') {
            setIsFocused(false);
            searchInputRef.current?.blur();
        }
    };

    const handleOpenMessage = useCallback((player) => {
        window.dispatchEvent(
            new CustomEvent('openChatWithUser', {
                detail: { _id: player._id, name: player.name, avatarUrl: player.profilePic },
            })
        );
    }, []);

    const renderSkeletons = (count = 6) => (
        <Grid container spacing={2}>
            {Array.from({ length: count }).map((_, idx) => (
                <Grid size={{ xs: 12, sm: 6, md: 4 }} key={idx}>
                    <Card sx={{ height: '100%', p: 2, display: 'flex', flexDirection: 'column' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                            <Skeleton variant="circular" width={48} height={48} />
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Skeleton variant="text" width="70%" height={24} />
                                <Skeleton variant="rounded" width={72} height={22} sx={{ mt: 0.5 }} />
                            </Box>
                        </Box>
                        <Skeleton variant="text" width="80%" height={18} />
                        <Skeleton variant="text" width="60%" height={18} sx={{ mb: 1.5 }} />
                        <Stack direction="row" spacing={1} sx={{ mt: 'auto', pt: 1 }}>
                            <Skeleton variant="rounded" width="100%" height={44} />
                            <Skeleton variant="rounded" width={88} height={44} />
                        </Stack>
                    </Card>
                </Grid>
            ))}
        </Grid>
    );

    return (
        <Box>
            <PageHeader
                title="Players"
                subtitle="Find people to play with and add them as friends."
                actions={<InviteFriendsButton />}
            >
                <Stack spacing={1.5}>
                    <ClickAwayListener onClickAway={() => setIsFocused(false)}>
                        <Box ref={searchContainerRef} sx={{ position: 'relative', maxWidth: 520, zIndex: 10 }}>
                            <TextField
                                fullWidth
                                size="small"
                                inputRef={searchInputRef}
                                variant="outlined"
                                placeholder="Search by name or university..."
                                sx={{ '& .MuiOutlinedInput-root': { minHeight: { xs: 44, sm: undefined } } }}
                                value={searchQuery}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    setSearchQuery(v);
                                    if (!v.trim()) {
                                        setSuggestions([]);
                                        setSubmittedQuery('');
                                    }
                                }}
                                onFocus={() => setIsFocused(true)}
                                onKeyDown={handleKeyDown}
                                slotProps={{
                                    input: {
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon
                                                    fontSize="small"
                                                    color={isFocused ? 'primary' : 'action'}
                                                />
                                            </InputAdornment>
                                        ),
                                        endAdornment: (
                                            <InputAdornment
                                                position="end"
                                                sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}
                                            >
                                                {!isFocused && !searchQuery && (
                                                    <Typography
                                                        variant="caption"
                                                        sx={{
                                                            bgcolor: 'action.hover',
                                                            px: 0.75,
                                                            py: 0.25,
                                                            borderRadius: 0.75,
                                                            color: 'text.secondary',
                                                            fontWeight: 600,
                                                            display: { xs: 'none', sm: 'inline-flex' },
                                                            pointerEvents: 'none',
                                                        }}
                                                    >
                                                        /
                                                    </Typography>
                                                )}
                                                {searchQuery && (
                                                    <IconButton
                                                        aria-label="Clear search input"
                                                        size="small"
                                                        sx={{ minWidth: { xs: 44, sm: undefined }, minHeight: { xs: 44, sm: undefined } }}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setSearchQuery('');
                                                            setSuggestions([]);
                                                            setSubmittedQuery('');
                                                            searchInputRef.current?.focus();
                                                        }}
                                                    >
                                                        <CloseIcon fontSize="small" />
                                                    </IconButton>
                                                )}
                                            </InputAdornment>
                                        ),
                                    },
                                    htmlInput: {
                                        'aria-label': 'Search community members',
                                        'data-page-search': 'true',
                                        autoComplete: 'off',
                                    },
                                }}
                            />

                            {isFocused && (searchQuery.trim().length > 0 || recentSearches.length > 0) && (
                                <Paper
                                    sx={{
                                        position: 'absolute',
                                        top: '100%',
                                        left: 0,
                                        right: 0,
                                        mt: 0.5,
                                        border: 1,
                                        borderColor: 'divider',
                                        borderRadius: 1,
                                        boxShadow: 4,
                                        overflow: 'hidden',
                                        zIndex: 20,
                                    }}
                                >
                                    <MenuList dense>
                                        {searchQuery.trim().length > 0 ? (
                                            suggestions.length > 0 ? (
                                                suggestions.map((player) => (
                                                    <MenuItem
                                                        key={player._id}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            navigate(`/profile/${player._id}`);
                                                        }}
                                                        sx={{ py: 1, px: 1.5, display: 'flex', gap: 1.5, alignItems: 'center' }}
                                                    >
                                                        <Avatar
                                                            src={player.profilePic || undefined}
                                                            alt={player.name}
                                                            sx={{ width: 32, height: 32 }}
                                                        >
                                                            {player.name?.charAt(0)?.toUpperCase()}
                                                        </Avatar>
                                                        <Box sx={{ minWidth: 0 }}>
                                                            <Typography variant="subtitle2" noWrap>
                                                                {player.name}
                                                            </Typography>
                                                            {player.homeUniversity && (
                                                                <Typography variant="caption" color="text.secondary" noWrap>
                                                                    {player.homeUniversity}
                                                                </Typography>
                                                            )}
                                                        </Box>
                                                    </MenuItem>
                                                ))
                                            ) : (
                                                <Box sx={{ px: 2, py: 1.5 }}>
                                                    <Typography variant="body2" color="text.secondary">
                                                        No players match &ldquo;{searchQuery}&rdquo;
                                                    </Typography>
                                                </Box>
                                            )
                                        ) : (
                                            <>
                                                <Typography
                                                    variant="overline"
                                                    color="text.secondary"
                                                    sx={{ display: 'block', px: 2, pt: 1, pb: 0.5 }}
                                                >
                                                    Recent Searches
                                                </Typography>
                                                {recentSearches.map((term, index) => (
                                                    <MenuItem
                                                        key={index}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            setSearchQuery(term);
                                                            handleSearchSubmit(term);
                                                        }}
                                                        sx={{
                                                            px: 1.5,
                                                            py: 1,
                                                            display: 'flex',
                                                            justifyContent: 'space-between',
                                                        }}
                                                    >
                                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
                                                            <SearchIcon color="action" fontSize="small" />
                                                            <Typography variant="body2" noWrap>
                                                                {term}
                                                            </Typography>
                                                        </Box>
                                                        <IconButton
                                                            aria-label={`Remove recent search ${term}`}
                                                            size="small"
                                                            sx={{ minWidth: { xs: 44, sm: undefined }, minHeight: { xs: 44, sm: undefined } }}
                                                            onClick={(e) => removeRecentSearch(e, term)}
                                                        >
                                                            <CloseIcon fontSize="small" />
                                                        </IconButton>
                                                    </MenuItem>
                                                ))}
                                            </>
                                        )}
                                    </MenuList>
                                </Paper>
                            )}
                        </Box>
                    </ClickAwayListener>

                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, fontSize: { xs: '0.875rem', sm: undefined } }}>
                            Filter Skill:
                        </Typography>
                        {SKILL_LEVELS.map((level) => (
                            <Chip
                                key={level}
                                label={level}
                                size="small"
                                onClick={() => setSkillFilter(level)}
                                color={skillFilter === level ? 'primary' : 'default'}
                                variant={skillFilter === level ? 'filled' : 'outlined'}
                                clickable
                                sx={{ height: { xs: 36, sm: 24 } }}
                            />
                        ))}
                        {skillFilter !== 'All' && (
                            <Button
                                size="small"
                                variant="text"
                                color="primary"
                                onClick={() => setSkillFilter('All')}
                                sx={{ minHeight: { xs: 44, sm: undefined } }}
                            >
                                Reset Filters
                            </Button>
                        )}
                    </Stack>
                </Stack>
            </PageHeader>

            {error && !loading && (
                <Alert
                    severity="error"
                    sx={{ mb: 3 }}
                    action={
                        <Button
                            color="inherit"
                            size="small"
                            onClick={() => setRetryCount((c) => c + 1)}
                        >
                            Retry
                        </Button>
                    }
                >
                    {error}
                </Alert>
            )}

            {!error && !searchQuery && skillFilter === 'All' && (
                <Box component="section" sx={{ mb: 4 }}>
                    <Typography variant="h6" component="h2" sx={{ mb: 2 }}>
                        People You May Know
                    </Typography>
                    {loading ? (
                        <Box
                            sx={{
                                display: 'flex',
                                gap: 2,
                                overflowX: 'auto',
                                mx: { xs: -2, sm: -3, md: 0 },
                                px: { xs: 2, sm: 3, md: 0 },
                                scrollbarWidth: 'none',
                                msOverflowStyle: 'none',
                                '&::-webkit-scrollbar': { display: 'none' },
                            }}
                        >
                            {Array.from({ length: 4 }).map((_, idx) => (
                                <Card key={idx} sx={{ width: 272, minWidth: 272, p: 2, flexShrink: 0 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                                        <Skeleton variant="circular" width={48} height={48} />
                                        <Box sx={{ flex: 1 }}>
                                            <Skeleton variant="text" width="75%" height={22} />
                                            <Skeleton variant="rounded" width={64} height={22} sx={{ mt: 0.5 }} />
                                        </Box>
                                    </Box>
                                    <Skeleton variant="text" width="85%" height={18} />
                                    <Skeleton variant="rounded" width="100%" height={44} sx={{ mt: 2 }} />
                                </Card>
                            ))}
                        </Box>
                    ) : recommended.length > 0 ? (
                        <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            {recommended.length > 3 && (
                                <IconButton
                                    aria-label="Scroll left"
                                    onClick={() =>
                                        document
                                            .getElementById('carousel-scroll')
                                            ?.scrollBy({ left: -288, behavior: 'smooth' })
                                    }
                                    sx={{
                                        position: 'absolute',
                                        left: 4,
                                        zIndex: 2,
                                        width: 44,
                                        height: 44,
                                        display: { xs: 'none', md: 'inline-flex' },
                                        bgcolor: 'background.paper',
                                        border: 1,
                                        borderColor: 'divider',
                                        boxShadow: 2,
                                        transition: 'transform 0.1s ease, background-color 0.2s ease',
                                        '&:hover': { bgcolor: 'action.hover' },
                                        '&:active': { transform: 'scale(0.94)' },
                                        ...focusRing,
                                    }}
                                >
                                    <ChevronLeftIcon fontSize="small" />
                                </IconButton>
                            )}

                            <Box
                                id="carousel-scroll"
                                sx={{
                                    display: 'flex',
                                    gap: 2,
                                    overflowX: 'auto',
                                    scrollSnapType: 'x mandatory',
                                    scrollPaddingLeft: { xs: '16px', sm: '24px', md: 0 },
                                    mx: { xs: -2, sm: -3, md: 0 },
                                    px: { xs: 2, sm: 3, md: 0 },
                                    py: 0.5,
                                    WebkitOverflowScrolling: 'touch',
                                    overscrollBehaviorX: 'contain',
                                    scrollbarWidth: 'none',
                                    msOverflowStyle: 'none',
                                    '&::-webkit-scrollbar': { display: 'none' },
                                }}
                            >
                                {recommended.map((player) => (
                                    <Box
                                        key={`rec-${player._id}`}
                                        sx={{
                                            width: 272,
                                            minWidth: 272,
                                            flexShrink: 0,
                                            scrollSnapAlign: 'start',
                                        }}
                                    >
                                        <PlayerCard
                                            player={player}
                                            isRequested={requestedFriends.has(player._id)}
                                            onStatusChange={rememberFriendStatus}
                                            onOpenMessage={handleOpenMessage}
                                        />
                                    </Box>
                                ))}
                            </Box>

                            {recommended.length > 3 && (
                                <IconButton
                                    aria-label="Scroll right"
                                    onClick={() =>
                                        document
                                            .getElementById('carousel-scroll')
                                            ?.scrollBy({ left: 288, behavior: 'smooth' })
                                    }
                                    sx={{
                                        position: 'absolute',
                                        right: 4,
                                        zIndex: 2,
                                        width: 44,
                                        height: 44,
                                        display: { xs: 'none', md: 'inline-flex' },
                                        bgcolor: 'background.paper',
                                        border: 1,
                                        borderColor: 'divider',
                                        boxShadow: 2,
                                        transition: 'transform 0.1s ease, background-color 0.2s ease',
                                        '&:hover': { bgcolor: 'action.hover' },
                                        '&:active': { transform: 'scale(0.94)' },
                                        ...focusRing,
                                    }}
                                >
                                    <ChevronRightIcon fontSize="small" />
                                </IconButton>
                            )}
                        </Box>
                    ) : null}
                    <Divider sx={{ mt: 3 }} />
                </Box>
            )}

            {!error && (
                <Box component="section">
                    <Typography variant="h6" component="h2" sx={{ mb: 2 }}>
                        {submittedQuery || skillFilter !== 'All' ? 'Search Results' : 'All Players'}
                    </Typography>

                    {loading ? (
                        renderSkeletons()
                    ) : matches.length === 0 ? (
                        <EmptyState
                            type="no-players"
                            title="No players found"
                            description="Try a different skill level or search term."
                            actionLabel="Clear filters"
                            onAction={() => {
                                setSearchQuery('');
                                setSubmittedQuery('');
                                setSkillFilter('All');
                            }}
                        />
                    ) : submittedQuery.trim() ? (
                        <Stack spacing={1.5} sx={{ width: '100%' }}>
                            {matches.map((player) => (
                                <PlayerSearchRow
                                    key={`match-${player._id}`}
                                    player={player}
                                    isRequested={requestedFriends.has(player._id)}
                                    onStatusChange={rememberFriendStatus}
                                    onOpenMessage={handleOpenMessage}
                                />
                            ))}
                        </Stack>
                    ) : (
                        <Grid container spacing={2}>
                            {matches.map((player) => (
                                <Grid size={{ xs: 12, sm: 6, md: 4 }} key={`match-${player._id}`}>
                                    <PlayerCard
                                        player={player}
                                        isRequested={requestedFriends.has(player._id)}
                                        onStatusChange={rememberFriendStatus}
                                        onOpenMessage={handleOpenMessage}
                                    />
                                </Grid>
                            ))}
                        </Grid>
                    )}

                    {hasMore && matches.length > 0 && (
                        <Box ref={observerTarget} sx={{ py: 3, display: 'flex', justifyContent: 'center' }}>
                            <Skeleton variant="circular" width={36} height={36} />
                        </Box>
                    )}
                </Box>
            )}
        </Box>
    );
}
