import { useState, useContext, useEffect, useMemo, useRef } from 'react';
import { Link as RouterLink, useNavigate, useLocation } from 'react-router-dom';
import { AppBar, Toolbar, Typography, Button, Box, Divider, Avatar, Menu, MenuItem, IconButton, Drawer, List, ListItemButton, ListItemIcon, ListItemText, Badge, useTheme, useMediaQuery, Autocomplete, TextField, InputAdornment, CircularProgress, ClickAwayListener, Tabs, Tab, Tooltip } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { backFallback, useGoBack } from '../utils/goBack';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutlined';
import FeedbackOutlinedIcon from '@mui/icons-material/FeedbackOutlined';
import BugReportOutlinedIcon from '@mui/icons-material/BugReportOutlined';
import PrivacyTipOutlinedIcon from '@mui/icons-material/PrivacyTipOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import BottomNav from './layout/BottomNav';
import { NavList } from './layout/SideNav';
import { layout } from '../theme';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import HistoryIcon from '@mui/icons-material/History';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { useNotifications } from '../hooks/useNotifications';
import { getOptimizedAvatar } from "../utils/image";
import { formatNotificationTime } from "../utils/dateUtils";
import { ColorModeContext } from '../App';
import LanguageSwitcher from './LanguageSwitcher';
import apiFetch from '../utils/api';
import { useFeedback } from '../context/FeedbackContext';
import { feedbackHref } from '../utils/feedbackLink';
import ChatsDropdown from './chat/ChatsDropdown';
import useGroups from './messages/useGroups';
import { isComposingKey } from '../utils/ime';

const GlobalSearch = ({ shouldFocus = false, onCloseMobile = null }) => {
    const inputRef = useRef(null);

    useEffect(() => {
        if (shouldFocus && inputRef.current) {
            inputRef.current.focus();
        }
    }, [shouldFocus]);
    const [open, setOpen] = useState(false);
    const [options, setOptions] = useState([]);
    const [loading, setLoading] = useState(false);
    const [inputValue, setInputValue] = useState("");
    const navigate = useNavigate();
    const location = useLocation();

    // Global '/' or Ctrl+K / Cmd+K key shortcut to focus search input on desktop
    useEffect(() => {
        if (onCloseMobile) return;
        const handleGlobalSlashShortcut = (e) => {
            if (location.pathname === '/matchmaking' || document.querySelector('[data-page-search="true"]') || location.pathname === '/search') return;
            const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
            const isK = (e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K');
            if (isSlash || isK) {
                const targetTag = e.target?.tagName;
                if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag) && !e.target?.isContentEditable) {
                    e.preventDefault();
                    if (inputRef.current) {
                        inputRef.current.focus();
                        setOpen(true);
                    }
                }
            }
        };
        window.addEventListener('keydown', handleGlobalSlashShortcut);
        return () => window.removeEventListener('keydown', handleGlobalSlashShortcut);
    }, [onCloseMobile, location.pathname]);
    
    // Search history for specific players
    const [recentSearches, setRecentSearches] = useState(() => {
        try {
            const parsed = JSON.parse(localStorage.getItem('navbarRecentSearches') || '[]');
            return Array.isArray(parsed)
                ? parsed.filter((item) => item && item._index !== 'posts' && Boolean(item.name))
                : [];
        } catch {
            return [];
        }
    });

    const addRecentSearch = (player) => {
        setRecentSearches(prev => {
            const filtered = prev.filter(p => p._id !== player._id);
            const updated = [player, ...filtered].slice(0, 5); // Keep top 5
            localStorage.setItem('navbarRecentSearches', JSON.stringify(updated));
            return updated;
        });
    };

    const removeRecentSearch = (e, playerId) => {
        e.stopPropagation();
        setRecentSearches(prev => {
            const updated = prev.filter(p => p._id !== playerId);
            localStorage.setItem('navbarRecentSearches', JSON.stringify(updated));
            return updated;
        });
    };

    const { user } = useAuth();

    useEffect(() => {
        if (!inputValue.trim()) {
            return;
        }
        
        let active = true;

        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                let url = `/api/search?q=${encodeURIComponent(inputValue)}&type=user`;
                if (user?.university || user?.homeUniversity) {
                    url += `&searcherHomeUniversity=${encodeURIComponent(user.homeUniversity || user.university)}`;
                }
                const res = await apiFetch(url);
                if (res.ok && active) {
                    const data = await res.json();
                    const players = (data.results || []).filter(
                        (item) => item && item._index !== 'posts' && Boolean(item.name)
                    );
                    setOptions(players);
                }
            } catch (err) {
                console.error("Search error", err);
            } finally {
                if (active) setLoading(false);
            }
        }, 300);

        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [inputValue, user]);

    return (
        <ClickAwayListener onClickAway={() => setOpen(false)}>
            <Box sx={{ position: 'relative', width: '100%', maxWidth: 480 }}>
                <Autocomplete
                    id="global-search"
                    freeSolo
                    sx={{
                        '& .MuiOutlinedInput-root': {
                            bgcolor: 'action.hover',
                            py: '1px',
                            '& fieldset': { borderColor: 'transparent' },
                            '&:hover fieldset': { borderColor: 'divider' },
                            '&.Mui-focused': { bgcolor: 'background.paper' },
                        },
                    }}
                    open={open && (inputValue.trim().length > 0 || recentSearches.length > 0)}
                    onOpen={() => setOpen(true)}
                    onClose={() => setOpen(false)}
                    isOptionEqualToValue={(option, value) => option._id === value._id}
                    getOptionLabel={(option) => {
                        if (typeof option === 'string') return option;
                        return option.name || "";
                    }}
                    options={inputValue.trim() ? options : recentSearches}
                    loading={loading}
                    onInputChange={(event, newInputValue) => {
                        setInputValue(newInputValue);
                        if (!newInputValue.trim()) {
                            setOptions([]);
                        }
                    }}
                    onChange={(event, newValue) => {
                        if (newValue && newValue._id) {
                            addRecentSearch(newValue);
                            navigate(`/profile/${newValue._id}`);
                            setInputValue("");
                            setOptions([]);
                            setOpen(false);
                            if (onCloseMobile) onCloseMobile();
                        }
                    }}
                    filterOptions={(x) => x}
                    renderInput={(params) => {
                        const inputSlot = params.slotProps?.input || params.InputProps || {};
                        return (
                            <TextField
                                {...params}
                                inputRef={inputRef}
                                placeholder="Search GMU Badminton..."
                                variant="outlined"
                                size="small"
                                onClick={() => setOpen(true)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !isComposingKey(e) && inputValue.trim()) {
                                        e.preventDefault();
                                        const trimmed = inputValue.trim();
                                        if (location.pathname.startsWith('/community')) {
                                            navigate(`/community?search=${encodeURIComponent(trimmed)}`);
                                        } else {
                                            navigate(`/search?q=${encodeURIComponent(trimmed)}`);
                                        }
                                        setOpen(false);
                                        if (onCloseMobile) onCloseMobile();
                                    } else if (e.key === 'Escape') {
                                        setOpen(false);
                                        if (onCloseMobile) onCloseMobile();
                                    }
                                }}
                                slotProps={{
                                    ...params.slotProps,
                                    htmlInput: {
                                        ...params.slotProps?.htmlInput,
                                        'aria-label': 'Search GMU Badminton',
                                    },
                                    input: {
                                        ...inputSlot,
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon sx={{ color: 'text.secondary' }} fontSize="small" aria-hidden="true" />
                                            </InputAdornment>
                                        ),
                                        endAdornment: (
                                            <>
                                                {loading ? <CircularProgress color="inherit" size={20} aria-label="Loading search results" /> : null}
                                                {!inputValue && !open && !onCloseMobile && (
                                                    <Box
                                                        component="kbd"
                                                        aria-label="Press forward slash to focus search"
                                                        sx={{
                                                            px: 0.75,
                                                            minWidth: 20,
                                                            justifyContent: 'center',
                                                            border: 1,
                                                            borderColor: 'divider',
                                                            borderRadius: 0.5,
                                                            color: 'text.secondary',
                                                            fontSize: '0.75rem',
                                                            fontFamily: 'inherit',
                                                            display: { xs: 'none', md: 'inline-flex' },
                                                            userSelect: 'none',
                                                            pointerEvents: 'none'
                                                        }}
                                                    >
                                                        /
                                                    </Box>
                                                )}
                                                {inputSlot.endAdornment}
                                            </>
                                        ),
                                    },
                                }}
                            />
                        );
                    }}
                    renderOption={(props, option) => {
                        const { key, ...otherProps } = props;
                        const isRecent = !inputValue.trim();
                        return (
                            <Box 
                                component="li" 
                                key={option._id || key} 
                                {...otherProps} 
                                sx={{ 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    justifyContent: 'space-between',
                                    p: 1.5, 
                                    borderBottom: (theme) => `1px solid ${theme.palette.divider}`,
                                    cursor: 'pointer',
                                    '&:hover': { bgcolor: 'action.hover' }
                                }}
                            >
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                    {isRecent ? (
                                        <Avatar sx={{ width: 32, height: 32, bgcolor: 'transparent', color: 'text.secondary' }}>
                                            <HistoryIcon />
                                        </Avatar>
                                    ) : (
                                        <Avatar 
                                            src={option.profilePic ? getOptimizedAvatar(option.profilePic, 32) : undefined} 
                                            alt={option.name || "Player avatar"}
                                            sx={{ width: 32, height: 32 }}
                                        >
                                            {!option.profilePic && option.name?.charAt(0)}
                                        </Avatar>
                                    )}
                                    <Box>
                                        <Typography variant="body2" fontWeight={600} color="text.primary">{option.name}</Typography>
                                        <Typography 
                                            variant="caption" 
                                            color="text.secondary"
                                        >
                                            {isRecent ? 'Recent Search' : 'Player'}
                                        </Typography>
                                    </Box>
                                </Box>
                                {isRecent && (
                                    <IconButton 
                                        size="small" 
                                        onClick={(e) => removeRecentSearch(e, option._id)}
                                        aria-label={`Remove ${option.name} from recent searches`}
                                    >
                                        <CloseIcon fontSize="small" />
                                    </IconButton>
                                )}
                            </Box>
                        );
                    }}
                    slotProps={{
                        paper: {
                            sx: { mt: 1, borderRadius: 2, overflow: 'hidden', boxShadow: 4, border: (theme) => `1px solid ${theme.palette.divider}` },
                        },
                    }}
                />
            </Box>
        </ClickAwayListener>
    );
};

export default function Navbar({ onBadgesChange } = {}) {
    const theme = useTheme();
    const colorMode = useContext(ColorModeContext);
    const { user, logout } = useAuth();
    const { openFeedbackModal } = useFeedback();
    const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
    useTranslation();
    const { notifications, unreadCount, unreadMessages: unreadChats, loading: notificationsLoading, error: notificationsError, retry: retryNotifications, markAsRead, markSingleAsRead, clearNotifications } = useNotifications();
    // Group chats count too (muted ones don't), so a new group message shows on the Messages badge.
    const { groups } = useGroups(user?._id || user?.id);
    const unreadMessages = unreadChats + groups.reduce((sum, g) => sum + (g.muted ? 0 : g.unread || 0), 0);
    // The desktop side nav lives outside the Navbar; hand it the unread-messages count.
    useEffect(() => {
        onBadgesChange?.({ "/messages": unreadMessages });
    }, [onBadgesChange, unreadMessages]);
    const navigate = useNavigate();
    const location = useLocation();
    const [anchorEl, setAnchorEl] = useState(null);
    const open = Boolean(anchorEl);
    const [notifAnchorEl, setNotifAnchorEl] = useState(null);
    const notifOpen = Boolean(notifAnchorEl);
    const [chatsAnchorEl, setChatsAnchorEl] = useState(null);
    const chatsOpen = Boolean(chatsAnchorEl);
    const [notifFilter, setNotifFilter] = useState("all");
    const [mobileOpen, setMobileOpen] = useState(false);

    const filteredNotifications = useMemo(() => {
        if (notifFilter === 'unread') return notifications.filter(n => !n.read);
        return notifications;
    }, [notifications, notifFilter]);
    
    const handleAvatarClick = (event) => setAnchorEl(event.currentTarget);
    const handleMenuClose = () => setAnchorEl(null);
    
    const handleNotifClick = (event) => {
        setNotifAnchorEl(event.currentTarget);
        if (unreadCount > 0) {
            markAsRead();
        }
    };
    
    const handleNotifClose = () => setNotifAnchorEl(null);
    const handleChatsClick = (event) => setChatsAnchorEl((prev) => (prev ? null : event.currentTarget));
    const handleChatsClose = () => setChatsAnchorEl(null);

    const handleNotifItemClick = (notif) => {
        handleNotifClose();
        const notifId = notif?._id || notif?.id;
        if (!notif?.read && notifId) {
            markSingleAsRead(notifId);
        }
        if (notif?.link) {
            navigate(notif.link);
        }
    };

    const handleDrawerToggle = () => setMobileOpen(!mobileOpen);
    
    const handleLogout = async () => {
        handleMenuClose();
        logout();
    };

    const iconButtonSx = { color: "text.secondary", "&:hover": { color: "text.primary", bgcolor: "action.hover" } };
    const isMessagesRoute = location.pathname === "/messages" || location.pathname.startsWith("/messages/");
    // On a phone, screens under a main tab swap the menu button for a back arrow that stays on screen.
    // Your own profile is a main screen (side menu, avatar menu), so it keeps the menu button.
    const myId = user?.id || user?._id;
    const onOwnProfile = location.pathname === "/profile" || (myId && location.pathname === `/profile/${myId}`);
    const showBack = Boolean(backFallback(location.pathname)) && !onOwnProfile;
    const goBack = useGoBack();

    return (
        <>
			<AppBar
				position="sticky"
				sx={{
					pt: "env(safe-area-inset-top)",
					...(isMessagesRoute ? { display: { xs: "none", md: "flex" } } : {}),
				}}
			>
				<Toolbar
					sx={{
						gap: user ? { xs: 0.5, sm: 1, md: 2 } : { xs: 0.75, sm: 1, md: 2 },
						px: user ? { xs: 1.5, sm: 2 } : { xs: 2, sm: 2 },
					}}
				>
					{showBack && (
						<IconButton
							onClick={goBack}
							sx={{ ...iconButtonSx, display: { md: "none" }, minWidth: 44, minHeight: 44 }}
							aria-label="Go back"
						>
							<ArrowBackIcon />
						</IconButton>
					)}
					<IconButton
						onClick={handleDrawerToggle}
						sx={{
							...iconButtonSx,
							display: showBack ? "none" : { md: "none" },
							minWidth: 44,
							minHeight: 44,
						}}
						aria-label="Open navigation menu"
						aria-expanded={mobileOpen}
						aria-controls="mobile-menu"
					>
						<MenuIcon />
					</IconButton>

					<Box
						component={RouterLink}
						to="/"
						sx={{
							display: "flex",
							alignItems: "center",
							gap: user ? 1 : { xs: 0.75, sm: 1 },
							textDecoration: "none",
							color: "text.primary",
							borderRadius: 1,
							width: { md: layout.sideNavWidth - 16 },
							minWidth: 0,
							flexShrink: user ? { xs: 1, sm: 0 } : 0,
						}}
					>
						<Box
							component="img"
							src="/logo-mark.svg"
							alt=""
							aria-hidden="true"
							sx={{
								width: user ? 32 : { xs: 30, sm: 32 },
								height: user ? 32 : { xs: 30, sm: 32 },
								display: "block",
								flexShrink: 0,
							}}
						/>
						<Typography
							component="span"
							sx={{
								fontWeight: 700,
								fontSize: { xs: "0.9375rem", sm: "1rem" },
								whiteSpace: "nowrap",
								letterSpacing: "-0.01em",
								...(user
									? {
											overflow: "hidden",
											textOverflow: "ellipsis",
										}
									: {
											"@media (max-width: 349.95px)": {
												display: "none",
											},
										}),
							}}
						>
							GMU Badminton
						</Typography>
					</Box>

					<Box sx={{ flex: 1, display: { xs: "none", md: "flex" }, justifyContent: "flex-start" }}>
						{user && <GlobalSearch key={user.id || user._id || "member"} />}
					</Box>
					<Box sx={{ flex: 1, display: { xs: "block", md: "none" } }} />

					<Box sx={{ display: "flex", alignItems: "center", gap: { xs: 0.5, sm: 1 }, flexShrink: 0 }}>
						<LanguageSwitcher />

						<Tooltip title={theme.palette.mode === "dark" ? "Light mode" : "Dark mode"}>
							<IconButton
								onClick={colorMode.toggleColorMode}
								aria-label="Toggle dark mode"
								sx={{
									...iconButtonSx,
									minWidth: { xs: 44, md: undefined },
									minHeight: { xs: 44, md: undefined },
								}}
							>
								{theme.palette.mode === "dark" ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
							</IconButton>
						</Tooltip>
						{user ? (
							<>
								<Tooltip title="Messages">
									<IconButton
										onClick={handleChatsClick}
										aria-label="View messages"
										aria-haspopup="true"
										aria-expanded={chatsOpen}
										aria-controls={chatsOpen ? "chats-popover" : undefined}
										sx={{
											...iconButtonSx,
											display: { xs: "none", md: "inline-flex" },
											width: 44,
											height: 44,
											transition: "background-color 0.15s ease, transform 0.15s ease",
											"&:hover": { color: "text.primary", bgcolor: "action.hover", transform: "translateY(-2px)" },
											"&:active": { transform: "scale(0.95)" },
											"&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
										}}
									>
										<Badge badgeContent={unreadMessages} color="error">
											<ChatBubbleOutlineIcon />
										</Badge>
									</IconButton>
								</Tooltip>

								<ChatsDropdown
									id="chats-popover"
									anchorEl={chatsAnchorEl}
									open={chatsOpen}
									onClose={handleChatsClose}
									currentUserId={user?._id || user?.id}
									groups={groups}
								/>

								<Tooltip title="Notifications">
									<IconButton
										onClick={handleNotifClick}
										aria-label="View notifications"
										aria-haspopup="true"
										aria-expanded={notifOpen}
										aria-controls={notifOpen ? "notifications-menu" : undefined}
										sx={{
											...iconButtonSx,
											minWidth: { xs: 44, md: undefined },
											minHeight: { xs: 44, md: undefined },
										}}
									>
										<Badge badgeContent={notifOpen ? 0 : unreadCount} color="error">
											<NotificationsNoneOutlinedIcon />
										</Badge>
									</IconButton>
								</Tooltip>

								<Menu
									id="notifications-menu"
									aria-label="Notifications"
									anchorEl={notifAnchorEl}
									open={notifOpen}
									onClose={handleNotifClose}
									transformOrigin={{ horizontal: "right", vertical: "top" }}
									anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
									slotProps={{ paper: { sx: { mt: 1, width: { xs: 320, sm: 360 }, maxWidth: "calc(100vw - 16px)", maxHeight: 440 } }, list: { sx: { py: 0 } } }}
								>
									<Box sx={{ px: 2, py: 1.5, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
										<Typography variant="subtitle1" component="h2">Notifications</Typography>
										<Box sx={{ display: "flex", gap: 0.5 }}>
											<Button size="small" onClick={markAsRead} disabled={notifications.length === 0} aria-label="Mark all as read">
												Mark all as read
											</Button>
											<Button size="small" color="inherit" onClick={clearNotifications} disabled={notifications.length === 0} aria-label="Clear All" sx={{ color: "text.secondary" }}>
												Clear all
											</Button>
										</Box>
									</Box>

									<Tabs
										value={notifFilter}
										onChange={(_, val) => setNotifFilter(val)}
										variant="fullWidth"
										aria-label="Notification filters"
										sx={{ borderBottom: 1, borderColor: "divider", minHeight: 40, "& .MuiTab-root": { minHeight: 40, py: 0.5 } }}
									>
										<Tab data-testid="notif-tab-all" value="all" label={`All (${notifications.length})`} aria-label="All" />
										<Tab data-testid="notif-tab-unread" value="unread" label={`Unread (${unreadCount})`} aria-label="Unread" />
									</Tabs>

									{notificationsLoading && notifications.length === 0 ? (
										<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
											<CircularProgress size={24} aria-label="Loading notifications" />
										</Box>
									) : notificationsError && notifications.length === 0 ? (
										<Box sx={{ py: 4, px: 2, display: "flex", flexDirection: "column", alignItems: "center", gap: 1, textAlign: "center" }}>
											<Typography variant="body2" color="text.secondary">
												Couldn&apos;t load notifications
											</Typography>
											<Button size="small" variant="outlined" onClick={retryNotifications}>
												Retry
											</Button>
										</Box>
									) : filteredNotifications.length === 0 ? (
										<MenuItem disableRipple sx={{ py: 4, flexDirection: "column", gap: 1, cursor: "default", "&:hover": { bgcolor: "transparent" } }}>
											<NotificationsNoneOutlinedIcon sx={{ color: "text.disabled" }} aria-hidden="true" />
											<Typography variant="body2" color="text.secondary">
												{notifFilter === "unread" ? "All caught up" : "No notifications"}
											</Typography>
										</MenuItem>
									) : (
										filteredNotifications.map((notif, index) => (
											<MenuItem
												key={notif._id || notif.id || index}
												onClick={() => handleNotifItemClick(notif)}
												aria-label={`${notif.read ? "Read" : "Unread"}: ${notif.message}`}
												sx={{
													whiteSpace: "normal",
													py: 1.25,
													px: 2,
													m: 0,
													borderRadius: 0,
													alignItems: "flex-start",
													gap: 1.5,
													bgcolor: notif.read ? "transparent" : "action.selected",
												}}
											>
												<Box
													component="span"
													data-testid={notif.read ? undefined : "unread-pip"}
													aria-hidden="true"
													sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: notif.read ? "transparent" : "primary.main", flexShrink: 0, mt: 0.75 }}
												/>
												<Box sx={{ flex: 1, minWidth: 0 }}>
													<Typography variant="body2" sx={{ fontWeight: notif.read ? 400 : 600, color: "text.primary" }}>
														{notif.message}
													</Typography>
													<Typography variant="caption" color="text.secondary" sx={{ mt: 0.25, display: "block" }}>
														{formatNotificationTime(notif.time)}
													</Typography>
												</Box>
											</MenuItem>
										))
									)}
								</Menu>

								<IconButton
									onClick={handleAvatarClick}
									aria-label="User account menu"
									aria-haspopup="true"
									aria-expanded={open}
									aria-controls={open ? "user-menu" : undefined}
									sx={{ p: 0.5, minWidth: { xs: 44, md: undefined }, minHeight: { xs: 44, md: undefined } }}
								>
									<Avatar src={getOptimizedAvatar(user.profilePic, 40)} alt="User Avatar" sx={{ width: 32, height: 32, fontSize: "0.875rem" }}>
										{!user.profilePic && user.name?.charAt(0).toUpperCase()}
									</Avatar>
								</IconButton>

								<Menu
									id="user-menu"
									aria-label="User account menu"
									anchorEl={anchorEl}
									open={open}
									onClose={handleMenuClose}
									transformOrigin={{ horizontal: "right", vertical: "top" }}
									anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
									slotProps={{ paper: { sx: { mt: 1, minWidth: 220 } } }}
								>
									<Box sx={{ px: 2, py: 1.25 }}>
										<Typography variant="subtitle2" noWrap>{user.name}</Typography>
										{user.email && <Typography variant="caption" color="text.secondary" noWrap component="div">{user.email}</Typography>}
									</Box>
									<Divider />
									<MenuItem
										component={RouterLink}
										to={`/profile/${user.id}`}
										onClick={(e) => {
											if (e.currentTarget) e.currentTarget.blur();
											handleMenuClose();
										}}
									>
										<ListItemIcon><PersonOutlineIcon fontSize="small" /></ListItemIcon>
										View Profile
									</MenuItem>
									{/* On a computer the report form opens in a new tab, so the page being reported stays put. */}
									<MenuItem
										{...(isDesktop
											? { component: "a", href: feedbackHref(location.pathname), target: "_blank", rel: "noopener" }
											: {})}
										onClick={() => {
											handleMenuClose();
											if (!isDesktop) openFeedbackModal({ type: "feedback" });
										}}
									>
										<ListItemIcon><FeedbackOutlinedIcon fontSize="small" /></ListItemIcon>
										Feedback & Report Bug
									</MenuItem>
									<MenuItem
										component={RouterLink}
										to="/privacy"
										onClick={(e) => {
											if (e.currentTarget) e.currentTarget.blur();
											handleMenuClose();
										}}
									>
										<ListItemIcon><PrivacyTipOutlinedIcon fontSize="small" /></ListItemIcon>
										Privacy
									</MenuItem>
									<Divider />
									<MenuItem
										onClick={(e) => {
											if (e.currentTarget) e.currentTarget.blur();
											handleLogout();
										}}
										sx={{ color: "error.main" }}
									>
										<ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
										Log Out
									</MenuItem>
								</Menu>
							</>
						) : (
							<>
								<Button
									component={RouterLink}
									to="/tournaments"
									color="inherit"
									aria-current={location.pathname === "/tournaments" ? "page" : undefined}
									sx={{ display: { xs: "none", sm: "inline-flex" }, color: location.pathname === "/tournaments" ? "primary.main" : "text.secondary" }}
								>
									Tournaments
								</Button>
								<Button
									variant="outlined"
									component={RouterLink}
									to="/auth"
									sx={{
										whiteSpace: "nowrap",
										minWidth: 0,
										px: { xs: 1.5, sm: 2 },
										py: { xs: 0.5, sm: undefined },
										minHeight: { xs: 44, sm: 38 }, // 44px: comfortable thumb target on phones
										fontSize: "0.875rem",
									}}
								>
									Login
								</Button>
								<Button
									variant="contained"
									component={RouterLink}
									to="/auth?mode=signup"
									sx={{
										display: { xs: "none", sm: "inline-flex" },
										whiteSpace: "nowrap",
										minWidth: 0,
										px: { xs: 1.5, sm: 2 },
										py: { xs: 0.5, sm: undefined },
										minHeight: { xs: 44, sm: 38 },
										fontSize: "0.875rem",
									}}
								>
									Sign up
								</Button>
							</>
						)}
					</Box>
				</Toolbar>
			</AppBar>

			<BottomNav badges={{ "/messages": unreadMessages }} />

			<Drawer
				id="mobile-menu"
				aria-label="Mobile navigation drawer"
				anchor="left"
				open={mobileOpen}
				onClose={handleDrawerToggle}
				sx={{
					display: { xs: "block", md: "none" },
					"& .MuiDrawer-paper": {
						boxSizing: "border-box",
						width: "80vw",
						maxWidth: 320,
						px: 1.5,
						pt: "calc(16px + env(safe-area-inset-top))",
						pb: "calc(16px + env(safe-area-inset-bottom))",
						pl: "calc(12px + env(safe-area-inset-left))",
						overscrollBehavior: "contain",
					},
				}}
			>
				{user && (
					<Box sx={{ px: 0.5, pb: 1.5, flexShrink: 0 }}>
						<GlobalSearch key={user.id || user._id || "member"} onCloseMobile={handleDrawerToggle} />
					</Box>
				)}
				<NavList ariaLabel="Main menu" onNavigate={handleDrawerToggle} badges={{ "/messages": unreadMessages }} />
				<Divider sx={{ my: 1.5 }} />
				<List disablePadding>
					<ListItemButton
						onClick={() => {
							setMobileOpen(false);
							openFeedbackModal({ type: "bug" });
						}}
						sx={{ minHeight: 48, px: 1.5, mb: 0.5 }}
					>
						<ListItemIcon sx={{ color: "text.secondary" }}><BugReportOutlinedIcon fontSize="small" /></ListItemIcon>
						<ListItemText primary="Report a bug" slotProps={{ primary: { variant: "body2", fontWeight: 500 } }} />
					</ListItemButton>
					<ListItemButton
						component={RouterLink}
						to="/privacy"
						onClick={handleDrawerToggle}
						sx={{ minHeight: 48, px: 1.5 }}
					>
						<ListItemIcon sx={{ color: "text.secondary" }}><PrivacyTipOutlinedIcon fontSize="small" /></ListItemIcon>
						<ListItemText primary="Privacy" slotProps={{ primary: { variant: "body2", fontWeight: 500 } }} />
					</ListItemButton>
				</List>
			</Drawer>
		</>
	);
}
