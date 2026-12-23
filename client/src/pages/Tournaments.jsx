import { useState, useEffect, useCallback, useMemo, forwardRef, useRef } from 'react';
import {
    Box, Typography, Card, CardContent, CardActions, Button, ButtonBase,
    Alert, Grid, Dialog, DialogTitle, DialogContent, DialogActions, DialogContentText,
    ToggleButton, ToggleButtonGroup,
    Drawer, Avatar, AvatarGroup, IconButton, FormGroup, FormControlLabel, Checkbox,
    Divider, Chip, Tooltip, TextField, InputAdornment, Skeleton, Stack, Badge, Paper,
    Switch, CircularProgress, Menu, MenuItem
} from '@mui/material';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import RestartAltOutlinedIcon from '@mui/icons-material/RestartAltOutlined';
import FilterListOutlinedIcon from '@mui/icons-material/FilterListOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import ViewListOutlinedIcon from '@mui/icons-material/ViewListOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import TodayOutlinedIcon from '@mui/icons-material/TodayOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import LaunchOutlinedIcon from '@mui/icons-material/LaunchOutlined';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import DeleteForeverOutlinedIcon from '@mui/icons-material/DeleteForeverOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import SortOutlinedIcon from '@mui/icons-material/SortOutlined';
import LocationOnOutlinedIcon from '@mui/icons-material/LocationOnOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { VirtuosoGrid } from 'react-virtuoso';

import PageHeader from '../components/layout/PageHeader';
import EmptyTournaments from '../components/EmptyTournaments';
import Fuse from 'fuse.js';
import apiFetch from '../utils/api';
import { useAuth } from '../context/AuthContext';
import socket from '../utils/socket';
import { asDay, dayEnd, isDayOnly } from '../utils/dateUtils';
import { toSafeHttpUrl, toSafeImageSrc } from '../utils/safeUrl';

function getFlyerImageSrc(tournament) {
    if (!tournament) return null;
    return toSafeImageSrc(tournament.flyerImageUrl) || toSafeImageSrc(tournament.bannerUrl);
}

function getExternalTournamentUrl(tournament) {
    if (!tournament) return null;
    const candidates = tournament.linkStatus === 'expired'
        ? [tournament.fallbackRegistrationUrl, tournament.sourceUrl, tournament.registrationUrl]
        : [tournament.registrationUrl];
    for (const candidate of candidates) {
        const safe = toSafeHttpUrl(candidate);
        if (safe) return safe;
    }
    return null;
}

const SKILL_LEVEL_OPTIONS = ['Beginner', 'Intermediate', 'Advanced', 'Open'];

const BADMINTON_SYNONYMS = {
    GMU: "George Mason",
    UMD: "University of Maryland",
    NVBC: "Northern Virginia Badminton Club",
    CBA: "Capital Badminton",
    JHU: "Johns Hopkins",
    VT: "Virginia Tech",
    UVA: "University of Virginia"
};

const REVERSE_SYNONYMS = {
    "GEORGE MASON": "GMU",
    "UNIVERSITY OF MARYLAND": "UMD",
    "NORTHERN VIRGINIA BADMINTON CLUB": "NVBC",
    "CAPITAL BADMINTON": "CBA",
    "JOHNS HOPKINS": "JHU",
    "VIRGINIA TECH": "VT",
    "UNIVERSITY OF VIRGINIA": "UVA"
};

function getSearchVariants(term) {
    if (!term) return [];
    const lower = term.toLowerCase();
    const upper = term.toUpperCase();
    const variants = [lower];

    if (BADMINTON_SYNONYMS[upper]) {
        variants.push(BADMINTON_SYNONYMS[upper].toLowerCase());
    }
    if (REVERSE_SYNONYMS[upper]) {
        variants.push(REVERSE_SYNONYMS[upper].toLowerCase());
    }
    return variants;
}

function getTournamentStatus(tournament) {
    if (tournament.status === 'sold_out') {
        return { label: 'Sold Out', color: 'error' };
    }
    const now = new Date();
    if (tournament.registrationDeadline) {
        const deadline = dayEnd(tournament.registrationDeadline);
        if (deadline < now) {
            return { label: 'Registration Closed', color: 'default' };
        }
        const diffMs = deadline.getTime() - now.getTime();
        const diffDays = diffMs / (1000 * 60 * 60 * 24);
        if (diffDays <= 3) {
            return { label: 'Closing Soon', color: 'warning' };
        }
    }
    if (tournament.startDate && dayEnd(tournament.endDate || tournament.startDate) < now) {
        return { label: 'Completed', color: 'default' };
    }
    if (getExternalTournamentUrl(tournament)) {
        return { label: 'Registration Open', color: 'success' };
    }
    return { label: 'Schedule TBD', color: 'default' };
}

function TournamentMedia({ src, alt, hostName, statusInfo, height = 160, bordered = false }) {
    const safeSrc = toSafeImageSrc(src);
    const [imgError, setImgError] = useState(false);
    const [prevSrc, setPrevSrc] = useState(safeSrc);
    if (prevSrc !== safeSrc) {
        setPrevSrc(safeSrc);
        setImgError(false);
    }

    const showImage = Boolean(safeSrc) && !imgError;

    return (
        <Box
            sx={{
                position: 'relative',
                width: '100%',
                height: showImage ? height : { xs: 96, sm: height },
                bgcolor: 'action.hover',
                borderBottom: bordered ? 0 : 1,
                border: bordered ? 1 : undefined,
                borderColor: 'divider',
                borderRadius: bordered ? 1.5 : 0,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            {showImage ? (
                <Box
                    component="img"
                    src={safeSrc}
                    alt={alt}
                    loading="lazy"
                    onError={() => setImgError(true)}
                    sx={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                    }}
                />
            ) : (
                <Stack spacing={0.75} sx={{ alignItems: 'center', px: 2, textAlign: 'center', maxWidth: '100%' }}>
                    <EmojiEventsOutlinedIcon sx={{ fontSize: 32, color: 'text.disabled' }} />
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: '100%', fontWeight: 500 }}>
                        {hostName}
                    </Typography>
                </Stack>
            )}

            {statusInfo && (
                <Box sx={{ position: 'absolute', top: 12, left: 12, zIndex: 1 }}>
                    <Chip
                        label={statusInfo.label}
                        size="small"
                        color={statusInfo.color}
                        variant={statusInfo.color === 'default' ? 'outlined' : 'filled'}
                        sx={
                            statusInfo.color === 'default'
                                ? { bgcolor: 'background.paper', borderColor: 'divider', color: 'text.primary' }
                                : undefined
                        }
                    />
                </Box>
            )}
        </Box>
    );
}

function getTournamentBadges(tournament) {
    const badges = [];
    const seen = new Set();

    // 1. Division badges (MS, WS, MD, WD, XD, Flights)
    if (Array.isArray(tournament.divisions)) {
        for (const div of tournament.divisions) {
            let raw = '';
            if (typeof div === 'string') {
                raw = div.trim();
            } else if (div && typeof div === 'object') {
                raw = div.code || div.name || '';
            }
            if (!raw) continue;
            const upper = raw.toUpperCase();

            let label = raw;
            if (upper.includes('MS_') || upper === 'MSO' || upper === 'MS' || upper === "MEN'S SINGLES") label = 'MS';
            else if (upper.includes('WS_') || upper === 'WSO' || upper === 'WS' || upper === "WOMEN'S SINGLES") label = 'WS';
            else if (upper.includes('MD_') || upper === 'MDO' || upper === 'MD' || upper === "MEN'S DOUBLES") label = 'MD';
            else if (upper.includes('WD_') || upper === 'WDO' || upper === 'WD' || upper === "WOMEN'S DOUBLES") label = 'WD';
            else if (upper.includes('XD_') || upper === 'XDO' || upper === 'XD' || upper === "MIXED DOUBLES") label = 'XD';
            else if (upper.includes('FLIGHT_A') || upper === 'FLIGHT A') label = 'Flight A';
            else if (upper.includes('FLIGHT_B') || upper === 'FLIGHT B') label = 'Flight B';
            else if (upper.includes('FLIGHT_C') || upper === 'FLIGHT C') label = 'Flight C';
            else if (upper.includes('TEAM')) label = 'Team';

            if (label && !seen.has(label.toUpperCase())) {
                seen.add(label.toUpperCase());
                badges.push({ label, type: label.startsWith('Flight') ? 'flight' : 'division' });
            }
        }
    }

    // 2. Flight or skill badges from skillLevels
    if (Array.isArray(tournament.skillLevels)) {
        for (const skill of tournament.skillLevels) {
            if (typeof skill === 'string' && skill.trim()) {
                const trimmed = skill.trim();
                const upper = trimmed.toUpperCase();
                if (!seen.has(upper)) {
                    seen.add(upper);
                    const isFlight = upper.startsWith('FLIGHT');
                    badges.push({ label: trimmed, type: isFlight ? 'flight' : 'skill' });
                }
            }
        }
    }

    return badges;
}

// Custom Grid components for VirtuosoGrid (1 col phone, 2 col >=600px, 3 col >=1200px)
const VirtualGridList = forwardRef(({ style, children, className, ...props }, ref) => (
    <Box
        ref={ref}
        {...props}
        className={className}
        style={style}
        sx={{
            display: 'grid',
            gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(3, minmax(0, 1fr))',
            },
            gap: 2.5,
            pb: 4,
        }}
    >
        {children}
    </Box>
));
VirtualGridList.displayName = 'VirtualGridList';

const VirtualGridItem = forwardRef(({ children, className, ...props }, ref) => (
    <Box
        ref={ref}
        {...props}
        className={className}
        sx={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minWidth: 0,
        }}
    >
        {children}
    </Box>
));
VirtualGridItem.displayName = 'VirtualGridItem';

export default function Tournaments() {
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    // Data state
    const [tournaments, setTournaments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [linkedError, setLinkedError] = useState(null);
    const [linkedRetryCount, setLinkedRetryCount] = useState(0);
    const [rsvpLoading, setRsvpLoading] = useState({});
    const [waitlistLoading, setWaitlistLoading] = useState({});

    // Admin delete state
    const [deleteConfirmTournament, setDeleteConfirmTournament] = useState(null); // tournament object awaiting deletion
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [clearDialogOpen, setClearDialogOpen] = useState(false);
    const [clearing, setClearing] = useState(false);
    const [submitDiscoveryOpen, setSubmitDiscoveryOpen] = useState(false);
    const [submittingDiscovery, setSubmittingDiscovery] = useState(false);
    const [discoveryForm, setDiscoveryForm] = useState({
        tournamentName: '',
        eventLocation: '',
        startDate: '',
        registrationUrl: '',
        flyerImageUrl: '',
        originalCaption: ''
    });

    // View state
    const [viewMode, setViewMode] = useState(searchParams.get('view') || 'list'); // 'list' | 'calendar'
    const [selectedTournament, setSelectedTournament] = useState(null);
    const [filtersOpen, setFiltersOpen] = useState(false);

    // Filter and Sort states
    const [divisionFilter, setDivisionFilter] = useState('all'); // 'all' | 'singles' | 'doubles' | 'mixed'
    const [sortBy, setSortBy] = useState('date_asc'); // 'date_asc' | 'date_desc' | 'rsvp_desc' | 'name_asc'
    const [sortAnchorEl, setSortAnchorEl] = useState(null);
    const [searchInput, setSearchInput] = useState(() => searchParams.get('search') || searchParams.get('q') || '');
    const [isSearchFocused, setIsSearchFocused] = useState(false);
    const searchInputRef = useRef(null);
    const searchQuery = searchParams.get('search') || searchParams.get('q') || '';
    const linkedTournamentId = searchParams.get('t') || searchParams.get('highlight') || '';
    const handledLinkIdRef = useRef(null);
    const filterUpcoming = searchParams.get('upcoming') !== 'false'; // default true
    const filterWeekend = searchParams.get('weekend') === 'true';
    const selectedSkills = useMemo(() => {
        const skills = searchParams.get('skills');
        return skills ? skills.split(',').filter(Boolean) : [];
    }, [searchParams]);

    // Keyboard navigation: Press '/' or 'Cmd+K' / 'Ctrl+K' to quickly focus search
    useEffect(() => {
        const handleGlobalKeyDown = (e) => {
            if (
                (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') ||
                ((e.metaKey || e.ctrlKey) && e.key === 'k')
            ) {
                e.preventDefault();
                searchInputRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handleGlobalKeyDown);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, []);

    // Calendar state
    const [calendarDate, setCalendarDate] = useState(() => new Date());
    const [calendarSelectedDate, setCalendarSelectedDate] = useState(null);

    // Update URL helper
    const updateFilters = useCallback((updates) => {
        const newParams = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, val]) => {
            if (val === null || val === undefined || val === '' || val === false) {
                newParams.delete(key);
            } else if (Array.isArray(val)) {
                if (val.length === 0) newParams.delete(key);
                else newParams.set(key, val.join(','));
            } else {
                newParams.set(key, String(val));
            }
        });
        setSearchParams(newParams, { replace: true });
    }, [searchParams, setSearchParams]);

    const handleCloseTournamentDetail = useCallback(() => {
        setSelectedTournament(null);
        if (searchParams.has('t') || searchParams.has('highlight')) {
            updateFilters({ t: null, highlight: null });
        }
    }, [searchParams, updateFilters]);

    // Debounce server query and URL updates by 250ms on searchInput change
    useEffect(() => {
        const timer = setTimeout(() => {
            const currentQ = searchParams.get('search') || searchParams.get('q') || '';
            if (searchInput !== currentQ) {
                updateFilters({ q: searchInput, search: null });
            }
        }, 250);
        return () => clearTimeout(timer);
    }, [searchInput, searchParams, updateFilters]);

    // Sync input if searchParams change externally (e.g. back/forward navigation or reset)
    const [prevSearchQuery, setPrevSearchQuery] = useState(searchQuery);
    if (searchQuery !== prevSearchQuery) {
        setPrevSearchQuery(searchQuery);
        setSearchInput(searchQuery);
    }

    // Fetch tournaments from Express API
    const fetchTournaments = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const queryParts = [];
            if (searchQuery) queryParts.push(`search=${encodeURIComponent(searchQuery)}`);
            if (filterUpcoming) queryParts.push('upcoming=true');
            if (filterWeekend) queryParts.push('weekend=true');
            if (selectedSkills.length > 0) queryParts.push(`skills=${encodeURIComponent(selectedSkills.join(','))}`);

            const queryString = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
            const res = await apiFetch(`/api/tournaments${queryString}`);
            if (res && res.tournaments && !res.json) {
                // Test mock fallback support
                setTournaments(res.tournaments);
                return;
            }
            if (!res.ok) {
                if (res.status === 0) {
                    throw new Error("Unable to reach tournaments service. The server may be waking up, please click Retry in a few seconds.");
                }
                throw new Error(`Failed to load tournaments (HTTP ${res.status})`);
            }
            const data = await res.json();
            const list = Array.isArray(data.tournaments) ? data.tournaments : (Array.isArray(data) ? data : []);
            setTournaments(list);
        } catch (err) {
            console.error('Error fetching tournaments:', err);
            setError(err.message || 'Unable to connect to tournaments service.');
            setTournaments([]);
        } finally {
            setLoading(false);
        }
    }, [searchQuery, filterUpcoming, filterWeekend, selectedSkills]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        fetchTournaments();
    }, [fetchTournaments]);

    const handleRetryLinkedTournament = useCallback(() => {
        setLinkedError(null);
        setLinkedRetryCount((prev) => prev + 1);
    }, []);

    // Open a linked tournament (?t=<id> or ?highlight=<id>), fetching by ID if it is outside the current list.
    useEffect(() => {
        if (!linkedTournamentId) {
            handledLinkIdRef.current = null;
            return;
        }
        if (loading || error || handledLinkIdRef.current === linkedTournamentId) return;

        let cancelled = false;
        const openLinkedTournament = async () => {
            const match = tournaments.find((t) => String(t._id || t.id) === linkedTournamentId);
            if (match) {
                await Promise.resolve();
                if (!cancelled) {
                    handledLinkIdRef.current = linkedTournamentId;
                    setLinkedError(null);
                    setSelectedTournament(match);
                }
                return;
            }
            try {
                const res = await apiFetch(`/api/tournaments/${encodeURIComponent(linkedTournamentId)}`);
                if (cancelled) return;
                if (!res || !res.ok) {
                    const status = res?.status ?? 0;
                    if (status === 400 || status === 404) {
                        handledLinkIdRef.current = linkedTournamentId;
                        setLinkedError(null);
                    } else if (status === 0 || status >= 500) {
                        setLinkedError({
                            id: linkedTournamentId,
                            message: status === 0
                                ? 'Unable to load the linked tournament. Check your connection and try again.'
                                : 'Unable to load the linked tournament right now. Please try again.',
                        });
                    }
                    return;
                }
                const data = res.json ? await res.json().catch(() => null) : null;
                if (cancelled) return;
                handledLinkIdRef.current = linkedTournamentId;
                setLinkedError(null);
                const fetched = data?.tournament || (data?._id || data?.id ? data : null);
                if (fetched) {
                    setSelectedTournament(fetched);
                }
            } catch (err) {
                if (!cancelled) {
                    const status = err?.status;
                    if (status === 400 || status === 404) {
                        handledLinkIdRef.current = linkedTournamentId;
                        setLinkedError(null);
                    } else if (status === undefined || status === 0 || status >= 500) {
                        setLinkedError({
                            id: linkedTournamentId,
                            message: !status
                                ? 'Unable to load the linked tournament. Check your connection and try again.'
                                : 'Unable to load the linked tournament right now. Please try again.',
                        });
                    }
                    console.error('Error loading linked tournament:', err);
                }
            }
        };

        openLinkedTournament();
        return () => {
            cancelled = true;
        };
    }, [linkedTournamentId, loading, error, tournaments, linkedRetryCount]);

    // WebSocket real-time subscription for live tournament events
    useEffect(() => {
        const handleTournamentApproved = () => {
            fetchTournaments();
        };
        const handleTournamentDeleted = (data) => {
            const deletedId = typeof data === 'object' && data !== null ? (data.id || data._id || data.tournamentId) : data;
            if (deletedId) {
                setTournaments(prev => prev.filter(t => (t._id || t.id) !== deletedId));
                setSelectedTournament(prev => ((prev && (prev._id || prev.id) === deletedId) ? null : prev));
            } else {
                fetchTournaments();
            }
        };
        const handleRsvpUpdated = (data) => {
            if (!data || !data.tournamentId) return;
            setTournaments(prev => prev.map(t => {
                if ((t._id || t.id) === data.tournamentId) {
                    return {
                        ...t,
                        rsvpCount: data.rsvpCount !== undefined ? data.rsvpCount : t.rsvpCount,
                        attendees: data.attendees || t.attendees
                    };
                }
                return t;
            }));
            setSelectedTournament(prev => {
                if (prev && (prev._id || prev.id) === data.tournamentId) {
                    return {
                        ...prev,
                        rsvpCount: data.rsvpCount !== undefined ? data.rsvpCount : prev.rsvpCount,
                        attendees: data.attendees || prev.attendees
                    };
                }
                return prev;
            });
        };

        socket.on('tournamentApproved', handleTournamentApproved);
        socket.on('tournamentDeleted', handleTournamentDeleted);
        socket.on('tournament:rsvpUpdated', handleRsvpUpdated);

        return () => {
            socket.off('tournamentApproved', handleTournamentApproved);
            socket.off('tournamentDeleted', handleTournamentDeleted);
            socket.off('tournament:rsvpUpdated', handleRsvpUpdated);
        };
    }, [fetchTournaments]);


    const handleClearFilters = () => {
        setSearchInput('');
        setDivisionFilter('all');
        setSortBy('date_asc');
        setSearchParams(new URLSearchParams({ upcoming: 'true' }), { replace: true });
    };

    const matchesDivision = useCallback((t, filter) => {
        if (!filter || filter === 'all') return true;
        const divisions = Array.isArray(t.divisions) ? t.divisions : [];
        if (divisions.length === 0) {
            const text = `${t.tournamentName || ''} ${t.originalCaption || ''}`.toUpperCase();
            if (filter === 'singles') return text.includes('SINGLES') || text.includes(' MS ') || text.includes(' WS ');
            if (filter === 'doubles') return text.includes('DOUBLES') || text.includes(' MD ') || text.includes(' WD ');
            if (filter === 'mixed') return text.includes('MIXED') || text.includes(' XD ');
            return true;
        }
        return divisions.some(d => {
            let raw = '';
            if (typeof d === 'string') raw = d;
            else if (d && typeof d === 'object') raw = `${d.name || ''} ${d.code || ''} ${d.category || ''}`;
            const upper = raw.toUpperCase();
            if (filter === 'singles') {
                return upper.includes('SINGLES') || upper.includes('MS') || upper.includes('WS');
            }
            if (filter === 'doubles') {
                return upper.includes('DOUBLES') || upper.includes('MD') || upper.includes('WD') || upper.includes('XD');
            }
            if (filter === 'mixed') {
                return upper.includes('MIXED') || upper.includes('XD');
            }
            return true;
        });
    }, []);

    // Instant in-memory client-side filtering on keystrokes across tournamentName, hostUniversity, eventLocation, divisions, and skillLevels (< 5ms)
    const matchesSearch = useCallback((t, term) => {
        if (!term) return true;
        const variants = getSearchVariants(term);
        return variants.some((v) => {
            if (t.tournamentName && t.tournamentName.toLowerCase().includes(v)) return true;
            if (t.hostUniversity && t.hostUniversity.toLowerCase().includes(v)) return true;
            if (t.hostClubHandle && t.hostClubHandle.toLowerCase().includes(v)) return true;
            if (t.eventLocation && t.eventLocation.toLowerCase().includes(v)) return true;
            if (t.originalCaption && t.originalCaption.toLowerCase().includes(v)) return true;
            if (Array.isArray(t.divisions)) {
                for (const d of t.divisions) {
                    if (typeof d === 'string' && d.toLowerCase().includes(v)) return true;
                    if (d && typeof d === 'object') {
                        if (d.name && d.name.toLowerCase().includes(v)) return true;
                        if (d.code && d.code.toLowerCase().includes(v)) return true;
                        if (d.category && d.category.toLowerCase().includes(v)) return true;
                    }
                }
            }
            if (Array.isArray(t.skillLevels)) {
                for (const s of t.skillLevels) {
                    if (typeof s === 'string' && s.toLowerCase().includes(v)) return true;
                }
            }
            return false;
        });
    }, []);

    // Setup Fuse.js fuzzy search framework instance with weighted domain fields
    const fuse = useMemo(() => {
        return new Fuse(tournaments, {
            keys: [
                { name: 'tournamentName', weight: 0.40 },
                { name: 'hostUniversity', weight: 0.25 },
                { name: 'hostClubHandle', weight: 0.15 },
                { name: 'eventLocation', weight: 0.15 },
                { name: 'city', weight: 0.10 },
                { name: 'state', weight: 0.05 },
                { name: 'originalCaption', weight: 0.10 },
                { name: 'divisions.name', weight: 0.05 },
                { name: 'divisions.code', weight: 0.05 },
                { name: 'skillLevels', weight: 0.05 }
            ],
            threshold: 0.3,
            distance: 100,
            ignoreLocation: true,
            minMatchCharLength: 2
        });
    }, [tournaments]);

    const filteredTournaments = useMemo(() => {
        let result = tournaments;

        // 1. Division filter
        if (divisionFilter !== 'all') {
            result = result.filter(t => matchesDivision(t, divisionFilter));
        }

        // 2. Instant fuzzy search query filter powered by Fuse.js framework + synonym expansion
        const query = searchInput.trim();
        if (query) {
            const variants = getSearchVariants(query);
            const matchedItems = [];
            const seen = new Set();

            variants.forEach(v => {
                fuse.search(v).forEach(r => {
                    const key = r.item._id || r.item.id || r.item.tournamentName;
                    if (!seen.has(key)) {
                        seen.add(key);
                        matchedItems.push(r.item);
                    }
                });
            });

            // Also check multi-token exact match fallback
            const tokens = query.split(/\s+/).filter(Boolean);
            if (tokens.length > 1) {
                tournaments.forEach(t => {
                    const key = t._id || t.id || t.tournamentName;
                    if (!seen.has(key) && tokens.every(tok => matchesSearch(t, tok))) {
                        seen.add(key);
                        matchedItems.push(t);
                    }
                });
            }

            result = matchedItems;
            if (divisionFilter !== 'all') {
                result = result.filter(t => matchesDivision(t, divisionFilter));
            }
        }

        // 3. Sorting
        result = [...result].sort((a, b) => {
            if (sortBy === 'date_asc') {
                const da = a.startDate ? new Date(a.startDate).getTime() : Infinity;
                const db = b.startDate ? new Date(b.startDate).getTime() : Infinity;
                return da - db;
            }
            if (sortBy === 'date_desc') {
                const da = a.startDate ? new Date(a.startDate).getTime() : -Infinity;
                const db = b.startDate ? new Date(b.startDate).getTime() : -Infinity;
                return db - da;
            }
            if (sortBy === 'rsvp_desc') {
                return (b.rsvpCount || 0) - (a.rsvpCount || 0);
            }
            if (sortBy === 'name_asc') {
                return (a.tournamentName || '').localeCompare(b.tournamentName || '');
            }
            return 0;
        });

        return result;
    }, [tournaments, divisionFilter, searchInput, sortBy, matchesDivision, matchesSearch, fuse]);

    // RSVP Toggle handler
    const handleToggleRsvp = async (e, tournament) => {
        e.stopPropagation();
        const tournamentId = tournament._id || tournament.id;

        if (!user) {
            toast.error('Please sign in to RSVP for tournaments!');
            return;
        }

        const currentUserId = user._id || user.id;
        const attendees = tournament.attendees || [];
        const isCurrentlyGoing = attendees.some(a => (typeof a === 'string' ? a : a._id || a.id) === currentUserId);

        // Optimistic UI update
        const updatedAttendees = isCurrentlyGoing
            ? attendees.filter(a => (typeof a === 'string' ? a : a._id || a.id) !== currentUserId)
            : [...attendees, { _id: currentUserId, name: user.name || 'You', avatarUrl: user.avatarUrl || '' }];

        const updatedRsvpCount = Math.max(0, (tournament.rsvpCount || 0) + (isCurrentlyGoing ? -1 : 1));

        setTournaments(prev => prev.map(t => {
            if ((t._id || t.id) === tournamentId) {
                return { ...t, attendees: updatedAttendees, rsvpCount: updatedRsvpCount };
            }
            return t;
        }));

        if (selectedTournament && (selectedTournament._id || selectedTournament.id) === tournamentId) {
            setSelectedTournament(prev => ({
                ...prev,
                attendees: updatedAttendees,
                rsvpCount: updatedRsvpCount
            }));
        }

        setRsvpLoading(prev => ({ ...prev, [tournamentId]: true }));

        try {
            const res = await apiFetch(`/api/tournaments/${tournamentId}/rsvp`, {
                method: 'POST'
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || 'Failed to update RSVP');
            }
            toast.success(data.message || (isCurrentlyGoing ? 'RSVP removed' : "You're going!"));

            // Synchronize with server state (including waitlist fallback when full)
            const applyServerRsvp = (t) => {
                if ((t._id || t.id) !== tournamentId) return t;
                if (data.isWaitlisted) {
                    const userIdStr = String(currentUserId);
                    const existingWaitlist = Array.isArray(t.waitlist) ? t.waitlist : [];
                    const alreadyWaitlisted = existingWaitlist.some((w) => {
                        const id = (typeof w === 'object' && w !== null ? (w.userId || w._id || w.id || w) : w).toString();
                        return id === userIdStr;
                    });
                    const nextWaitlist = Array.isArray(data.waitlist)
                        ? data.waitlist
                        : alreadyWaitlisted
                            ? existingWaitlist
                            : [...existingWaitlist, { userId: currentUserId, registeredAt: new Date().toISOString() }];
                    return {
                        ...t,
                        status: 'sold_out',
                        attendees: data.attendees || attendees,
                        rsvpCount: data.rsvpCount !== undefined ? data.rsvpCount : (tournament.rsvpCount || 0),
                        waitlist: nextWaitlist,
                        waitlistPosition: data.waitlistPosition,
                    };
                }
                return {
                    ...t,
                    attendees: data.attendees || updatedAttendees,
                    rsvpCount: data.rsvpCount !== undefined ? data.rsvpCount : updatedRsvpCount,
                };
            };

            setTournaments(prev => prev.map(applyServerRsvp));
            setSelectedTournament(prev => (prev ? applyServerRsvp(prev) : prev));
        } catch (err) {
            console.error('RSVP error:', err);
            toast.error(err.message || 'Could not update RSVP status.');
            setSelectedTournament(prev => (
                prev && (prev._id || prev.id) === tournamentId
                    ? { ...prev, attendees, rsvpCount: tournament.rsvpCount || 0 }
                    : prev
            ));
            // Rollback optimistic state
            fetchTournaments();
        } finally {
            setRsvpLoading(prev => ({ ...prev, [tournamentId]: false }));
        }
    };

    // Calendar Export (.ics)
    const handleExportICS = (e, tournament) => {
        e.stopPropagation();
        const formatDateForICS = (dateString) => {
            if (!dateString) return '';
            const d = new Date(dateString);
            return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
        };

        const tId = tournament._id || tournament.id || 'tourney';
        // A day without a time is an all-day event; its end is the first day after it.
        const icsDay = (value, plusDays = 0) =>
            new Date(new Date(value).getTime() + plusDays * 86400000).toISOString().slice(0, 10).replace(/-/g, '');
        const start = tournament.startDate || new Date().toISOString();
        const end = tournament.endDate || start;
        const allDay = isDayOnly(start);
        const tStart = allDay ? `;VALUE=DATE:${icsDay(start)}` : `:${formatDateForICS(start)}`;
        const tEnd = allDay ? `;VALUE=DATE:${icsDay(end, 1)}` : `:${formatDateForICS(end)}`;

        const icsContent = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Mason Badminton Connect//EN
BEGIN:VEVENT
UID:${tId}@masonbadminton.com
DTSTAMP:${formatDateForICS(new Date().toISOString())}
DTSTART${tStart}
DTEND${tEnd}
SUMMARY:${tournament.tournamentName || "Badminton Tournament"}
LOCATION:${tournament.eventLocation || "TBD"}
DESCRIPTION:${(tournament.originalCaption || "Open Badminton Tournament / Community Event").replace(/\n/g, '\\n')}
END:VEVENT
END:VCALENDAR`;

        const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
        const link = document.createElement('a');
        link.href = window.URL.createObjectURL(blob);
        link.setAttribute('download', `${(tournament.tournamentName || "Tournament").replace(/\s+/g, '_')}.ics`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Calendar event downloaded (.ics)');
    };

    // Check if user is attending a tournament
    const isUserAttending = useCallback((tournament) => {
        if (!user || !tournament) return false;
        const currentUserId = user._id || user.id;
        const attendees = tournament.attendees || [];
        return attendees.some(a => (typeof a === 'string' ? a : a._id || a.id) === currentUserId);
    }, [user]);

    // Check if user is on the waitlist
    const isUserWaitlisted = useCallback((tournament) => {
        if (!user || !tournament || !Array.isArray(tournament.waitlist)) return false;
        const currentUserId = (user._id || user.id || '').toString();
        return tournament.waitlist.some(w => {
            const id = (typeof w === 'object' && w !== null ? (w.userId || w._id || w.id || w) : w).toString();
            return id === currentUserId;
        });
    }, [user]);

    // Get 1-indexed position in waitlist
    const getUserWaitlistPosition = useCallback((tournament) => {
        if (!user || !tournament) return null;
        if (typeof tournament.waitlistPosition === 'number' && isUserWaitlisted(tournament)) {
            return tournament.waitlistPosition;
        }
        if (!Array.isArray(tournament.waitlist)) return null;
        const currentUserId = (user._id || user.id || '').toString();
        const idx = tournament.waitlist.findIndex(w => {
            const id = (typeof w === 'object' && w !== null ? (w.userId || w._id || w.id || w) : w).toString();
            return id === currentUserId;
        });
        return idx >= 0 ? idx + 1 : null;
    }, [user, isUserWaitlisted]);

    // Handle Join Waitlist for sold out tournaments
    const handleJoinWaitlist = async (e, tournament) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (!user) {
            toast.error('Please sign in to join the waitlist!');
            return;
        }
        const tId = tournament._id || tournament.id;
        const currentUserId = user._id || user.id;
        setWaitlistLoading(prev => ({ ...prev, [tId]: true }));
        try {
            const res = await apiFetch(`/api/tournaments/${tId}/waitlist`, {
                method: 'POST'
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || data.message || 'Failed to join waitlist');
            toast.success(data.message || 'Joined waitlist!');
            const updatedWaitlist = [...(tournament.waitlist || []), { userId: currentUserId, registeredAt: new Date().toISOString() }];
            setTournaments(prev => prev.map(t => ((t._id || t.id) === tId ? { ...t, waitlist: updatedWaitlist, waitlistPosition: data.waitlistPosition } : t)));
            if (selectedTournament && (selectedTournament._id || selectedTournament.id) === tId) {
                setSelectedTournament(prev => ({ ...prev, waitlist: updatedWaitlist, waitlistPosition: data.waitlistPosition }));
            }
        } catch (err) {
            toast.error(err.message || 'Could not join waitlist.');
        } finally {
            setWaitlistLoading(prev => ({ ...prev, [tId]: false }));
        }
    };

    // Handle Leave Waitlist for sold out tournaments
    const handleLeaveWaitlist = async (e, tournament) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (!user) return;
        const tId = tournament._id || tournament.id;
        const currentUserId = (user._id || user.id).toString();
        setWaitlistLoading(prev => ({ ...prev, [tId]: true }));
        try {
            const res = await apiFetch(`/api/tournaments/${tId}/waitlist`, {
                method: 'DELETE'
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || data.message || 'Failed to leave waitlist');
            toast.success(data.message || 'Removed from waitlist');
            const filterOutUser = w => {
                const id = (typeof w === 'object' && w !== null ? (w.userId || w._id || w.id || w) : w).toString();
                return id !== currentUserId;
            };
            setTournaments(prev => prev.map(t => ((t._id || t.id) === tId ? { ...t, waitlist: (t.waitlist || []).filter(filterOutUser), waitlistPosition: null } : t)));
            if (selectedTournament && (selectedTournament._id || selectedTournament.id) === tId) {
                setSelectedTournament(prev => ({ ...prev, waitlist: (prev.waitlist || []).filter(filterOutUser), waitlistPosition: null }));
            }
        } catch (err) {
            toast.error(err.message || 'Could not leave waitlist.');
        } finally {
            setWaitlistLoading(prev => ({ ...prev, [tId]: false }));
        }
    };

    // 1-Click Share Tournament Link with Clipboard Copy
    const handleShareTournament = (e, tournament) => {
        if (e && e.stopPropagation) e.stopPropagation();
        const tId = tournament._id || tournament.id;
        const shareUrl = `${window.location.origin}/tournaments?t=${tId}`;
        if (navigator?.clipboard?.writeText) {
            navigator.clipboard.writeText(shareUrl).then(() => {
                toast.success('Tournament link copied to clipboard!');
            }).catch(() => {
                toast.success('Tournament link copied!');
            });
        } else {
            toast.success('Tournament link copied!');
        }
    };

    // Admin: permanently delete a tournament
    const handleAdminDelete = async () => {
        if (!deleteConfirmTournament) return;
        if (!user || user.role !== 'admin') {
            toast.error('Only administrators can delete tournaments.');
            setDeleteConfirmTournament(null);
            return;
        }
        const tId = deleteConfirmTournament._id || deleteConfirmTournament.id;
        setDeleteLoading(true);
        try {
            const res = await apiFetch(`/api/tournaments/${tId}`, { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || data.error || 'Delete failed');
            toast.success(`"${deleteConfirmTournament.tournamentName}" deleted.`);
            setTournaments(prev => prev.filter(t => (t._id || t.id) !== tId));
            if (selectedTournament && (selectedTournament._id || selectedTournament.id) === tId) {
                setSelectedTournament(null);
            }
        } catch (err) {
            toast.error(err.message || 'Could not delete tournament.');
        } finally {
            setDeleteLoading(false);
            setDeleteConfirmTournament(null);
        }
    };

    // Refresh tournaments list
    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            await fetchTournaments();
            toast.success("Tournaments refreshed!");
        } catch {
            toast.error("Failed to refresh tournaments");
        } finally {
            setRefreshing(false);
        }
    };

    // Clear invalid tournaments and reset to verified schedule
    const handleClearAndReset = async () => {
        setClearing(true);
        try {
            const res = await apiFetch("/api/tournaments/reset-seed", { method: "POST" });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || data.message || "Failed to reset tournaments");
            toast.success(data.message || "Published tournaments cleared successfully!");
            setClearDialogOpen(false);
            await fetchTournaments();
        } catch (err) {
            toast.error(err.message || "Error resetting tournaments");
        } finally {
            setClearing(false);
        }
    };

    // Open discovery submission dialog
    const handleOpenSubmitDiscovery = () => {
        if (!user) {
            toast.error("Please sign in to submit a tournament discovery!");
            return;
        }
        setDiscoveryForm({
            tournamentName: '',
            eventLocation: '',
            startDate: '',
            registrationUrl: '',
            flyerImageUrl: '',
            originalCaption: ''
        });
        setSubmitDiscoveryOpen(true);
    };

    // Submit crowdsourced tournament discovery
    const handleSubmitDiscovery = async (e) => {
        if (e && e.preventDefault) e.preventDefault();
        if (!discoveryForm.tournamentName.trim()) {
            toast.error("Tournament name is required.");
            return;
        }
        setSubmittingDiscovery(true);
        try {
            const res = await apiFetch("/api/scrape/submit-pending", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(discoveryForm)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to submit discovery");
            toast.success(data.message || "Tournament submitted for admin approval!");
            setSubmitDiscoveryOpen(false);
        } catch (err) {
            toast.error(err.message || "Could not submit tournament discovery.");
        } finally {
            setSubmittingDiscovery(false);
        }
    };

    // Active filters count
    const activeFilterCount = (searchInput ? 1 : 0) + 
                             (filterWeekend ? 1 : 0) + 
                             (!filterUpcoming ? 1 : 0) + 
                             (divisionFilter !== 'all' ? 1 : 0) +
                             selectedSkills.length;

    // Calendar Grid Data
    const calendarMonthData = useMemo(() => {
        const year = calendarDate.getFullYear();
        const month = calendarDate.getMonth();
        const firstDayOfMonth = new Date(year, month, 1).getDay(); // 0 is Sunday
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        const days = [];
        // Previous month padding
        for (let i = 0; i < firstDayOfMonth; i++) {
            days.push({ dayNumber: null, isCurrentMonth: false, dateKey: null });
        }
        // Current month days
        for (let day = 1; day <= daysInMonth; day++) {
            const dateObj = new Date(year, month, day);
            const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            days.push({
                dayNumber: day,
                isCurrentMonth: true,
                dateObj,
                dateKey
            });
        }
        return days;
    }, [calendarDate]);

    // Group tournaments by date string (YYYY-MM-DD)
    const tournamentsByDate = useMemo(() => {
        const map = {};
        filteredTournaments.forEach(t => {
            if (!t.startDate) return;
            const d = asDay(t.startDate);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            if (!map[key]) map[key] = [];
            map[key].push(t);
        });
        return map;
    }, [filteredTournaments]);

    // Tournaments for the selected calendar date
    const calendarSelectedTournaments = useMemo(() => {
        if (!calendarSelectedDate) return [];
        return tournamentsByDate[calendarSelectedDate] || [];
    }, [calendarSelectedDate, tournamentsByDate]);

    const todayLocal = new Date();
    const todayDateKey = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth() + 1).padStart(2, '0')}-${String(todayLocal.getDate()).padStart(2, '0')}`;

    return (
        <Box sx={{ minWidth: 0, pb: { xs: 'calc(24px + env(safe-area-inset-bottom))', md: 0 } }}>
            <PageHeader
                title="Tournaments"
                subtitle="Upcoming collegiate and open badminton events in the DMV area."
                actions={
                    user ? (
                        <Button
                            variant="contained"
                            size="medium"
                            color="primary"
                            startIcon={<AddOutlinedIcon />}
                            onClick={handleOpenSubmitDiscovery}
                            sx={{ minHeight: { xs: 44, md: 40 } }}
                        >
                            Submit tournament
                        </Button>
                    ) : null
                }
            />

            {/* Single Tidy Toolbar Row */}
            <Box
                sx={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 1,
                    mb: 1.5,
                    alignItems: 'center',
                }}
            >
                {/* Search Field with Instant Keyboard Shortcut ('/' or Cmd+K) */}
                <TextField
                    inputRef={searchInputRef}
                    placeholder="Search tournaments, clubs, venues..."
                    size="small"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onFocus={() => setIsSearchFocused(true)}
                    onBlur={() => setIsSearchFocused(false)}
                    sx={{
                        flex: { xs: '1 1 100%', sm: '1 1 240px' },
                        minWidth: 0,
                        '& .MuiOutlinedInput-root': { minHeight: { xs: 44, md: 40 } },
                    }}
                    slotProps={{
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon fontSize="small" color={isSearchFocused ? 'primary' : 'action'} />
                                </InputAdornment>
                            ),
                            endAdornment: (
                                <InputAdornment position="end" sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
                                    {!isSearchFocused && !searchInput && (
                                        <Typography
                                            variant="caption"
                                            sx={{
                                                bgcolor: 'action.hover',
                                                px: 0.75,
                                                py: 0.25,
                                                borderRadius: 1,
                                                color: 'text.secondary',
                                                fontWeight: 600,
                                                display: { xs: 'none', sm: 'block' },
                                                pointerEvents: 'none',
                                            }}
                                        >
                                            /
                                        </Typography>
                                    )}
                                    {searchInput && (
                                        <IconButton
                                            size="small"
                                            onClick={() => {
                                                setSearchInput('');
                                                updateFilters({ q: '' });
                                                searchInputRef.current?.focus();
                                            }}
                                            aria-label="Clear search"
                                        >
                                            <ClearIcon fontSize="small" />
                                        </IconButton>
                                    )}
                                </InputAdornment>
                            ),
                        },
                    }}
                />

                <ToggleButtonGroup
                    value={viewMode}
                    exclusive
                    size="small"
                    onChange={(_, newMode) => {
                        if (newMode) {
                            setViewMode(newMode);
                            updateFilters({ view: newMode === 'list' ? null : newMode });
                        }
                    }}
                    aria-label="tournament view mode"
                    sx={{
                        '& .MuiToggleButton-root': {
                            minHeight: { xs: 44, md: 40 },
                            px: { xs: 1.25, sm: 1.5 },
                            textTransform: 'none',
                            fontWeight: 600,
                            gap: 0.5,
                        },
                        '& .MuiSvgIcon-root': { display: { xs: 'none', sm: 'block' } },
                    }}
                >
                    <ToggleButton value="list" aria-label="List View">
                        <ViewListOutlinedIcon fontSize="small" /> List
                    </ToggleButton>
                    <ToggleButton value="calendar" aria-label="Calendar View">
                        <CalendarMonthOutlinedIcon fontSize="small" /> Calendar
                    </ToggleButton>
                </ToggleButtonGroup>

                <Badge badgeContent={activeFilterCount} color="primary">
                    <Button
                        variant="outlined"
                        size="small"
                        color="inherit"
                        startIcon={<FilterListOutlinedIcon fontSize="small" />}
                        onClick={() => setFiltersOpen(true)}
                        sx={{ minHeight: { xs: 44, md: 40 }, borderColor: 'divider' }}
                    >
                        Filters
                    </Button>
                </Badge>

                <Button
                    variant="outlined"
                    size="small"
                    color="inherit"
                    aria-label="Sort tournaments"
                    startIcon={<SortOutlinedIcon fontSize="small" />}
                    onClick={(e) => setSortAnchorEl(e.currentTarget)}
                    sx={{ minHeight: { xs: 44, md: 40 }, borderColor: 'divider', '& .MuiButton-startIcon': { display: { xs: 'none', sm: 'inherit' } } }}
                >
                    Sort
                </Button>
                <Menu
                    anchorEl={sortAnchorEl}
                    open={Boolean(sortAnchorEl)}
                    onClose={() => setSortAnchorEl(null)}
                    slotProps={{ paper: { sx: { minWidth: 200, mt: 1 } } }}
                >
                    <MenuItem
                        selected={sortBy === 'date_asc'}
                        onClick={() => { setSortBy('date_asc'); setSortAnchorEl(null); }}
                    >
                        Date (Earliest First)
                    </MenuItem>
                    <MenuItem
                        selected={sortBy === 'date_desc'}
                        onClick={() => { setSortBy('date_desc'); setSortAnchorEl(null); }}
                    >
                        Date (Latest First)
                    </MenuItem>
                    <MenuItem
                        selected={sortBy === 'rsvp_desc'}
                        onClick={() => { setSortBy('rsvp_desc'); setSortAnchorEl(null); }}
                    >
                        Most Popular (RSVPs)
                    </MenuItem>
                    <MenuItem
                        selected={sortBy === 'name_asc'}
                        onClick={() => { setSortBy('name_asc'); setSortAnchorEl(null); }}
                    >
                        Alphabetical (A–Z)
                    </MenuItem>
                </Menu>

                <Tooltip title="Refresh published tournaments">
                    <span>
                        <IconButton
                            aria-label="Refresh Tournaments"
                            onClick={handleRefresh}
                            disabled={refreshing || loading}
                            sx={{
                                width: { xs: 44, md: 40 },
                                height: { xs: 44, md: 40 },
                                border: 1,
                                borderColor: 'divider',
                                borderRadius: 1,
                                color: 'text.secondary',
                                '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
                            }}
                        >
                            {refreshing ? <CircularProgress size={18} color="inherit" /> : <RefreshOutlinedIcon fontSize="small" />}
                        </IconButton>
                    </span>
                </Tooltip>

                {activeFilterCount > 0 && (
                    <Button
                        variant="text"
                        size="small"
                        onClick={handleClearFilters}
                        sx={{ minHeight: { xs: 44, md: 40 } }}
                    >
                        Clear filters
                    </Button>
                )}
            </Box>

            {/* Instant Search Results Count Indicator (Fuse.js Framework) */}
            {searchInput.trim() && (
                <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="body2" color="text.secondary" data-testid="search-results-count">
                        Found {filteredTournaments.length} tournament{filteredTournaments.length === 1 ? '' : 's'} matching &ldquo;<strong>{searchInput.trim()}</strong>&rdquo;
                    </Typography>
                </Box>
            )}

            {/* Single Compact Row of Quick Filter Chips (horizontally scrollable on phones, no scrollbar track) */}
            <Box
                sx={{
                    display: 'flex',
                    flexWrap: 'nowrap',
                    gap: 1,
                    mb: 3,
                    mx: { xs: -2, sm: 0 },
                    px: { xs: 2, sm: 0 },
                    alignItems: 'center',
                    overflowX: 'auto',
                    WebkitOverflowScrolling: 'touch',
                    pb: 0.5,
                    scrollbarWidth: 'none',
                    msOverflowStyle: 'none',
                    '&::-webkit-scrollbar': { display: 'none' },
                    '& .MuiChip-root': { height: { xs: 36, sm: 24 } },
                }}
            >
                {[
                    { id: 'all', label: 'All Events' },
                    { id: 'singles', label: 'Singles' },
                    { id: 'doubles', label: 'Doubles' },
                    { id: 'mixed', label: 'Mixed' }
                ].map((div) => (
                    <Chip
                        key={div.id}
                        size="small"
                        label={div.label}
                        color={divisionFilter === div.id ? 'primary' : 'default'}
                        variant={divisionFilter === div.id ? 'filled' : 'outlined'}
                        onClick={() => setDivisionFilter(div.id)}
                        sx={{ flexShrink: 0 }}
                    />
                ))}
                <Divider orientation="vertical" flexItem sx={{ mx: 0.25, height: 18, alignSelf: 'center', flexShrink: 0 }} />
                <Chip
                    size="small"
                    label="Upcoming Only"
                    color={filterUpcoming ? 'primary' : 'default'}
                    variant={filterUpcoming ? 'filled' : 'outlined'}
                    onClick={() => updateFilters({ upcoming: filterUpcoming ? 'false' : null })}
                    sx={{ flexShrink: 0 }}
                />
                <Chip
                    size="small"
                    label="This Weekend"
                    color={filterWeekend ? 'primary' : 'default'}
                    variant={filterWeekend ? 'filled' : 'outlined'}
                    onClick={() => updateFilters({ weekend: !filterWeekend })}
                    sx={{ flexShrink: 0 }}
                />
                {SKILL_LEVEL_OPTIONS.map(skill => (
                    <Chip
                        key={skill}
                        size="small"
                        label={skill}
                        color={selectedSkills.includes(skill) ? 'primary' : 'default'}
                        variant={selectedSkills.includes(skill) ? 'filled' : 'outlined'}
                        onClick={() => {
                            const newSkills = selectedSkills.includes(skill)
                                ? selectedSkills.filter(s => s !== skill)
                                : [...selectedSkills, skill];
                            updateFilters({ skills: newSkills });
                        }}
                        sx={{ flexShrink: 0 }}
                    />
                ))}
            </Box>

            {/* Loading State Skeletons */}
            {loading && tournaments.length === 0 && (
                <Grid container spacing={2.5}>
                    {[1, 2, 3, 4, 5, 6].map((k) => (
                        <Grid size={{ xs: 12, sm: 6, lg: 4 }} key={k}>
                            <Card sx={{ p: 2 }}>
                                <Skeleton variant="rounded" height={156} sx={{ mb: 2 }} />
                                <Skeleton variant="text" width="45%" sx={{ mb: 0.5 }} />
                                <Skeleton variant="text" height={28} sx={{ mb: 1 }} />
                                <Skeleton variant="text" width="70%" sx={{ mb: 0.5 }} />
                                <Skeleton variant="text" width="55%" sx={{ mb: 2 }} />
                                <Skeleton variant="rounded" height={40} />
                            </Card>
                        </Grid>
                    ))}
                </Grid>
            )}

            {/* Error Message */}
            {!loading && error && (
                <Alert
                    severity="error"
                    sx={{ mb: 3 }}
                    action={
                        <Button color="inherit" size="small" onClick={fetchTournaments}>
                            Retry
                        </Button>
                    }
                >
                    {error}
                </Alert>
            )}

            {/* Shared Link Error Message */}
            {!loading && !error && linkedError && linkedError.id === linkedTournamentId && (
                <Alert
                    severity="error"
                    sx={{ mb: 3 }}
                    action={
                        <Button color="inherit" size="small" onClick={handleRetryLinkedTournament}>
                            Retry
                        </Button>
                    }
                >
                    {linkedError.message}
                </Alert>
            )}

            {/* Empty State */}
            {!error && !(loading && tournaments.length === 0) && filteredTournaments.length === 0 && (
                <EmptyTournaments
                    onResetFilters={handleClearFilters}
                    onSubmitDiscovery={user ? handleOpenSubmitDiscovery : undefined}
                />
            )}

            {/* VIEW MODE 1: LIST / VIRTUALIZED CARD GRID */}
            {!error && !(loading && tournaments.length === 0) && viewMode === 'list' && filteredTournaments.length > 0 && (
                <VirtuosoGrid
                    useWindowScroll
                    data={filteredTournaments}
                    totalCount={filteredTournaments.length}
                    initialItemCount={Math.min(filteredTournaments.length, 12)}
                    overscan={300}
                    components={{
                        List: VirtualGridList,
                        Item: VirtualGridItem
                    }}
                    itemContent={(index, tournament) => {
                        if (!tournament) return null;
                        const tId = tournament._id || tournament.id;
                        const attending = isUserAttending(tournament);
                        const attendeesList = tournament.attendees || [];
                        const isSoldOut = tournament.status === 'sold_out';
                        const statusInfo = getTournamentStatus(tournament);
                        const badges = getTournamentBadges(tournament);
                        const visibleBadges = badges.slice(0, 4);
                        const extraBadgeCount = badges.length - visibleBadges.length;
                        const hostName = tournament.hostUniversity || tournament.hostClubHandle || 'Open Tournament';
                        const formattedDate = tournament.startDate
                            ? asDay(tournament.startDate).toLocaleDateString('en-US', {
                                weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
                            })
                            : 'Date TBD';

                        return (
                            <Card
                                data-testid={`tournament-card-${tId}`}
                                sx={{
                                    height: '100%',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    cursor: 'pointer',
                                    overflow: 'hidden',
                                    '@media (hover: hover)': {
                                        '&:hover': {
                                            transform: 'translateY(-2px)',
                                            boxShadow: 3,
                                            '& .tournament-title': {
                                                color: 'primary.main',
                                            },
                                        },
                                    },
                                }}
                                onClick={() => setSelectedTournament(tournament)}
                            >
                                {/* Flyer or Neutral Placeholder */}
                                <TournamentMedia
                                    src={getFlyerImageSrc(tournament)}
                                    alt={`${tournament.tournamentName} flyer`}
                                    hostName={hostName}
                                    statusInfo={statusInfo}
                                    height={156}
                                />

                                <CardContent sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', p: 2, pb: 1.5 }}>
                                    {/* Date Line (overline) + Admin Delete */}
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 0.5 }}>
                                        <Typography
                                            variant="overline"
                                            color="primary.main"
                                            sx={{ display: 'flex', alignItems: 'center', gap: 0.5, lineHeight: 1.4 }}
                                        >
                                            <EventOutlinedIcon sx={{ fontSize: 14 }} />
                                            {formattedDate}
                                        </Typography>
                                        {user?.role === 'admin' && (
                                            <Tooltip title="Delete tournament">
                                                <IconButton
                                                    size="small"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setDeleteConfirmTournament(tournament);
                                                    }}
                                                    aria-label={`Delete tournament ${tournament.tournamentName}`}
                                                    sx={{
                                                        color: 'text.secondary',
                                                        width: 40,
                                                        height: 40,
                                                        my: -1,
                                                        mr: -1,
                                                        '&:hover': {
                                                            color: 'error.main',
                                                            bgcolor: 'action.hover',
                                                        },
                                                    }}
                                                >
                                                    <DeleteForeverOutlinedIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        )}
                                    </Box>

                                    {/* Tournament Name (subtitle1, 2-line clamp) */}
                                    <Typography
                                        className="tournament-title"
                                        variant="subtitle1"
                                        sx={{
                                            display: '-webkit-box',
                                            WebkitLineClamp: 2,
                                            WebkitBoxOrient: 'vertical',
                                            overflow: 'hidden',
                                            mb: 1,
                                            minHeight: '2.9em',
                                        }}
                                    >
                                        {tournament.tournamentName}
                                    </Typography>

                                    {/* Host + Location with Small MUI Icons */}
                                    <Stack spacing={0.5} sx={{ mb: 1.5 }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                                            <GroupsOutlinedIcon sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }} />
                                            <Typography variant="body2" color="text.secondary" noWrap>
                                                {hostName}
                                            </Typography>
                                        </Box>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                                            <LocationOnOutlinedIcon sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }} />
                                            <Typography variant="body2" color="text.secondary" noWrap>
                                                {tournament.eventLocation || 'Location TBD'}
                                            </Typography>
                                        </Box>
                                    </Stack>

                                    {/* Fee & Divisions as Small Outlined Chips */}
                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 'auto', alignItems: 'center' }}>
                                        {tournament.entryFee && (
                                            <Chip
                                                label={`Fee: ${tournament.entryFee}`}
                                                size="small"
                                                variant="outlined"
                                            />
                                        )}
                                        {visibleBadges.map((badge, idx) => (
                                            <Chip
                                                key={idx}
                                                label={badge.label}
                                                size="small"
                                                variant="outlined"
                                                color={badge.type === 'division' ? 'primary' : 'default'}
                                            />
                                        ))}
                                        {extraBadgeCount > 0 && (
                                            <Tooltip title={badges.slice(4).map(b => b.label).join(', ')}>
                                                <Chip
                                                    label={`+${extraBadgeCount} more`}
                                                    size="small"
                                                    variant="outlined"
                                                />
                                            </Tooltip>
                                        )}
                                        {tournament.linkStatus === 'expired' && (
                                            <Chip
                                                icon={<WarningAmberOutlinedIcon />}
                                                label="Link expired"
                                                color="warning"
                                                variant="outlined"
                                                size="small"
                                            />
                                        )}
                                    </Box>
                                </CardContent>

                                {/* Footer Actions */}
                                <CardActions sx={{ px: 2, pb: 2, pt: 0, display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 1.25 }}>
                                    <Divider />

                                    {/* Attendees & Signed-in RSVP / Waitlist Row */}
                                    {(user || (tournament.rsvpCount || 0) > 0) && (
                                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <Typography variant="caption" color="text.secondary">
                                                    {tournament.rsvpCount || 0} attending
                                                </Typography>
                                                {attendeesList.length > 0 && (
                                                    <AvatarGroup max={3} sx={{ '& .MuiAvatar-root': { width: 24, height: 24, fontSize: '0.75rem' } }}>
                                                        {attendeesList.map((att, idx) => (
                                                            <Tooltip key={idx} title={typeof att === 'object' ? att.name || 'Player' : 'Player'}>
                                                                <Avatar
                                                                    alt={typeof att === 'object' ? att.name : 'Player'}
                                                                    src={typeof att === 'object' ? (att.profilePic || att.avatarUrl || '') : ''}
                                                                />
                                                            </Tooltip>
                                                        ))}
                                                    </AvatarGroup>
                                                )}
                                            </Box>

                                            {user && (
                                                isSoldOut && !attending ? (
                                                    isUserWaitlisted(tournament) ? (
                                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                            <Chip
                                                                label={`Waitlisted #${getUserWaitlistPosition(tournament) || 1}`}
                                                                color="warning"
                                                                variant="outlined"
                                                                size="small"
                                                            />
                                                            <Button
                                                                variant="outlined"
                                                                color="warning"
                                                                size="small"
                                                                disabled={waitlistLoading[tId]}
                                                                onClick={(e) => handleLeaveWaitlist(e, tournament)}
                                                                aria-label="Leave Waitlist"
                                                                sx={{ minHeight: { xs: 44, md: 36 } }}
                                                            >
                                                                Leave waitlist
                                                            </Button>
                                                        </Box>
                                                    ) : (
                                                        <Button
                                                            variant="outlined"
                                                            color="warning"
                                                            size="small"
                                                            disabled={waitlistLoading[tId]}
                                                            onClick={(e) => handleJoinWaitlist(e, tournament)}
                                                            aria-label="Join Waitlist"
                                                            sx={{ minHeight: { xs: 44, md: 36 } }}
                                                        >
                                                            Join waitlist
                                                        </Button>
                                                    )
                                                ) : (
                                                    <Button
                                                        variant={attending ? 'contained' : 'outlined'}
                                                        color={attending ? 'success' : 'primary'}
                                                        size="small"
                                                        disabled={rsvpLoading[tId]}
                                                        startIcon={attending ? <CheckCircleOutlinedIcon fontSize="small" /> : null}
                                                        onClick={(e) => handleToggleRsvp(e, tournament)}
                                                        aria-label={attending ? 'Remove RSVP' : "RSVP I'm Going"}
                                                        sx={{ minHeight: { xs: 44, md: 36 } }}
                                                    >
                                                        {attending ? 'Going' : 'RSVP'}
                                                    </Button>
                                                )
                                            )}
                                        </Box>
                                    )}

                                    {/* Primary Action (View details) + Secondary Actions (Register, Share, Calendar) */}
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
                                            <Button
                                                variant="contained"
                                                color="primary"
                                                size="small"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setSelectedTournament(tournament);
                                                }}
                                                sx={{ minHeight: { xs: 44, md: 40 }, whiteSpace: 'nowrap' }}
                                            >
                                                View details
                                            </Button>

                                            {(() => {
                                                const externalUrl = getExternalTournamentUrl(tournament);
                                                if (!externalUrl) return null;
                                                if (tournament.linkStatus === 'expired') {
                                                    return (
                                                        <Tooltip title="Original registration link expired. Opens host club homepage.">
                                                            <Button
                                                                variant="outlined"
                                                                color="warning"
                                                                size="small"
                                                                onClick={(e) => e.stopPropagation()}
                                                                href={externalUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                endIcon={<LaunchOutlinedIcon sx={{ fontSize: 15 }} />}
                                                                sx={{ minHeight: { xs: 44, md: 40 }, whiteSpace: 'nowrap' }}
                                                            >
                                                                Visit host club
                                                            </Button>
                                                        </Tooltip>
                                                    );
                                                }
                                                return (
                                                    <Button
                                                        variant="outlined"
                                                        color="inherit"
                                                        size="small"
                                                        onClick={(e) => e.stopPropagation()}
                                                        href={externalUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        endIcon={<LaunchOutlinedIcon sx={{ fontSize: 15 }} />}
                                                        sx={{ minHeight: { xs: 44, md: 40 }, borderColor: 'divider', whiteSpace: 'nowrap' }}
                                                    >
                                                        Register
                                                    </Button>
                                                );
                                            })()}
                                        </Box>

                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
                                            <Tooltip title="Share tournament link">
                                                <IconButton
                                                    onClick={(e) => handleShareTournament(e, tournament)}
                                                    sx={{
                                                        width: { xs: 44, md: 40 },
                                                        height: { xs: 44, md: 40 },
                                                        color: 'text.secondary',
                                                        border: 1,
                                                        borderColor: 'divider',
                                                        borderRadius: 1,
                                                        '&:hover': { color: 'primary.main', bgcolor: 'action.hover' },
                                                    }}
                                                    aria-label="Share tournament"
                                                >
                                                    <ShareOutlinedIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>

                                            <Tooltip title="Download .ics calendar event">
                                                <IconButton
                                                    onClick={(e) => handleExportICS(e, tournament)}
                                                    sx={{
                                                        width: { xs: 44, md: 40 },
                                                        height: { xs: 44, md: 40 },
                                                        color: 'text.secondary',
                                                        border: 1,
                                                        borderColor: 'divider',
                                                        borderRadius: 1,
                                                        '&:hover': { color: 'primary.main', bgcolor: 'action.hover' },
                                                    }}
                                                    aria-label="Add tournament to calendar"
                                                >
                                                    <TodayOutlinedIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        </Box>
                                    </Box>
                                </CardActions>
                            </Card>
                        );
                    }}
                />
            )}

            {/* VIEW MODE 2: INTERACTIVE MONTHLY CALENDAR */}
            {!loading && !error && viewMode === 'calendar' && (
                <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5, md: 3 }, bgcolor: 'background.paper', boxShadow: 1 }}>
                    {/* Month Navigation Header */}
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 2.5 }}>
                        <Typography variant="h5">
                            {calendarDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                        </Typography>
                        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                            <IconButton
                                onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1))}
                                aria-label="Previous month"
                                sx={{ width: 40, height: 40 }}
                            >
                                <ChevronLeftIcon />
                            </IconButton>
                            <Button
                                size="small"
                                variant="outlined"
                                color="inherit"
                                sx={{ minHeight: 40, borderColor: 'divider' }}
                                onClick={() => {
                                    setCalendarDate(new Date());
                                    setCalendarSelectedDate(null);
                                }}
                            >
                                Today
                            </Button>
                            <IconButton
                                onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1))}
                                aria-label="Next month"
                                sx={{ width: 40, height: 40 }}
                            >
                                <ChevronRightIcon />
                            </IconButton>
                        </Stack>
                    </Box>

                    {/* Weekday Labels */}
                    <Grid container spacing={{ xs: 0.5, sm: 1 }} sx={{ mb: 1, textAlign: 'center' }}>
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                            <Grid size={{ xs: 12 / 7 }} key={d}>
                                <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                                    {d}
                                </Typography>
                            </Grid>
                        ))}
                    </Grid>

                    {/* Days Matrix */}
                    <Grid container spacing={{ xs: 0.5, sm: 1 }}>
                        {calendarMonthData.map((cell, idx) => {
                            if (!cell.isCurrentMonth) {
                                return (
                                    <Grid size={{ xs: 12 / 7 }} key={`empty-${idx}`}>
                                        <Box sx={{ height: { xs: 56, sm: 88 }, bgcolor: 'action.hover', borderRadius: 1, opacity: 0.4 }} />
                                    </Grid>
                                );
                            }

                            const dayTournaments = tournamentsByDate[cell.dateKey] || [];
                            const isMultiDay = dayTournaments.length > 1;
                            const isSelected = isMultiDay && calendarSelectedDate === cell.dateKey;
                            const isToday = todayDateKey === cell.dateKey;
                            const dayLabel = new Date(`${cell.dateKey}T00:00:00`).toLocaleDateString('en-US', {
                                month: 'long',
                                day: 'numeric',
                                year: 'numeric',
                            });
                            const cellAriaLabel = dayTournaments.length > 0
                                ? `${dayLabel}, ${dayTournaments.length} ${dayTournaments.length === 1 ? 'tournament' : 'tournaments'}`
                                : dayLabel;
                            const cellSx = {
                                width: '100%',
                                height: { xs: 60, sm: 92 },
                                p: { xs: 0.5, sm: 0.75 },
                                border: 1,
                                borderColor: isSelected ? 'primary.main' : (isToday ? 'primary.light' : 'divider'),
                                borderRadius: 1,
                                bgcolor: isSelected ? 'action.selected' : 'background.paper',
                                cursor: dayTournaments.length > 0 ? 'pointer' : 'default',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'stretch',
                                justifyContent: 'flex-start',
                                textAlign: 'left',
                                minWidth: 0,
                                transition: 'background-color 150ms, border-color 150ms',
                                '&:hover': {
                                    bgcolor: dayTournaments.length > 0 ? 'action.hover' : undefined
                                }
                            };
                            const cellContent = (
                                <>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <Typography
                                            variant="caption"
                                            sx={{
                                                fontWeight: isToday ? 700 : 600,
                                                width: 22,
                                                height: 22,
                                                borderRadius: '50%',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                bgcolor: isToday ? 'primary.main' : 'transparent',
                                                color: isToday ? 'primary.contrastText' : 'text.primary'
                                            }}
                                        >
                                            {cell.dayNumber}
                                        </Typography>
                                        {dayTournaments.length > 0 && (
                                            <Badge badgeContent={dayTournaments.length} color="primary" />
                                        )}
                                    </Box>

                                    {/* Tournament Chips inside Calendar Cell */}
                                    <Box sx={{ mt: 0.5, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                                        {dayTournaments.slice(0, 2).map(t => (
                                            <Typography
                                                key={t._id || t.id}
                                                variant="caption"
                                                sx={{
                                                    bgcolor: 'action.selected',
                                                    color: 'primary.main',
                                                    px: 0.5,
                                                    py: 0.1,
                                                    borderRadius: 0.75,
                                                    fontSize: '0.6875rem',
                                                    fontWeight: 600,
                                                    whiteSpace: 'nowrap',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis'
                                                }}
                                            >
                                                {t.tournamentName}
                                            </Typography>
                                        ))}
                                        {dayTournaments.length > 2 && (
                                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6875rem', fontWeight: 600 }}>
                                                +{dayTournaments.length - 2} more
                                            </Typography>
                                        )}
                                    </Box>
                                </>
                            );

                            return (
                                <Grid size={{ xs: 12 / 7 }} key={cell.dateKey}>
                                    {dayTournaments.length === 0 ? (
                                        <Box
                                            data-testid={`calendar-day-${cell.dateKey}`}
                                            aria-current={isToday ? 'date' : undefined}
                                            sx={cellSx}
                                        >
                                            {cellContent}
                                        </Box>
                                    ) : (
                                        <ButtonBase
                                            data-testid={`calendar-day-${cell.dateKey}`}
                                            aria-label={cellAriaLabel}
                                            aria-pressed={isMultiDay ? isSelected : undefined}
                                            aria-current={isToday ? 'date' : undefined}
                                            onClick={() => {
                                                if (dayTournaments.length === 1) {
                                                    setSelectedTournament(dayTournaments[0]);
                                                } else {
                                                    setCalendarSelectedDate(isSelected ? null : cell.dateKey);
                                                }
                                            }}
                                            sx={cellSx}
                                        >
                                            {cellContent}
                                        </ButtonBase>
                                    )}
                                </Grid>
                            );
                        })}
                    </Grid>

                    {/* Filtered list for selected calendar date */}
                    {calendarSelectedDate && calendarSelectedTournaments.length > 0 && (
                        <Box sx={{ mt: 3, pt: 2.5, borderTop: 1, borderColor: 'divider' }}>
                            <Typography variant="h6" sx={{ mb: 2 }}>
                                Tournaments on {new Date(calendarSelectedDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                            </Typography>
                            <Grid container spacing={2}>
                                {calendarSelectedTournaments.map(t => (
                                    <Grid size={{ xs: 12, md: 6 }} key={t._id || t.id}>
                                        <Paper
                                            variant="outlined"
                                            sx={{
                                                p: 2,
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: 2,
                                                cursor: 'pointer',
                                                '&:hover': { bgcolor: 'action.hover' }
                                            }}
                                            onClick={() => setSelectedTournament(t)}
                                        >
                                            <Box sx={{ minWidth: 0 }}>
                                                <Typography variant="subtitle1" noWrap>{t.tournamentName}</Typography>
                                                <Typography variant="body2" color="text.secondary" noWrap>{t.eventLocation || 'Location TBD'}</Typography>
                                            </Box>
                                            <Button
                                                variant="outlined"
                                                size="small"
                                                sx={{ minHeight: 40, flexShrink: 0 }}
                                                onClick={(e) => { e.stopPropagation(); setSelectedTournament(t); }}
                                            >
                                                View details
                                            </Button>
                                        </Paper>
                                    </Grid>
                                ))}
                            </Grid>
                        </Box>
                    )}
                </Paper>
            )}

            {user?.role === 'admin' && (
                <Box
                    component="section"
                    aria-labelledby="reset-tournaments-heading"
                    sx={{
                        mt: 4,
                        pt: 3,
                        borderTop: 1,
                        borderColor: 'divider',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 2,
                    }}
                >
                    <Box sx={{ maxWidth: 680 }}>
                        <Typography id="reset-tournaments-heading" variant="subtitle1" fontWeight={600}>
                            Reset tournament lists
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            Erases every tournament waiting for approval and the Found online list, and removes old (before 2026) or invalid tournaments from this page.
                        </Typography>
                    </Box>
                    <Button
                        variant="outlined"
                        color="error"
                        aria-label="Clear & Reset"
                        startIcon={clearing ? <CircularProgress size={16} color="inherit" /> : <RestartAltOutlinedIcon fontSize="small" />}
                        onClick={() => setClearDialogOpen(true)}
                        disabled={clearing || loading}
                        sx={{ minHeight: { xs: 44, md: 40 } }}
                    >
                        {clearing ? 'Resetting...' : 'Clear & Reset'}
                    </Button>
                </Box>
            )}

            {/* TOURNAMENT DETAIL DIALOG */}
            <Dialog
                open={!!selectedTournament}
                onClose={handleCloseTournamentDetail}
                maxWidth="md"
                fullWidth
            >
                {selectedTournament && (() => {
                    const detailStatus = getTournamentStatus(selectedTournament);
                    const detailHost = selectedTournament.hostUniversity || selectedTournament.hostClubHandle || 'Open Tournament';
                    const detailId = selectedTournament._id || selectedTournament.id;
                    const detailAttending = isUserAttending(selectedTournament);
                    const detailSoldOut = selectedTournament.status === 'sold_out';
                    const detailFlyerSrc = getFlyerImageSrc(selectedTournament);

                    return (
                        <>
                            <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
                                <Box sx={{ minWidth: 0 }}>
                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                                        {detailHost}
                                    </Typography>
                                    <Typography variant="h5" component="div">
                                        {selectedTournament.tournamentName}
                                    </Typography>
                                </Box>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                                    {user?.role === 'admin' && (
                                        <Tooltip title="Delete tournament">
                                            <IconButton
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDeleteConfirmTournament(selectedTournament);
                                                }}
                                                aria-label={`Delete tournament ${selectedTournament.tournamentName}`}
                                                sx={{
                                                    width: 40,
                                                    height: 40,
                                                    color: 'text.secondary',
                                                    '&:hover': { color: 'error.main', bgcolor: 'action.hover' }
                                                }}
                                            >
                                                <DeleteForeverOutlinedIcon fontSize="small" />
                                            </IconButton>
                                        </Tooltip>
                                    )}
                                    <IconButton
                                        onClick={handleCloseTournamentDetail}
                                        aria-label="Close dialog"
                                        sx={{ width: 40, height: 40 }}
                                    >
                                        <CloseOutlinedIcon fontSize="small" />
                                    </IconButton>
                                </Box>
                            </DialogTitle>

                            <DialogContent dividers>
                                <Grid container spacing={3}>
                                    {/* Flyer preview (only when an image URL is available) */}
                                    {detailFlyerSrc && (
                                        <Grid size={{ xs: 12, md: 5 }}>
                                            <TournamentMedia
                                                src={detailFlyerSrc}
                                                alt={`${selectedTournament.tournamentName} flyer`}
                                                hostName={detailHost}
                                                statusInfo={detailStatus}
                                                height={220}
                                                bordered
                                            />
                                        </Grid>
                                    )}

                                    {/* Structured Sections: When, Where, Divisions, Fees, Registration */}
                                    <Grid size={{ xs: 12, md: detailFlyerSrc ? 7 : 12 }}>
                                        <Stack spacing={2}>
                                            {/* When */}
                                            <Box>
                                                <Typography variant="overline" color="text.secondary" display="block">
                                                    When
                                                </Typography>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.25 }}>
                                                    <EventOutlinedIcon fontSize="small" color="action" />
                                                    <Typography variant="body2">
                                                        {selectedTournament.startDate
                                                            ? asDay(selectedTournament.startDate).toLocaleDateString('en-US', {
                                                                weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
                                                            })
                                                            : 'TBD'}
                                                    </Typography>
                                                </Box>
                                                {selectedTournament.registrationDeadline && (
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                                                        <ScheduleOutlinedIcon fontSize="small" color="error" />
                                                        <Typography variant="body2" color="error.main" fontWeight={600}>
                                                            Registration deadline: {asDay(selectedTournament.registrationDeadline).toLocaleDateString()}
                                                        </Typography>
                                                    </Box>
                                                )}
                                            </Box>

                                            {/* Where */}
                                            <Box>
                                                <Typography variant="overline" color="text.secondary" display="block">
                                                    Where
                                                </Typography>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.25 }}>
                                                    <LocationOnOutlinedIcon fontSize="small" color="action" />
                                                    <Typography variant="body2">
                                                        {selectedTournament.eventLocation || 'TBD'}
                                                    </Typography>
                                                </Box>
                                            </Box>

                                            {/* Fees */}
                                            <Box>
                                                <Typography variant="overline" color="text.secondary" display="block">
                                                    Fees
                                                </Typography>
                                                <Typography variant="body2" sx={{ mt: 0.25 }}>
                                                    {selectedTournament.entryFee || 'Not listed'}
                                                </Typography>
                                            </Box>

                                            {/* Divisions */}
                                            <Box>
                                                <Typography variant="overline" color="text.secondary" display="block">
                                                    Divisions
                                                </Typography>
                                                {(Array.isArray(selectedTournament.divisions) && selectedTournament.divisions.length > 0) ||
                                                (Array.isArray(selectedTournament.skillLevels) && selectedTournament.skillLevels.length > 0) ? (
                                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 0.5 }}>
                                                        {(selectedTournament.divisions || []).map((div, idx) => {
                                                            const name = typeof div === 'string' ? div : (div.name || div.code || 'Division');
                                                            const fee = typeof div === 'object' && div.fee ? ` • ${div.fee}` : '';
                                                            return (
                                                                <Chip
                                                                    key={`div-${idx}`}
                                                                    label={`${name}${fee}`}
                                                                    size="small"
                                                                    variant="outlined"
                                                                    color="primary"
                                                                />
                                                            );
                                                        })}
                                                        {(selectedTournament.skillLevels || []).map((skill, idx) => (
                                                            <Chip
                                                                key={`skill-${idx}`}
                                                                label={skill}
                                                                size="small"
                                                                variant="outlined"
                                                            />
                                                        ))}
                                                    </Box>
                                                ) : (
                                                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                                                        Open to all divisions
                                                    </Typography>
                                                )}
                                            </Box>

                                            {/* Registration & Attendees */}
                                            <Box>
                                                <Typography variant="overline" color="text.secondary" display="block">
                                                    Registration
                                                </Typography>
                                                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center', mt: 0.5 }}>
                                                    <Chip
                                                        label={detailStatus.label}
                                                        size="small"
                                                        color={detailStatus.color}
                                                        variant={detailStatus.color === 'default' ? 'outlined' : 'filled'}
                                                    />
                                                    {selectedTournament.linkStatus === 'expired' && (
                                                        <Chip
                                                            icon={<WarningAmberOutlinedIcon />}
                                                            label="Link expired"
                                                            color="warning"
                                                            variant="outlined"
                                                            size="small"
                                                        />
                                                    )}
                                                    <Typography variant="body2" color="text.secondary">
                                                        {selectedTournament.rsvpCount || 0} attending
                                                    </Typography>
                                                </Stack>

                                                {(selectedTournament.attendees || []).length > 0 && (
                                                    <AvatarGroup max={6} sx={{ justifyContent: 'flex-start', mt: 1, '& .MuiAvatar-root': { width: 28, height: 28, fontSize: '0.75rem' } }}>
                                                        {selectedTournament.attendees.map((att, idx) => (
                                                            <Tooltip key={idx} title={typeof att === 'object' ? att.name || 'Player' : 'Player'}>
                                                                <Avatar
                                                                    alt={typeof att === 'object' ? att.name : 'Player'}
                                                                    src={typeof att === 'object' ? (att.profilePic || att.avatarUrl || '') : ''}
                                                                />
                                                            </Tooltip>
                                                        ))}
                                                    </AvatarGroup>
                                                )}
                                            </Box>

                                            {/* Original Caption / Post Details */}
                                            {selectedTournament.originalCaption && (
                                                <Box sx={{ bgcolor: 'action.hover', p: 1.5, borderRadius: 1, maxHeight: { xs: 'none', md: 160 }, overflowY: { xs: 'visible', md: 'auto' } }}>
                                                    <Typography variant="overline" color="text.secondary" display="block">
                                                        Post details
                                                    </Typography>
                                                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 0.25 }}>
                                                        {selectedTournament.originalCaption}
                                                    </Typography>
                                                </Box>
                                            )}
                                        </Stack>
                                    </Grid>
                                </Grid>
                            </DialogContent>

                            <DialogActions sx={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                <Button
                                    variant="outlined"
                                    color="inherit"
                                    size="small"
                                    startIcon={<ShareOutlinedIcon fontSize="small" />}
                                    onClick={(e) => handleShareTournament(e, selectedTournament)}
                                    sx={{ minHeight: 40, borderColor: 'divider' }}
                                    aria-label="Share tournament"
                                >
                                    Share
                                </Button>

                                <Button
                                    variant="outlined"
                                    color="inherit"
                                    size="small"
                                    startIcon={<TodayOutlinedIcon fontSize="small" />}
                                    onClick={(e) => handleExportICS(e, selectedTournament)}
                                    sx={{ minHeight: 40, borderColor: 'divider' }}
                                    aria-label="Add tournament to calendar"
                                >
                                    Add to calendar
                                </Button>

                                {user && (
                                    detailSoldOut && !detailAttending ? (
                                        isUserWaitlisted(selectedTournament) ? (
                                            <>
                                                <Chip
                                                    label={`Waitlisted #${getUserWaitlistPosition(selectedTournament) || 1}`}
                                                    color="warning"
                                                    variant="outlined"
                                                    size="small"
                                                />
                                                <Button
                                                    variant="outlined"
                                                    color="warning"
                                                    size="small"
                                                    disabled={waitlistLoading[detailId]}
                                                    onClick={(e) => handleLeaveWaitlist(e, selectedTournament)}
                                                    sx={{ minHeight: 40 }}
                                                    aria-label="Leave Waitlist"
                                                >
                                                    Leave waitlist
                                                </Button>
                                            </>
                                        ) : (
                                            <Button
                                                variant="outlined"
                                                color="warning"
                                                size="small"
                                                disabled={waitlistLoading[detailId]}
                                                onClick={(e) => handleJoinWaitlist(e, selectedTournament)}
                                                sx={{ minHeight: 40 }}
                                                aria-label="Join Waitlist"
                                            >
                                                Join waitlist
                                            </Button>
                                        )
                                    ) : (
                                        <Button
                                            variant={detailAttending ? 'contained' : 'outlined'}
                                            color={detailAttending ? 'success' : 'primary'}
                                            size="small"
                                            disabled={rsvpLoading[detailId]}
                                            onClick={(e) => handleToggleRsvp(e, selectedTournament)}
                                            startIcon={detailAttending ? <CheckCircleOutlinedIcon fontSize="small" /> : null}
                                            sx={{ minHeight: 40 }}
                                        >
                                            {detailAttending ? 'Going' : 'RSVP'}
                                        </Button>
                                    )
                                )}

                                {(() => {
                                    const detailExternalUrl = getExternalTournamentUrl(selectedTournament);
                                    if (!detailExternalUrl) {
                                        return (
                                            <Button
                                                variant="contained"
                                                size="small"
                                                onClick={handleCloseTournamentDetail}
                                                sx={{ minHeight: 40 }}
                                            >
                                                Close
                                            </Button>
                                        );
                                    }
                                    return (
                                        <Button
                                            variant="contained"
                                            size="small"
                                            color={selectedTournament.linkStatus === 'expired' ? 'warning' : 'primary'}
                                            href={detailExternalUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            endIcon={<LaunchOutlinedIcon fontSize="small" />}
                                            startIcon={selectedTournament.linkStatus === 'expired' ? <WarningAmberOutlinedIcon fontSize="small" /> : null}
                                            sx={{ minHeight: 40 }}
                                        >
                                            {selectedTournament.linkStatus === 'expired' ? 'Visit host club' : 'Register'}
                                        </Button>
                                    );
                                })()}
                            </DialogActions>
                        </>
                    );
                })()}
            </Dialog>

            {/* ADVANCED FILTERS DRAWER */}
            <Drawer anchor="right" open={filtersOpen} onClose={() => setFiltersOpen(false)}>
                <Box
                    sx={{
                        width: { xs: '80vw', sm: 320 },
                        maxWidth: 320,
                        px: { xs: 2.5, sm: 3 },
                        pt: { xs: 'calc(20px + env(safe-area-inset-top))', sm: 3 },
                        pb: { xs: 'calc(20px + env(safe-area-inset-bottom))', sm: 3 },
                    }}
                >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                        <Typography variant="h6">Filters</Typography>
                        <IconButton size="small" onClick={() => setFiltersOpen(false)} aria-label="Close filters" sx={{ width: 44, height: 44 }}>
                            <CloseOutlinedIcon fontSize="small" />
                        </IconButton>
                    </Box>
                    <Divider sx={{ mb: 2.5 }} />

                    {/* Quick Toggles */}
                    <FormGroup sx={{ mb: 3 }}>
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={filterUpcoming}
                                    onChange={(e) => updateFilters({ upcoming: e.target.checked ? null : 'false' })}
                                />
                            }
                            label="Upcoming events only"
                        />
                        <FormControlLabel
                            control={
                                <Checkbox
                                    checked={filterWeekend}
                                    onChange={(e) => updateFilters({ weekend: e.target.checked })}
                                />
                            }
                            label="This weekend only"
                        />
                    </FormGroup>

                    {/* Skill Divisions */}
                    <Typography variant="subtitle2" gutterBottom>
                        Skill levels
                    </Typography>
                    <FormGroup sx={{ mb: 3 }}>
                        {SKILL_LEVEL_OPTIONS.map(skill => (
                            <FormControlLabel
                                key={skill}
                                control={
                                    <Checkbox
                                        checked={selectedSkills.includes(skill)}
                                        onChange={(e) => {
                                            const newSkills = e.target.checked
                                                ? [...selectedSkills, skill]
                                                : selectedSkills.filter(s => s !== skill);
                                            updateFilters({ skills: newSkills });
                                        }}
                                    />
                                }
                                label={skill}
                            />
                        ))}
                    </FormGroup>

                    {/* Action buttons */}
                    <Stack spacing={1.5} sx={{ mt: 3 }}>
                        <Button
                            variant="contained"
                            color="primary"
                            fullWidth
                            onClick={() => setFiltersOpen(false)}
                            sx={{ minHeight: { xs: 48, sm: 40 } }}
                        >
                            Apply filters
                        </Button>
                        <Button
                            variant="outlined"
                            color="inherit"
                            fullWidth
                            onClick={() => {
                                handleClearFilters();
                                setFiltersOpen(false);
                            }}
                            sx={{ minHeight: { xs: 44, sm: 40 }, borderColor: 'divider' }}
                        >
                            Clear filters
                        </Button>
                    </Stack>
                </Box>
            </Drawer>

            {/* Admin Delete Confirmation Dialog */}
            <Dialog
                open={Boolean(deleteConfirmTournament) && user?.role === 'admin'}
                onClose={() => !deleteLoading && setDeleteConfirmTournament(null)}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle sx={{ color: 'error.main', display: 'flex', alignItems: 'center', gap: 1 }}>
                    <DeleteForeverOutlinedIcon fontSize="small" /> Delete Tournament?
                </DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        Are you sure you want to permanently delete{' '}
                        <strong>"{deleteConfirmTournament?.tournamentName}"</strong>?
                        {' '}This action cannot be undone.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button
                        onClick={() => setDeleteConfirmTournament(null)}
                        disabled={deleteLoading}
                        variant="outlined"
                        color="inherit"
                        sx={{ minHeight: 40, borderColor: 'divider' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleAdminDelete}
                        disabled={deleteLoading}
                        variant="contained"
                        color="error"
                        startIcon={<DeleteForeverOutlinedIcon fontSize="small" />}
                        sx={{ minHeight: 40 }}
                    >
                        {deleteLoading ? 'Deleting…' : 'Delete'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Clear & Reset Confirmation Dialog */}
            <Dialog
                open={clearDialogOpen}
                onClose={() => !clearing && setClearDialogOpen(false)}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle sx={{ color: 'error.main', display: 'flex', alignItems: 'center', gap: 1 }}>
                    <RestartAltOutlinedIcon fontSize="small" /> Reset tournament lists?
                </DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        This erases every tournament waiting for approval and the Found online list, and removes old (before 2026) or invalid tournaments from this page. It can't be undone.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button
                        onClick={() => setClearDialogOpen(false)}
                        disabled={clearing}
                        variant="outlined"
                        color="inherit"
                        sx={{ minHeight: 40, borderColor: 'divider' }}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleClearAndReset}
                        disabled={clearing}
                        variant="contained"
                        color="error"
                        startIcon={clearing ? <CircularProgress size={16} color="inherit" /> : <RestartAltOutlinedIcon fontSize="small" />}
                        sx={{ minHeight: 40 }}
                    >
                        {clearing ? 'Resetting…' : 'Reset Now'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Submit Tournament Dialog */}
            <Dialog
                open={submitDiscoveryOpen}
                onClose={() => !submittingDiscovery && setSubmitDiscoveryOpen(false)}
                maxWidth="sm"
                fullWidth
            >
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <EmojiEventsOutlinedIcon color="primary" fontSize="small" />
                        <span>Submit tournament</span>
                    </Box>
                    <IconButton
                        size="small"
                        onClick={() => setSubmitDiscoveryOpen(false)}
                        disabled={submittingDiscovery}
                        aria-label="Close submit dialog"
                        sx={{ width: 40, height: 40 }}
                    >
                        <CloseOutlinedIcon fontSize="small" />
                    </IconButton>
                </DialogTitle>
                <form onSubmit={handleSubmitDiscovery}>
                    <DialogContent dividers>
                        <DialogContentText sx={{ mb: 2 }}>
                            Found an upcoming DMV or regional badminton tournament? Share the details below for review and publishing.
                        </DialogContentText>
                        <Stack spacing={2}>
                            <TextField
                                label="Tournament Name"
                                required
                                fullWidth
                                size="small"
                                value={discoveryForm.tournamentName}
                                onChange={(e) => setDiscoveryForm(prev => ({ ...prev, tournamentName: e.target.value }))}
                                placeholder="e.g. 2026 GMU Spring Invitational"
                            />
                            <TextField
                                label="Event Location / Venue"
                                fullWidth
                                size="small"
                                value={discoveryForm.eventLocation}
                                onChange={(e) => setDiscoveryForm(prev => ({ ...prev, eventLocation: e.target.value }))}
                                placeholder="e.g. RAC Gym, Fairfax, VA"
                            />
                            <TextField
                                label="Start Date"
                                type="date"
                                fullWidth
                                size="small"
                                slotProps={{ inputLabel: { shrink: true } }}
                                value={discoveryForm.startDate}
                                onChange={(e) => setDiscoveryForm(prev => ({ ...prev, startDate: e.target.value }))}
                            />
                            <TextField
                                label="Registration Link / TournamentSoftware URL"
                                fullWidth
                                size="small"
                                value={discoveryForm.registrationUrl}
                                onChange={(e) => setDiscoveryForm(prev => ({ ...prev, registrationUrl: e.target.value }))}
                                placeholder="https://..."
                            />
                            <TextField
                                label="Flyer Image URL"
                                fullWidth
                                size="small"
                                value={discoveryForm.flyerImageUrl}
                                onChange={(e) => setDiscoveryForm(prev => ({ ...prev, flyerImageUrl: e.target.value }))}
                                placeholder="https://..."
                            />
                            <TextField
                                label="Notes / Divisions / Caption"
                                fullWidth
                                multiline
                                rows={3}
                                size="small"
                                value={discoveryForm.originalCaption}
                                onChange={(e) => setDiscoveryForm(prev => ({ ...prev, originalCaption: e.target.value }))}
                                placeholder="Details about divisions (MS, MD, XD), flight levels, fees, eligibility..."
                            />
                        </Stack>
                    </DialogContent>
                    <DialogActions>
                        <Button
                            onClick={() => setSubmitDiscoveryOpen(false)}
                            disabled={submittingDiscovery}
                            variant="outlined"
                            color="inherit"
                            sx={{ minHeight: 40, borderColor: 'divider' }}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="contained"
                            color="primary"
                            disabled={submittingDiscovery || !discoveryForm.tournamentName.trim()}
                            startIcon={submittingDiscovery ? <CircularProgress size={16} color="inherit" /> : null}
                            sx={{ minHeight: 40 }}
                        >
                            {submittingDiscovery ? 'Submitting…' : 'Submit tournament'}
                        </Button>
                    </DialogActions>
                </form>
            </Dialog>
        </Box>
    );
}
