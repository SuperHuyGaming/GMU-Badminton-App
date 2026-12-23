import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate, Link as RouterLink } from 'react-router-dom';
import {
    Alert,
    Box,
    Typography,
    Card,
    CircularProgress,
    FormControl,
    FormLabel,
    FormGroup,
    FormControlLabel,
    Checkbox,
    Radio,
    RadioGroup,
    Divider,
    Avatar,
    Button,
    IconButton,
    TextField,
    InputAdornment,
    Drawer,
    Stack,
    useTheme,
    useMediaQuery,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import FilterListOutlinedIcon from '@mui/icons-material/FilterListOutlined';
import CloseIcon from '@mui/icons-material/Close';
import analytics from '../utils/analytics';
import apiFetch from '../utils/api';
import { getOptimizedAvatar } from '../utils/image';
import { useAuth } from '../context/AuthContext';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/layout/PageHeader';

const DEFAULT_BIOS = new Set(["i'm ready to play!", 'ready to play!']);
const MAX_FILTER_PAGES = 50;

const SKILL_LEVEL_MAP = {
    Beginner: ['D Level', 'E Level', 'Beginner'],
    Intermediate: ['C Level', 'Intermediate'],
    Advanced: ['A Level', 'B Level', 'Advanced'],
};

const UNIVERSITY_CODES = {
    'george mason university': 'GMU',
    gmu: 'GMU',
    'virginia tech': 'VT',
    vt: 'VT',
    'virginia commonwealth university': 'VCU',
    vcu: 'VCU',
    'university of virginia': 'UVA',
    uva: 'UVA',
};

const getPlayerUniversity = (player) => (player.homeUniversity || player.university || '').trim();

const getUniversityCode = (value) => {
    if (!value) return '';
    return UNIVERSITY_CODES[value.trim().toLowerCase()] || value.trim();
};

const filterPlayerResults = (rawResults, skillLevel, homeUniversity) => {
    let filtered = rawResults;
    const selectedSkills = Object.keys(skillLevel).filter((k) => skillLevel[k]);
    if (selectedSkills.length > 0) {
        const allowedSkillLevels = selectedSkills.flatMap((v) => SKILL_LEVEL_MAP[v] || []);
        filtered = filtered.filter((r) => allowedSkillLevels.includes(r.skillLevel));
    }
    const selectedUnis = Object.keys(homeUniversity).filter((k) => homeUniversity[k]);
    if (selectedUnis.length > 0) {
        filtered = filtered.filter((r) =>
            selectedUnis.includes(getUniversityCode(getPlayerUniversity(r)))
        );
    }
    return filtered;
};

const getDisplayBio = (bio) => {
    const trimmed = typeof bio === 'string' ? bio.trim() : '';
    if (!trimmed || DEFAULT_BIOS.has(trimmed.toLowerCase())) return '';
    return trimmed;
};

const useQuery = () => {
    return new URLSearchParams(useLocation().search);
};

export default function SearchResults() {
    const queryParams = useQuery();
    const navigate = useNavigate();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('md'));
    const { user } = useAuth();
    const searchQuery = queryParams.get('q') || '';

    const [localSearchInput, setLocalSearchInput] = useState(searchQuery);
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [retryCount, setRetryCount] = useState(0);
    const [page, setPage] = useState(1);
    const [nextPage, setNextPage] = useState(2);
    const [hasMore, setHasMore] = useState(true);
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const failedPageRef = useRef(1);

    // Filters
    const [searchType, setSearchType] = useState('players');
    const [skillLevel, setSkillLevel] = useState({
        Beginner: false,
        Intermediate: false,
        Advanced: false,
    });
    const [homeUniversity, setHomeUniversity] = useState({
        GMU: false,
        VT: false,
        VCU: false,
        UVA: false,
    });

    const [prevQuery, setPrevQuery] = useState(searchQuery);
    if (searchQuery !== prevQuery) {
        setPrevQuery(searchQuery);
        setLocalSearchInput(searchQuery);
        setResults([]);
        setError(null);
        setPage(1);
        setNextPage(2);
        setHasMore(true);
    }

    const observer = useRef();
    const lastResultElementRef = useCallback(
        (node) => {
            if (loading) return;
            if (observer.current) observer.current.disconnect();
            observer.current = new IntersectionObserver((entries) => {
                if (entries[0].isIntersecting && hasMore) {
                    observer.current?.disconnect();
                    setPage(nextPage);
                }
            });
            if (node) observer.current.observe(node);
        },
        [loading, hasMore, nextPage]
    );

    // Track search execution when query or type changes
    useEffect(() => {
        if (searchQuery) {
            analytics.capture('search_executed', { query: searchQuery, type: searchType });
        }
    }, [searchQuery, searchType]);

    useEffect(() => {
        if (!searchQuery) return;

        let active = true;
        const hasPlayerFilter =
            searchType === 'players' &&
            (Object.values(skillLevel).some(Boolean) || Object.values(homeUniversity).some(Boolean));

        const fetchResults = async () => {
            setLoading(true);
            setError(null);
            let currentPage = page;
            let batchMatches = 0;
            let pagesFetched = 0;

            try {
                while (active) {
                    const typeParam = searchType === 'players' ? 'user' : 'post';
                    let url = `/api/search?q=${encodeURIComponent(searchQuery)}&type=${typeParam}`;
                    if (currentPage > 1) {
                        url += `&page=${currentPage}`;
                    }
                    if (user?.university || user?.homeUniversity) {
                        url += `&searcherHomeUniversity=${encodeURIComponent(user.homeUniversity || user.university)}`;
                    }
                    const res = await apiFetch(url);

                    if (!res || !res.ok) {
                        const errData = res && typeof res.json === 'function' ? await res.json().catch(() => ({})) : {};
                        throw new Error(errData.message || errData.error || 'Could not load search results.');
                    }

                    const data = await res.json();
                    if (!active) return;

                    const rawResults = data.results || [];
                    const pageMatches =
                        searchType === 'players'
                            ? filterPlayerResults(rawResults, skillLevel, homeUniversity)
                            : rawResults;

                    batchMatches += pageMatches.length;
                    pagesFetched += 1;

                    const pageForUpdate = currentPage;
                    setResults((prev) => {
                        if (pageForUpdate === 1) {
                            return pageMatches;
                        }
                        if (pageMatches.length === 0) {
                            return prev;
                        }
                        const uniqueResults = [...prev, ...pageMatches].reduce((acc, curr) => {
                            if (!acc.find((item) => item._id === curr._id)) {
                                acc.push(curr);
                            }
                            return acc;
                        }, []);
                        return uniqueResults;
                    });

                    const limit = data.limit || rawResults.length || 20;
                    const moreAvailable =
                        rawResults.length > 0 &&
                        typeof data.total === 'number' &&
                        currentPage * limit < data.total;
                    setHasMore(moreAvailable);
                    setNextPage(currentPage + 1);

                    if (hasPlayerFilter && moreAvailable && batchMatches < limit && pagesFetched < MAX_FILTER_PAGES) {
                        currentPage += 1;
                    } else {
                        break;
                    }
                }
            } catch (err) {
                console.error('Failed to fetch search results', err);
                if (active) {
                    failedPageRef.current = currentPage;
                    setError(err.message || 'Could not load search results.');
                    setHasMore(false);
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        fetchResults();

        return () => {
            active = false;
        };
    }, [searchQuery, searchType, skillLevel, homeUniversity, page, user, retryCount]);

    const handleTypeChange = (newType) => {
        setSearchType(newType);
        setResults([]);
        setError(null);
        setPage(1);
        setNextPage(2);
        setHasMore(true);
    };

    const handleSkillChange = (event) => {
        setSkillLevel((prev) => ({
            ...prev,
            [event.target.name]: event.target.checked,
        }));
        setResults([]);
        setError(null);
        setPage(1);
        setNextPage(2);
        setHasMore(true);
    };

    const handleUniChange = (event) => {
        setHomeUniversity((prev) => ({
            ...prev,
            [event.target.name]: event.target.checked,
        }));
        setResults([]);
        setError(null);
        setPage(1);
        setNextPage(2);
        setHasMore(true);
    };

    const searchInputRef = useRef(null);
    const [isSearchFocused, setIsSearchFocused] = useState(false);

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

    const activeSkillCount = Object.values(skillLevel).filter(Boolean).length;
    const activeUniCount = Object.values(homeUniversity).filter(Boolean).length;
    const hasPlayerFilter = searchType === 'players' && (activeSkillCount > 0 || activeUniCount > 0);
    const hasActiveType = searchType !== 'players';
    const activeFilterCount = activeSkillCount + activeUniCount + (hasActiveType ? 1 : 0);
    const hasActiveFilters = activeFilterCount > 0;

    const handleResetAllFilters = () => {
        setSearchType('players');
        setSkillLevel({
            Beginner: false,
            Intermediate: false,
            Advanced: false,
        });
        setHomeUniversity({
            GMU: false,
            VT: false,
            VCU: false,
            UVA: false,
        });
        setResults([]);
        setError(null);
        setPage(1);
        setNextPage(2);
        setHasMore(true);
    };

    const renderFilterFields = (idPrefix = "filter") => (
        <>
            <FormControl component="fieldset" sx={{ width: '100%' }}>
                <FormLabel
                    id={`${idPrefix}-type-label`}
                    component="legend"
                    sx={{
                        fontWeight: 600,
                        fontSize: '0.875rem',
                        color: 'text.primary',
                        '&.Mui-focused': { color: 'primary.main' },
                        mb: 0.5,
                    }}
                >
                    Type
                </FormLabel>
                <RadioGroup
                    aria-labelledby={`${idPrefix}-type-label`}
                    value={searchType}
                    onChange={(e) => handleTypeChange(e.target.value)}
                    row
                    aria-label="Filter by content type"
                >
                    <FormControlLabel
                        value="players"
                        control={<Radio size="small" color="primary" />}
                        label="Players"
                    />
                    <FormControlLabel
                        value="posts"
                        control={<Radio size="small" color="primary" />}
                        label="Posts"
                    />
                </RadioGroup>
            </FormControl>

            <Divider sx={{ my: 2 }} />

            <FormControl component="fieldset" sx={{ width: '100%' }}>
                <FormLabel
                    id={`${idPrefix}-skill-label`}
                    component="legend"
                    sx={{
                        fontWeight: 600,
                        fontSize: '0.875rem',
                        color: 'text.primary',
                        '&.Mui-focused': { color: 'primary.main' },
                        mb: 0.5,
                    }}
                >
                    Skill Level
                </FormLabel>
                <FormGroup aria-labelledby={`${idPrefix}-skill-label`} aria-label="Filter by skill level">
                    {Object.keys(skillLevel).map((level) => (
                        <FormControlLabel
                            key={level}
                            control={
                                <Checkbox
                                    size="small"
                                    color="primary"
                                    checked={skillLevel[level]}
                                    onChange={handleSkillChange}
                                    name={level}
                                />
                            }
                            label={level}
                        />
                    ))}
                </FormGroup>
            </FormControl>

            <Divider sx={{ my: 2 }} />

            <FormControl component="fieldset" sx={{ width: '100%' }}>
                <FormLabel
                    id={`${idPrefix}-uni-label`}
                    component="legend"
                    sx={{
                        fontWeight: 600,
                        fontSize: '0.875rem',
                        color: 'text.primary',
                        '&.Mui-focused': { color: 'primary.main' },
                        mb: 0.5,
                    }}
                >
                    Home University
                </FormLabel>
                <FormGroup aria-labelledby={`${idPrefix}-uni-label`} aria-label="Filter by home university">
                    {Object.keys(homeUniversity).map((uni) => (
                        <FormControlLabel
                            key={uni}
                            control={
                                <Checkbox
                                    size="small"
                                    color="primary"
                                    checked={homeUniversity[uni]}
                                    onChange={handleUniChange}
                                    name={uni}
                                />
                            }
                            label={uni}
                        />
                    ))}
                </FormGroup>
            </FormControl>
        </>
    );

    return (
        <Box>
            <PageHeader
                title="Search results"
                subtitle={searchQuery ? `for "${searchQuery}"` : 'Find players and community posts.'}
            >
                <Box
                    component="form"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (localSearchInput.trim()) {
                            navigate(`/search?q=${encodeURIComponent(localSearchInput.trim())}`);
                        }
                    }}
                    sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, maxWidth: 560, alignItems: 'center' }}
                >
                    <TextField
                        size="small"
                        placeholder="Search players, posts, or keywords..."
                        value={localSearchInput}
                        onChange={(e) => setLocalSearchInput(e.target.value)}
                        inputRef={searchInputRef}
                        onFocus={() => setIsSearchFocused(true)}
                        onBlur={() => setIsSearchFocused(false)}
                        sx={{ flex: '1 1 220px', '& .MuiOutlinedInput-root': { minHeight: { xs: 44, sm: undefined } } }}
                        slotProps={{
                            htmlInput: {
                                'data-page-search': 'true',
                            },
                            input: {
                                inputProps: {
                                    'data-page-search': 'true',
                                },
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <SearchIcon fontSize="small" color="action" />
                                    </InputAdornment>
                                ),
                                endAdornment: (
                                    <InputAdornment
                                        position="end"
                                        sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}
                                    >
                                        {!isSearchFocused && !localSearchInput && (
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
                                        {localSearchInput && (
                                            <IconButton
                                                size="small"
                                                aria-label="Clear search"
                                                sx={{ minWidth: { xs: 44, sm: undefined }, minHeight: { xs: 44, sm: undefined } }}
                                                onClick={() => {
                                                    setLocalSearchInput('');
                                                    searchInputRef.current?.focus();
                                                }}
                                            >
                                                <ClearIcon fontSize="small" />
                                            </IconButton>
                                        )}
                                    </InputAdornment>
                                ),
                            },
                        }}
                    />
                    <Button
                        variant="contained"
                        color="primary"
                        type="submit"
                        sx={{ flexShrink: 0, minHeight: { xs: 44, sm: 38 } }}
                    >
                        Search
                    </Button>
                </Box>
            </PageHeader>

            <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 3, alignItems: 'flex-start' }}>
                {!isMobile && (
                    <Box
                        component="aside"
                        aria-label="Search filters"
                        sx={{ width: 260, flexShrink: 0, position: 'sticky', top: 72 }}
                    >
                        <Card sx={{ p: 2 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                                <Typography variant="h6" component="h2">
                                    Filters
                                </Typography>
                                {hasActiveFilters && (
                                    <Button
                                        size="small"
                                        variant="text"
                                        color="primary"
                                        onClick={handleResetAllFilters}
                                    >
                                        Reset All Filters
                                    </Button>
                                )}
                            </Box>
                            {renderFilterFields()}
                        </Card>
                    </Box>
                )}

                <Box
                    component="section"
                    aria-label="Search results list"
                    sx={{ flex: 1, minWidth: 0, width: '100%' }}
                >
                    {(isMobile || hasActiveFilters) && (
                        <Box
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: isMobile ? 'space-between' : 'flex-end',
                                flexWrap: 'wrap',
                                gap: 1,
                                mb: 2,
                            }}
                        >
                            {isMobile && (
                                <Button
                                    variant="outlined"
                                    size="small"
                                    startIcon={<FilterListOutlinedIcon fontSize="small" />}
                                    onClick={() => setMobileFiltersOpen(true)}
                                    sx={{ minHeight: 44 }}
                                >
                                    {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
                                </Button>
                            )}
                            {hasActiveFilters && (
                                <Button
                                    size="small"
                                    variant="text"
                                    color="primary"
                                    onClick={handleResetAllFilters}
                                    sx={{ minHeight: { xs: 44, sm: undefined } }}
                                >
                                    Reset All Filters
                                </Button>
                            )}
                        </Box>
                    )}

                    <Stack spacing={1.5} aria-live="polite" aria-atomic="false">
                        {error && !loading && (
                            <Alert
                                severity="error"
                                action={
                                    <Button
                                        color="inherit"
                                        size="small"
                                        onClick={() => {
                                            setPage(failedPageRef.current);
                                            setRetryCount((c) => c + 1);
                                        }}
                                    >
                                        Retry
                                    </Button>
                                }
                            >
                                {error}
                            </Alert>
                        )}

                        {!error && results.length === 0 && !loading && (
                            hasMore && searchQuery ? (
                                <EmptyState
                                    type="no-results"
                                    title="No matches found yet."
                                    description="More results are available on later pages."
                                    actionLabel="Keep searching"
                                    onAction={() => setPage(nextPage)}
                                />
                            ) : (
                                <EmptyState
                                    type="no-results"
                                    title={
                                        searchQuery
                                            ? `No results found for "${searchQuery}".`
                                            : 'No results'
                                    }
                                    description={
                                        hasPlayerFilter
                                            ? 'No players match those filters. Try clearing a filter.'
                                            : 'Try adjusting your search keywords, checking for typos, or clearing filters.'
                                    }
                                />
                            )
                        )}

                        {results.map((result, index) => {
                            const isLast = results.length === index + 1;

                            if (searchType === 'players') {
                                const displayBio = getDisplayBio(result.bio);
                                const playerUniversity = getPlayerUniversity(result);
                                const metaParts = [result.skillLevel || 'Unrated', playerUniversity].filter(Boolean);
                                return (
                                    <Card
                                        key={result._id}
                                        ref={isLast ? lastResultElementRef : null}
                                        component="article"
                                        aria-label={`Player: ${result.name}, ${metaParts.join(', ')}`}
                                        onClick={() => navigate(`/profile/${result._id}`)}
                                        sx={{
                                            p: 1.5,
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            flexWrap: { xs: 'wrap', sm: 'nowrap' },
                                            gap: 1.5,
                                            cursor: 'pointer',
                                            '&:hover': { bgcolor: 'action.hover' },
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
                                            <Avatar
                                                src={
                                                    result.profilePic
                                                        ? getOptimizedAvatar(result.profilePic, 48)
                                                        : undefined
                                                }
                                                alt={result.name}
                                                sx={{ width: 40, height: 40, flexShrink: 0 }}
                                            >
                                                {!result.profilePic && result.name?.charAt(0)?.toUpperCase()}
                                            </Avatar>
                                            <Box sx={{ minWidth: 0, flex: 1 }}>
                                                <Typography
                                                    variant="subtitle1"
                                                    component={RouterLink}
                                                    to={`/profile/${result._id}`}
                                                    onClick={(e) => e.stopPropagation()}
                                                    sx={{
                                                        color: 'text.primary',
                                                        textDecoration: 'none',
                                                        display: 'inline-block',
                                                        wordBreak: 'break-word',
                                                        '&:hover': {
                                                            textDecoration: 'underline',
                                                            color: 'primary.main',
                                                        },
                                                    }}
                                                >
                                                    {result.name}
                                                </Typography>
                                                <Typography
                                                    variant="caption"
                                                    color="text.secondary"
                                                    sx={{ display: 'block' }}
                                                >
                                                    {metaParts.join(' • ')}
                                                </Typography>
                                                {displayBio && (
                                                    <Typography
                                                        variant="body2"
                                                        color="text.secondary"
                                                        noWrap
                                                        sx={{ mt: 0.25 }}
                                                    >
                                                        {displayBio}
                                                    </Typography>
                                                )}
                                            </Box>
                                        </Box>
                                        <Button
                                            variant="outlined"
                                            size="small"
                                            component={RouterLink}
                                            to={`/profile/${result._id}`}
                                            aria-label={`View profile for ${result.name}`}
                                            onClick={(e) => e.stopPropagation()}
                                            sx={{
                                                whiteSpace: 'nowrap',
                                                flexShrink: 0,
                                                minHeight: { xs: 44, sm: 32 },
                                                width: { xs: '100%', sm: 'auto' },
                                            }}
                                        >
                                            View profile
                                        </Button>
                                    </Card>
                                );
                            }

                            const authorName =
                                result.authorName ||
                                (typeof result.author === 'string' ? result.author : result.author?.name) ||
                                'Anonymous';
                            const formattedDate =
                                result.timestamp || result.createdAt
                                    ? new Date(result.timestamp || result.createdAt).toLocaleDateString()
                                    : '';

                            return (
                                <Card
                                    key={result._id}
                                    ref={isLast ? lastResultElementRef : null}
                                    component="article"
                                    tabIndex={0}
                                    aria-label={`Post: ${result.title} by ${authorName}`}
                                    onClick={() => navigate(`/post/${result._id}`)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            navigate(`/post/${result._id}`);
                                        }
                                    }}
                                    sx={{
                                        p: 2,
                                        cursor: 'pointer',
                                        '&:hover': { bgcolor: 'action.hover' },
                                    }}
                                >
                                    <Typography
                                        variant="subtitle1"
                                        component="h3"
                                        sx={{ color: 'text.primary', wordBreak: 'break-word' }}
                                    >
                                        {result.title}
                                    </Typography>
                                    {result.content && (
                                        <Typography
                                            variant="body2"
                                            color="text.secondary"
                                            sx={{
                                                mt: 0.5,
                                                display: '-webkit-box',
                                                WebkitLineClamp: 2,
                                                WebkitBoxOrient: 'vertical',
                                                overflow: 'hidden',
                                                wordBreak: 'break-word',
                                            }}
                                        >
                                            {result.content}
                                        </Typography>
                                    )}
                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                        sx={{ display: 'block', mt: 1 }}
                                    >
                                        {formattedDate ? `${authorName} · ${formattedDate}` : authorName}
                                    </Typography>
                                </Card>
                            );
                        })}

                        {loading && (
                            <Box
                                sx={{ display: 'flex', justifyContent: 'center', p: 4 }}
                                role="status"
                                aria-live="polite"
                                aria-label="Loading search results"
                            >
                                <CircularProgress color="primary" aria-label="Loading search results" />
                            </Box>
                        )}

                        {!hasMore && results.length > 0 && (
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                textAlign="center"
                                sx={{ py: 2, display: 'block' }}
                            >
                                End of results
                            </Typography>
                        )}
                    </Stack>
                </Box>
            </Box>

            <Drawer
                anchor="bottom"
                open={mobileFiltersOpen}
                onClose={() => setMobileFiltersOpen(false)}
                aria-label="Search filters"
                slotProps={{
                    paper: {
                        sx: {
                            p: 2,
                            pb: 'calc(16px + env(safe-area-inset-bottom))',
                            borderTopLeftRadius: 12,
                            borderTopRightRadius: 12,
                            maxHeight: '85vh',
                        },
                    },
                }}
            >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                    <Typography variant="h6" component="h2">
                        Filters
                    </Typography>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                        {hasActiveFilters && (
                            <Button
                                size="small"
                                variant="text"
                                color="primary"
                                onClick={handleResetAllFilters}
                                sx={{ minHeight: 44 }}
                            >
                                Reset All Filters
                            </Button>
                        )}
                        <IconButton
                            aria-label="Close filters"
                            onClick={() => setMobileFiltersOpen(false)}
                            sx={{ minWidth: 44, minHeight: 44 }}
                        >
                            <CloseIcon fontSize="small" />
                        </IconButton>
                    </Stack>
                </Box>
                {renderFilterFields("drawer-filter")}
                <Button
                    variant="contained"
                    color="primary"
                    fullWidth
                    onClick={() => setMobileFiltersOpen(false)}
                    sx={{ mt: 2, minHeight: 48 }}
                >
                    Show results
                </Button>
            </Drawer>
        </Box>
    );
}
