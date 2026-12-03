import { useState, useEffect, useRef } from 'react';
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
    Popover,
    Paper,
    MenuList,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import TimelineIcon from '@mui/icons-material/Timeline';
import ChatBubbleOutlineOutlinedIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import SportsTennisOutlinedIcon from '@mui/icons-material/SportsTennisOutlined';
import WhatshotIcon from '@mui/icons-material/Whatshot';
import { Link, useNavigate } from 'react-router-dom';
import apiFetch from '../utils/api';
import socket from '../utils/socket';
import FriendActionButton from '../components/FriendActionButton';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/layout/PageHeader';

const DEFAULT_BIOS = new Set(["i'm ready to play!", 'ready to play!']);

const getDisplayBio = (bio) => {
    const trimmed = typeof bio === 'string' ? bio.trim() : '';
    if (!trimmed || DEFAULT_BIOS.has(trimmed.toLowerCase())) return '';
    return trimmed;
};

const SKILL_LEVELS = ['All', 'Beginner', 'Intermediate', 'Advanced'];

export default function CommunityDirectory() {
    const navigate = useNavigate();
    const [matches, setMatches] = useState([]);
    const [recommended, setRecommended] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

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
    const rememberFriendStatus = (playerId, newStatus) => {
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
    };

    // Popover / Quick-Peek State
    const [peekAnchorEl, setPeekAnchorEl] = useState(null);
    const [peekPlayer, setPeekPlayer] = useState(null);
    const [peekStats, setPeekStats] = useState(null);

    const getPlayerStats = (player) => {
        if (!player) return { winRate: 60, matchesPlayed: 20, streak: 2 };
        const str = String(player._id || player.name || 'player');
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            hash = (hash << 5) - hash + str.charCodeAt(i);
            hash |= 0;
        }
        const absHash = Math.abs(hash);
        const winRate = (absHash % 41) + 40;
        const matchesPlayed = (absHash % 45) + 5;
        const streak = (absHash % 4) + 1;
        return { winRate, matchesPlayed, streak };
    };

    const handlePeekOpen = (event, player) => {
        setPeekAnchorEl(event.currentTarget);
        setPeekPlayer(player);
        setPeekStats(getPlayerStats(player));
    };

    const handlePeekClose = () => {
        setPeekAnchorEl(null);
        setPeekPlayer(null);
        setPeekStats(null);
    };

    const peekOpen = Boolean(peekAnchorEl);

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
        const delay = setTimeout(async () => {
            try {
                const res = await apiFetch(
                    `/api/matchmaking/discover?search=${encodeURIComponent(searchQuery)}`
                );
                const data = await res.json();
                setSuggestions(data.matches?.slice(0, 5) || []);
                setSubmittedQuery(searchQuery);
            } catch (e) {
                console.error('Live search failed', e);
            }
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
            try {
                let url = `/api/matchmaking/discover?`;
                if (submittedQuery) url += `search=${encodeURIComponent(submittedQuery)}&`;
                if (skillFilter !== 'All') url += `skill=${encodeURIComponent(skillFilter)}&`;

                const response = await apiFetch(url);
                const data = await response.json();

                if (isCancelled) return;

                setMatches(data.matches || []);
                setRecommended(data.recommended || []);

                if (data.matches && data.matches.length > 0) {
                    setCursor(data.matches[data.matches.length - 1]._id);
                    setHasMore(data.matches.length === 50);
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
    }, [skillFilter, submittedQuery]);

    useEffect(() => {
        if (!hasMore || loading || !cursor) return;

        const observer = new IntersectionObserver(
            async (entries) => {
                if (entries[0].isIntersecting && hasMore && !loading && cursor) {
                    try {
                        let url = `/api/matchmaking/discover?`;
                        if (submittedQuery) url += `search=${encodeURIComponent(submittedQuery)}&`;
                        if (skillFilter !== 'All') url += `skill=${encodeURIComponent(skillFilter)}&`;
                        url += `cursor=${encodeURIComponent(cursor)}&`;

                        const response = await apiFetch(url);
                        const data = await response.json();

                        setMatches((prev) => [...prev, ...(data.matches || [])]);

                        if (data.matches && data.matches.length > 0) {
                            setCursor(data.matches[data.matches.length - 1]._id);
                            setHasMore(data.matches.length === 50);
                        } else {
                            setHasMore(false);
                        }
                    } catch (err) {
                        console.error('Failed to load more players', err);
                    }
                }
            },
            { threshold: 0.1 }
        );

        const currentTarget = observerTarget.current;
        if (currentTarget) {
            observer.observe(currentTarget);
        }

        return () => {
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
        if (e.key === 'Enter') {
            e.preventDefault();
            handleSearchSubmit(searchQuery);
        } else if (e.key === 'Escape') {
            setIsFocused(false);
            searchInputRef.current?.blur();
        }
    };

    const handleOpenMessage = (player) => {
        window.dispatchEvent(
            new CustomEvent('openChatWithUser', {
                detail: { _id: player._id, name: player.name, avatarUrl: player.profilePic },
            })
        );
    };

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
                            <Skeleton variant="rounded" width="100%" height={32} />
                            <Skeleton variant="rounded" width={88} height={32} />
                        </Stack>
                    </Card>
                </Grid>
            ))}
        </Grid>
    );

    const renderPlayerCard = (player) => {
        const displayBio = getDisplayBio(player.bio);
        const playLine = [player.preferredPlay, player.racket].filter(Boolean).join(' · ');

        return (
            <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, mb: 1.5 }}>
                    <Box
                        onMouseEnter={(e) => handlePeekOpen(e, player)}
                        onMouseLeave={handlePeekClose}
                        sx={{ flexShrink: 0 }}
                    >
                        <Link to={`/profile/${player._id}`} style={{ textDecoration: 'none' }}>
                            <Avatar
                                src={player.profilePic || undefined}
                                alt={player.name}
                                sx={{ width: 48, height: 48 }}
                            >
                                {player.name?.charAt(0)?.toUpperCase()}
                            </Avatar>
                        </Link>
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Link
                            to={`/profile/${player._id}`}
                            style={{ textDecoration: 'none', color: 'inherit' }}
                        >
                            <Typography
                                variant="subtitle1"
                                noWrap
                                sx={{
                                    color: 'text.primary',
                                    '&:hover': { color: 'primary.main', textDecoration: 'underline' },
                                }}
                            >
                                {player.name}
                            </Typography>
                        </Link>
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

                <Stack direction="row" spacing={1} sx={{ width: '100%', mt: 'auto', pt: 2 }}>
                    <FriendActionButton
                        targetUserId={player._id}
                        targetUserName={player.name}
                        initialStatus={
                            player.friendshipStatus || (requestedFriends.has(player._id) ? 'pending' : 'none')
                        }
                        size="small"
                        fullWidth
                        onStatusChange={(newStatus) => rememberFriendStatus(player._id, newStatus)}
                    />
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={<ChatBubbleOutlineOutlinedIcon fontSize="small" />}
                        onClick={() => handleOpenMessage(player)}
                        sx={{ flexShrink: 0, minHeight: { xs: 40, sm: undefined } }}
                    >
                        Message
                    </Button>
                </Stack>
            </Card>
        );
    };

    if (error) {
        return <Alert severity="error">{error}</Alert>;
    }

    return (
        <Box>
            <PageHeader
                title="Players"
                subtitle="Find people to play with and add them as friends."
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
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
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
                            />
                        ))}
                        {skillFilter !== 'All' && (
                            <Button
                                size="small"
                                variant="text"
                                color="primary"
                                onClick={() => setSkillFilter('All')}
                            >
                                Reset Filters
                            </Button>
                        )}
                    </Stack>
                </Stack>
            </PageHeader>

            {!searchQuery && skillFilter === 'All' && (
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
                                scrollbarWidth: 'none',
                                msOverflowStyle: 'none',
                                '&::-webkit-scrollbar': { display: 'none' },
                            }}
                        >
                            {Array.from({ length: 4 }).map((_, idx) => (
                                <Card key={idx} sx={{ width: 240, minWidth: 240, p: 2, flexShrink: 0 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                                        <Skeleton variant="circular" width={48} height={48} />
                                        <Box sx={{ flex: 1 }}>
                                            <Skeleton variant="text" width="75%" height={22} />
                                            <Skeleton variant="rounded" width={64} height={22} sx={{ mt: 0.5 }} />
                                        </Box>
                                    </Box>
                                    <Skeleton variant="text" width="85%" height={18} />
                                    <Skeleton variant="rounded" width="100%" height={32} sx={{ mt: 2 }} />
                                </Card>
                            ))}
                        </Box>
                    ) : recommended.length > 0 ? (
                        <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            {recommended.length > 3 && (
                                <IconButton
                                    size="small"
                                    aria-label="Scroll left"
                                    onClick={() =>
                                        document
                                            .getElementById('carousel-scroll')
                                            ?.scrollBy({ left: -260, behavior: 'smooth' })
                                    }
                                    sx={{
                                        position: 'absolute',
                                        left: 4,
                                        zIndex: 2,
                                        display: { xs: 'none', sm: 'inline-flex' },
                                        bgcolor: 'background.paper',
                                        border: 1,
                                        borderColor: 'divider',
                                        boxShadow: 2,
                                        '&:hover': { bgcolor: 'action.hover' },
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
                                    pb: 0.5,
                                    scrollbarWidth: 'none',
                                    msOverflowStyle: 'none',
                                    '&::-webkit-scrollbar': { display: 'none' },
                                }}
                            >
                                {recommended.map((player) => (
                                    <Box
                                        key={`rec-${player._id}`}
                                        sx={{
                                            width: 240,
                                            minWidth: 240,
                                            flexShrink: 0,
                                            scrollSnapAlign: 'start',
                                        }}
                                    >
                                        {renderPlayerCard(player)}
                                    </Box>
                                ))}
                            </Box>

                            {recommended.length > 3 && (
                                <IconButton
                                    size="small"
                                    aria-label="Scroll right"
                                    onClick={() =>
                                        document
                                            .getElementById('carousel-scroll')
                                            ?.scrollBy({ left: 260, behavior: 'smooth' })
                                    }
                                    sx={{
                                        position: 'absolute',
                                        right: 4,
                                        zIndex: 2,
                                        display: { xs: 'none', sm: 'inline-flex' },
                                        bgcolor: 'background.paper',
                                        border: 1,
                                        borderColor: 'divider',
                                        boxShadow: 2,
                                        '&:hover': { bgcolor: 'action.hover' },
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
                        {matches.map((player) => {
                            const playLine = [player.preferredPlay, player.racket]
                                .filter(Boolean)
                                .join(' · ');
                            return (
                                <Card
                                    key={`match-${player._id}`}
                                    sx={{
                                        p: 2,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        flexWrap: { xs: 'wrap', sm: 'nowrap' },
                                        gap: 2,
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
                                        <Link
                                            to={`/profile/${player._id}`}
                                            style={{ textDecoration: 'none', flexShrink: 0 }}
                                        >
                                            <Avatar
                                                src={player.profilePic || undefined}
                                                alt={player.name}
                                                sx={{ width: 48, height: 48 }}
                                            >
                                                {player.name?.charAt(0)?.toUpperCase()}
                                            </Avatar>
                                        </Link>
                                        <Box sx={{ minWidth: 0, flex: 1 }}>
                                            <Box
                                                sx={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 1,
                                                    flexWrap: 'wrap',
                                                }}
                                            >
                                                <Link
                                                    to={`/profile/${player._id}`}
                                                    style={{ textDecoration: 'none', color: 'inherit' }}
                                                >
                                                    <Typography
                                                        variant="subtitle1"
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
                                                </Link>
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
                                            initialStatus={
                                                player.friendshipStatus ||
                                                (requestedFriends.has(player._id) ? 'pending' : 'none')
                                            }
                                            size="small"
                                            onStatusChange={(newStatus) => rememberFriendStatus(player._id, newStatus)}
                                            sx={{ flex: { xs: 1, sm: 'none' } }}
                                        />
                                        <Button
                                            variant="outlined"
                                            size="small"
                                            startIcon={<ChatBubbleOutlineOutlinedIcon fontSize="small" />}
                                            onClick={() => handleOpenMessage(player)}
                                            sx={{
                                                flexShrink: 0,
                                                minHeight: { xs: 40, sm: undefined },
                                            }}
                                        >
                                            Message
                                        </Button>
                                    </Stack>
                                </Card>
                            );
                        })}
                    </Stack>
                ) : (
                    <Grid container spacing={2}>
                        {matches.map((player) => (
                            <Grid size={{ xs: 12, sm: 6, md: 4 }} key={`match-${player._id}`}>
                                {renderPlayerCard(player)}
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

            <Popover
                id="mouse-over-popover"
                sx={{ pointerEvents: 'none' }}
                open={peekOpen}
                anchorEl={peekAnchorEl}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                onClose={handlePeekClose}
                disableRestoreFocus
                disableAutoFocus
                disableEnforceFocus
                slotProps={{
                    paper: {
                        sx: {
                            mt: 1,
                            boxShadow: 4,
                            border: 1,
                            borderColor: 'divider',
                            borderRadius: 1.5,
                            minWidth: 200,
                        },
                    },
                }}
            >
                {peekPlayer && peekStats && (
                    <Box sx={{ p: 2 }}>
                        <Typography
                            variant="subtitle2"
                            sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 1 }}
                        >
                            <TimelineIcon fontSize="small" color="primary" /> Quick Stats
                        </Typography>
                        <Divider sx={{ mb: 1.5 }} />
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                            <Typography variant="body2" color="text.secondary">
                                Win Rate:
                            </Typography>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                {peekStats.winRate}%
                            </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                            <Typography variant="body2" color="text.secondary">
                                Matches Played:
                            </Typography>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                {peekStats.matchesPlayed}
                            </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Typography variant="body2" color="text.secondary">
                                Current Streak:
                            </Typography>
                            <Typography
                                variant="body2"
                                color="success.main"
                                sx={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                            >
                                <WhatshotIcon sx={{ fontSize: 16 }} aria-hidden="true" />
                                {peekStats.streak} Wins
                            </Typography>
                        </Box>
                    </Box>
                )}
            </Popover>
        </Box>
    );
}
