import PropTypes from 'prop-types';
import { Fragment, useState, useRef, useEffect, useCallback, useDeferredValue, useMemo } from 'react';
import {
    Box, Paper, Typography, Avatar, IconButton, OutlinedInput, ButtonBase, ListItemButton,
    Badge, Tooltip, CircularProgress, Menu, MenuItem,
    useTheme, useMediaQuery
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import AddIcon from '@mui/icons-material/Add';
import SendIcon from '@mui/icons-material/Send';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import ThumbUpOutlinedIcon from '@mui/icons-material/ThumbUpOutlined';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined';
import { markChatVisible, idOf } from '../utils/chatState';
import { isComposingKey, useImeComposition } from '../utils/ime';
import EmptyState from './EmptyState';
import MediaLightbox from './MediaLightbox';
import LinkedText from './messages/LinkedText';
import { isPhotoMessage } from './messages/messageUtils';
import { PHOTO_TYPES } from './messages/photoRules';
import { formatDividerTime, formatSentAgo, needsTimeDivider } from './chat/chatFormat';

const HEADER_BUTTON_SX = {
    color: 'text.secondary',
    width: 44,
    height: 44,
    transition: 'background-color 0.15s ease, transform 0.15s ease',
    '&:hover': { bgcolor: 'action.hover', transform: 'translateY(-2px)' },
    '&:active': { transform: 'scale(0.92)' },
    '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
};

// "To:" list in the New message window: people to start a chat with.
function RecipientPicker({ members, onPick }) {
    const [query, setQuery] = useState('');
    const deferredQuery = useDeferredValue(query);
    const toRef = useRef(null);
    useEffect(() => {
        toRef.current?.focus();
    }, []);
    const shown = useMemo(() => {
        const q = deferredQuery.trim().toLowerCase();
        return q ? members.filter((m) => (m.name || '').toLowerCase().includes(q)) : members;
    }, [members, deferredQuery]);

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography component="label" htmlFor="new-message-to" variant="body2" sx={{ fontWeight: 600 }}>
                    To:
                </Typography>
                <OutlinedInput
                    id="new-message-to"
                    inputRef={toRef}
                    fullWidth
                    size="small"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search people"
                    inputProps={{ role: 'combobox', 'aria-label': 'To', 'aria-expanded': true, 'aria-controls': 'new-message-people', 'aria-autocomplete': 'list' }}
                    sx={{ borderRadius: 3, fontSize: '0.875rem', '& fieldset': { border: 'none' } }}
                />
            </Box>
            <Box id="new-message-people" sx={{ flex: 1, overflowY: 'auto', p: 0.5 }}>
                {shown.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>
                        {members.length === 0 ? 'Loading people...' : 'No one matches that name.'}
                    </Typography>
                ) : shown.map((m) => (
                    <ListItemButton
                        key={idOf(m)}
                        component="button"
                        aria-label={`Chat with ${m.name}`}
                        onClick={() => onPick(m)}
                        sx={{ gap: 1.25, borderRadius: 2, minHeight: 52, width: '100%', textAlign: 'left' }}
                    >
                        <Avatar src={m.profilePic || m.avatarUrl} alt="" sx={{ width: 36, height: 36, fontSize: '0.85rem' }}>
                            {m.name ? m.name.charAt(0).toUpperCase() : 'P'}
                        </Avatar>
                        <Box sx={{ minWidth: 0 }}>
                            <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{m.name}</Typography>
                            {m.skillLevel ? (
                                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                                    {m.skillLevel}
                                </Typography>
                            ) : null}
                        </Box>
                    </ListItemButton>
                ))}
            </Box>
        </Box>
    );
}

RecipientPicker.propTypes = {
    members: PropTypes.arrayOf(PropTypes.object).isRequired,
    onPick: PropTypes.func.isRequired,
};

export default function FloatingChatPopup({
    chat,
    partner: partnerProp,
    index = 0,
    isMobile: isMobileProp,
    isOnline = false,
    messages = [],
    loadingMessages = false,
    currentUserId,
    onSendMessage,
    onRetryMessage,
    onUploadPhoto,
    isUploadingPhoto = false,
    onMinimize,
    onClose,
    communityMembers = [],
    onSelectCommunityMember,
    onViewProfile
}) {
    const theme = useTheme();
    const mediaQueryMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const isMobile = isMobileProp !== undefined ? Boolean(isMobileProp) : mediaQueryMobile;

    const activeTarget = chat || partnerProp || {};
    const windowId = String(activeTarget._id || activeTarget.id || '');
    // The "New message" window has no partner yet: it shows a To: search instead of a chat.
    const partnerId = activeTarget.isNewMessage ? '' : windowId;
    const isComposer = !partnerId;
    const partnerName = isComposer ? 'New message' : (activeTarget.name || activeTarget.username || 'Badminton Player');
    const avatarUrl = activeTarget.avatarUrl || activeTarget.profilePic || '';
    const initial = partnerName ? partnerName.charAt(0).toUpperCase() : 'P';
    const isMinimized = Boolean(activeTarget.isMinimized);
    const isUnavailable = Boolean(activeTarget.unavailable || partnerProp?.unavailable);

    const [inputMessage, setInputMessage] = useState('');
    const [profileMenuAnchor, setProfileMenuAnchor] = useState(null);
    const [lightboxPhoto, setLightboxPhoto] = useState(null);

    const viewProfile = () => {
        setProfileMenuAnchor(null);
        if (!partnerId) return;
        if (onViewProfile) onViewProfile(partnerId);
        else window.location.assign(`/profile/${partnerId}`);
    };

    // Visual viewport & keyboard offset tracking for mobile ergonomics
    const [viewportHeight, setViewportHeight] = useState(() =>
        typeof window !== 'undefined' && window.visualViewport
            ? window.visualViewport.height
            : (typeof window !== 'undefined' ? window.innerHeight : 600)
    );
    const [keyboardOffset, setKeyboardOffset] = useState(0);

    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);
    const fileInputRef = useRef(null);
    const ime = useImeComposition(inputRef);
    const draftSentRef = useRef(false);

    useEffect(() => {
        if (!inputMessage) {
            draftSentRef.current = false;
        }
    }, [inputMessage]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleViewportChange = () => {
            if (window.visualViewport) {
                const curHeight = window.visualViewport.height;
                setViewportHeight(curHeight);
                const offset = Math.max(0, window.innerHeight - curHeight);
                setKeyboardOffset(offset);
            } else {
                setViewportHeight(window.innerHeight);
                setKeyboardOffset(0);
            }
        };

        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', handleViewportChange);
            window.visualViewport.addEventListener('scroll', handleViewportChange);
        } else {
            window.addEventListener('resize', handleViewportChange);
        }

        handleViewportChange();

        return () => {
            if (window.visualViewport) {
                window.visualViewport.removeEventListener('resize', handleViewportChange);
                window.visualViewport.removeEventListener('scroll', handleViewportChange);
            } else {
                window.removeEventListener('resize', handleViewportChange);
            }
        };
    }, []);

    // Auto-scroll to bottom on messages update
    const scrollToBottom = useCallback(() => {
        if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
            messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, []);

    useEffect(() => {
        if (!isMinimized) {
            scrollToBottom();
        }
    }, [messages, isMinimized, scrollToBottom]);

    // Auto-scroll when keyboard opens on mobile
    useEffect(() => {
        if (keyboardOffset > 0 && !isMinimized) {
            const timer = setTimeout(() => {
                scrollToBottom();
            }, 80);
            return () => clearTimeout(timer);
        }
    }, [keyboardOffset, isMinimized, scrollToBottom]);

    // Focus input on expand
    useEffect(() => {
        if (!isMinimized && partnerId) {
            const timer = setTimeout(() => inputRef.current?.focus(), 150);
            return () => clearTimeout(timer);
        }
    }, [isMinimized, partnerId]);

    // Register visibility for read receipts and unread badge coordination
    useEffect(() => {
        if (!isMinimized && partnerId) {
            return markChatVisible(partnerId);
        }
    }, [partnerId, isMinimized]);

    const handleSend = (e) => {
        if (e) e.preventDefault();
        if (!partnerId || isUnavailable || draftSentRef.current) return;
        const trimmed = ime.commitText(inputMessage).trim();
        if (!trimmed) return;

        draftSentRef.current = true;
        onSendMessage?.(partnerId, trimmed);
        setInputMessage('');
        setTimeout(scrollToBottom, 50);
    };

    const handleSendQuickLike = () => {
        if (!partnerId || isUnavailable) return;
        onSendMessage?.(partnerId, '👍');
        setTimeout(scrollToBottom, 50);
    };

    const handleFileSelect = (e) => {
        const file = e.target.files?.[0];
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (!file || !partnerId || isUnavailable) return;
        onUploadPhoto?.(partnerId, file);
    };

    return (
        <Paper
            elevation={0}
            data-testid={isMinimized ? undefined : 'floating-chat-window'}
            sx={{
                position: 'fixed',
                bottom: isMobile ? `${keyboardOffset}px` : 0,
                left: isMobile ? 0 : 'auto',
                right: isMobile ? 0 : `${index * 340 + 72}px`,
                width: isMobile ? '100vw' : 328,
                maxWidth: isMobile ? '100vw' : 328,
                height: isMinimized
                    ? 40
                    : (isMobile
                        ? (keyboardOffset > 0 ? Math.min(viewportHeight - 12, 460) : '75vh')
                        : 420),
                maxHeight: isMobile
                    ? (keyboardOffset > 0 ? `${viewportHeight}px` : '85vh')
                    : 'calc(100vh - 40px)',
                display: 'flex',
                flexDirection: 'column',
                borderRadius: '12px 12px 0 0',
                overflow: 'hidden',
                zIndex: (t) => (isMobile ? t.zIndex.appBar + 10 : t.zIndex.speedDial + index), // phones: over the bottom nav; always below drawers and dialogs
                bgcolor: 'background.paper',
                borderTop: '1px solid',
                borderLeft: isMobile ? 'none' : '1px solid',
                borderRight: isMobile ? 'none' : '1px solid',
                borderBottom: isMobile ? 'none' : '1px solid',
                borderColor: 'divider',
                boxShadow: 6,
                transition: 'height 0.2s ease, right 0.2s ease, bottom 0.2s ease'
            }}
        >
            <Box
                data-testid={`floating-chat-popup-${windowId || 'new'}`}
                sx={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', minHeight: 0 }}
            >
                {/* TOP DRAG HANDLE PILL (MOBILE ONLY) */}
                {isMobile && !isMinimized ? (
                    <Box
                        data-testid="bottom-sheet-drag-handle"
                        role="button"
                        tabIndex={0}
                        aria-label="Minimize bottom sheet"
                        onClick={() => onMinimize?.(partnerId)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onMinimize?.(partnerId);
                            }
                        }}
                        sx={{
                            width: '100%',
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            pt: 1,
                            pb: 0.5,
                            bgcolor: 'background.paper',
                            cursor: 'pointer',
                            touchAction: 'none',
                            userSelect: 'none',
                            '&:hover .drag-handle-pill': {
                                bgcolor: 'text.disabled'
                            }
                        }}
                    >
                        <Box
                            className="drag-handle-pill"
                            sx={{
                                width: 36,
                                height: 4,
                                borderRadius: 2,
                                bgcolor: 'divider',
                                transition: 'background-color 0.15s ease'
                            }}
                        />
                    </Box>
                ) : null}
                {/* POPUP HEADER */}
                <Box
                    onClick={() => {
                        if (isMinimized) onMinimize?.(windowId);
                    }}
                    sx={{
                        px: 1.5,
                        py: isMinimized ? 0.75 : 1,
                        minHeight: 40,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        bgcolor: 'background.paper',
                        borderBottom: isMinimized ? 'none' : '1px solid',
                        borderColor: 'divider',
                        cursor: isMinimized ? 'pointer' : 'default',
                        userSelect: 'none'
                    }}
                >
                    {isComposer ? (
                        <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, px: 0.5 }}>
                            New message
                        </Typography>
                    ) : (
                        <ButtonBase
                            aria-label={`Options for ${partnerName}`}
                            aria-haspopup="menu"
                            aria-expanded={Boolean(profileMenuAnchor)}
                            onClick={(e) => {
                                e.stopPropagation();
                                if (isMinimized) onMinimize?.(windowId);
                                else setProfileMenuAnchor(e.currentTarget);
                            }}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                                minWidth: 0,
                                minHeight: 40,
                                pl: 0.5,
                                pr: 0.75,
                                borderRadius: 2,
                                textAlign: 'left',
                                transition: 'background-color 0.15s ease',
                                '&:hover': { bgcolor: 'action.hover' },
                                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
                            }}
                        >
                            <Badge
                                color="success"
                                variant="dot"
                                invisible={!isOnline}
                                overlap="circular"
                                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                            >
                                <Avatar
                                    src={avatarUrl}
                                    alt=""
                                    sx={{ width: 32, height: 32, fontSize: '0.8rem', bgcolor: 'primary.main', color: 'primary.contrastText' }}
                                >
                                    {initial}
                                </Avatar>
                            </Badge>
                            <Box sx={{ minWidth: 0 }}>
                                <Typography variant="subtitle2" noWrap sx={{ lineHeight: 1.25, fontWeight: 700 }}>
                                    {partnerName}
                                </Typography>
                                {!isMinimized ? (
                                    <Typography
                                        variant="caption"
                                        sx={{ color: isOnline ? 'success.main' : 'text.secondary', display: 'block', lineHeight: 1.15 }}
                                    >
                                        {isOnline ? 'Active now' : 'Offline'}
                                    </Typography>
                                ) : null}
                            </Box>
                            <KeyboardArrowDownIcon fontSize="small" sx={{ color: 'text.secondary', flexShrink: 0 }} />
                        </ButtonBase>
                    )}

                    {/* Header Controls */}
                    <Box
                        sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {isComposer ? null : (
                            <Tooltip title={isMinimized ? 'Restore' : 'Minimize'}>
                                <IconButton
                                    aria-label="Minimize chat window"
                                    onClick={() => onMinimize?.(windowId)}
                                    sx={HEADER_BUTTON_SX}
                                >
                                    {isMinimized ? <AddIcon fontSize="small" /> : <RemoveIcon fontSize="small" />}
                                </IconButton>
                            </Tooltip>
                        )}

                        <Tooltip title="Close">
                            <IconButton
                                aria-label="Close chat window"
                                onClick={() => onClose?.(windowId)}
                                sx={HEADER_BUTTON_SX}
                            >
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    </Box>
                </Box>

                {/* NAME MENU */}
                <Menu
                    anchorEl={profileMenuAnchor}
                    open={Boolean(profileMenuAnchor)}
                    onClose={() => setProfileMenuAnchor(null)}
                    slotProps={{ paper: { sx: { minWidth: 180 } } }}
                >
                    <MenuItem onClick={viewProfile} sx={{ minHeight: 44 }}>View profile</MenuItem>
                </Menu>


                {/* NEW MESSAGE: To: search instead of a chat */}
                {!isMinimized && isComposer ? (
                    <RecipientPicker members={communityMembers} onPick={(m) => onSelectCommunityMember?.(m)} />
                ) : null}

                {/* EXPANDED BODY & FOOTER */}
                {!isMinimized && !isComposer ? (
                    <>
                        {/* MESSAGE STREAM */}
                        <Box
                            sx={{
                                flex: 1,
                                p: 1.5,
                                overflowY: 'auto',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 1,
                                bgcolor: 'background.default',
                                minHeight: 0
                            }}
                        >
                            {loadingMessages ? (
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                                    <CircularProgress size={24} />
                                </Box>
                            ) : messages.length === 0 ? (
                                <Box sx={{ m: 'auto', width: '100%' }}>
                                    <EmptyState
                                        type="no-messages"
                                        title="No messages yet"
                                        description={`Say hi to ${partnerName}.`}
                                        compact
                                        bordered={false}
                                    />
                                </Box>
                            ) : (
                                messages.map((m, idx) => {
                                    const senderId = idOf(m.sender);
                                    const isSelf = String(senderId) === String(currentUserId);
                                    const isThumbsUp = m.content === '👍' || m.content === '👍🏻' || m.content === '👍🏼';
                                    const isImage = isPhotoMessage(m);
                                    const isFailed = m.status === 'failed';
                                    const isSending = m.status === 'sending';
                                    const sentAt = m.createdAt || m.timestamp;
                                    const showDivider = sentAt && needsTimeDivider(messages[idx - 1], m);
                                    const isLastAndMine = isSelf && idx === messages.length - 1;

                                    return (
                                        <Fragment key={m._id || m.id || idx}>
                                        {showDivider ? (
                                            <Typography
                                                variant="caption"
                                                color="text.secondary"
                                                sx={{ alignSelf: 'center', my: 0.5, fontWeight: 600 }}
                                            >
                                                {formatDividerTime(sentAt)}
                                            </Typography>
                                        ) : null}
                                        <Box
                                            sx={{
                                                display: 'flex',
                                                alignItems: 'flex-end',
                                                gap: 0.75,
                                                maxWidth: '85%',
                                                alignSelf: isSelf ? 'flex-end' : 'flex-start'
                                            }}
                                        >
                                            {!isSelf ? (
                                                <Avatar
                                                    src={avatarUrl}
                                                    alt=""
                                                    sx={{
                                                        width: 28,
                                                        height: 28,
                                                        fontSize: '0.65rem',
                                                        bgcolor: 'primary.main',
                                                        color: 'primary.contrastText',
                                                        mb: 0.25,
                                                        flexShrink: 0
                                                    }}
                                                >
                                                    {initial}
                                                </Avatar>
                                            ) : null}
                                            <Tooltip
                                                title={m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                                placement={isSelf ? 'left' : 'right'}
                                            >
                                                {m.isDeletedByAdmin ? (
                                                    <Box
                                                        sx={{
                                                            px: 1.5,
                                                            py: 1,
                                                            borderRadius: isSelf ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                                                            bgcolor: isSelf ? 'primary.main' : 'action.hover',
                                                            color: isSelf ? 'primary.contrastText' : 'error.main',
                                                            fontSize: '0.875rem',
                                                            fontStyle: 'italic',
                                                            lineHeight: 1.45,
                                                            wordBreak: 'break-word',
                                                        }}
                                                    >
                                                        [This message was removed by an Admin]
                                                    </Box>
                                                ) : isImage ? (
                                                    <ButtonBase
                                                        type="button"
                                                        aria-label={`View photo from ${isSelf ? 'You' : partnerName}`}
                                                        onClick={() => setLightboxPhoto({
                                                            url: m.content.trim(),
                                                            authorName: isSelf ? 'You' : partnerName,
                                                            authorPic: isSelf ? '' : avatarUrl,
                                                            title: sentAt ? formatDividerTime(sentAt) : '',
                                                        })}
                                                        sx={{
                                                            display: 'block',
                                                            p: 0.5,
                                                            borderRadius: isSelf ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                                                            bgcolor: isSelf ? 'primary.main' : 'action.hover',
                                                            overflow: 'hidden',
                                                            '&.Mui-focusVisible': {
                                                                outline: '2px solid',
                                                                outlineColor: 'primary.main',
                                                                outlineOffset: 2,
                                                            },
                                                        }}
                                                    >
                                                        <Box
                                                            component="img"
                                                            src={m.content.trim()}
                                                            alt="Shared attachment"
                                                            loading="lazy"
                                                            sx={{
                                                                maxWidth: 200,
                                                                maxHeight: 220,
                                                                borderRadius: '12px',
                                                                display: 'block',
                                                                objectFit: 'cover',
                                                            }}
                                                        />
                                                    </ButtonBase>
                                                ) : isThumbsUp ? (
                                                    <Box
                                                        sx={{
                                                            p: 0.5,
                                                            fontSize: '2rem',
                                                            lineHeight: 1,
                                                            userSelect: 'none',
                                                        }}
                                                    >
                                                        👍
                                                    </Box>
                                                ) : (
                                                    <Box
                                                        sx={{
                                                            px: 1.5,
                                                            py: 1,
                                                            borderRadius: isSelf ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                                                            bgcolor: isSelf ? 'primary.main' : 'action.hover',
                                                            color: isSelf ? 'primary.contrastText' : 'text.primary',
                                                            opacity: isFailed || isSending ? 0.72 : 1,
                                                            border: isFailed ? '1px solid' : 'none',
                                                            borderColor: isFailed ? 'error.main' : undefined,
                                                            fontSize: '0.875rem',
                                                            lineHeight: 1.45,
                                                            wordBreak: 'break-word',
                                                        }}
                                                    >
                                                        <LinkedText text={m.content} />
                                                    </Box>
                                                )}
                                            </Tooltip>
                                        </Box>
                                        {isFailed ? (
                                            <ButtonBase
                                                type="button"
                                                aria-label="Not sent. Tap to retry"
                                                onClick={() => onRetryMessage?.(partnerId, m)}
                                                sx={{
                                                    alignSelf: 'flex-end',
                                                    mt: -0.5,
                                                    px: 0.75,
                                                    py: 0.25,
                                                    borderRadius: 1,
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 0.5,
                                                    color: 'error.main',
                                                    '&:hover': { bgcolor: 'action.hover' },
                                                }}
                                            >
                                                <ErrorOutlineIcon sx={{ fontSize: 14 }} aria-hidden="true" />
                                                <Typography variant="caption" sx={{ color: 'error.main', fontWeight: 600 }}>
                                                    Not sent. Tap to retry
                                                </Typography>
                                            </ButtonBase>
                                        ) : isLastAndMine && isSending ? (
                                            <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'flex-end', mt: -0.5 }}>
                                                Sending...
                                            </Typography>
                                        ) : isLastAndMine && sentAt ? (
                                            <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'flex-end', mt: -0.5 }}>
                                                {formatSentAgo(sentAt)}
                                            </Typography>
                                        ) : null}
                                        </Fragment>
                                    );
                                })
                            )}
                            <div ref={messagesEndRef} />
                        </Box>

                        {/* MESSAGE INPUT COMPOSER (a deleted account can't be messaged) */}
                        {isUnavailable ? (
                            <Box sx={{ p: 1.5, borderTop: '1px solid', borderColor: 'divider', textAlign: 'center' }}>
                                <Typography variant="body2" color="text.secondary">
                                    This account is no longer available. You can't reply.
                                </Typography>
                            </Box>
                        ) : (
                        <Box
                            component="form"
                            onSubmit={handleSend}
                            sx={{
                                p: 1,
                                pb: isMobile ? (keyboardOffset > 0 ? 1 : 'calc(8px + env(safe-area-inset-bottom, 0px))') : 1,
                                bgcolor: 'background.paper',
                                borderTop: '1px solid',
                                borderColor: 'divider',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 0.75
                            }}
                        >
                            {onUploadPhoto ? (
                                <>
                                    <Tooltip title="Attach photo">
                                        <span>
                                            <IconButton
                                                size="small"
                                                aria-label="Attach photo"
                                                onClick={() => fileInputRef.current?.click()}
                                                disabled={!partnerId || isUploadingPhoto}
                                                sx={{
                                                    color: 'primary.main',
                                                    width: 44,
                                                    height: 44,
                                                    transition: 'background-color 0.15s ease, transform 0.15s ease',
                                                    '&:hover': { bgcolor: 'action.hover', transform: 'translateY(-2px)' },
                                                    '&:active': { transform: 'scale(0.95)' },
                                                    '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                                                }}
                                            >
                                                {isUploadingPhoto ? <CircularProgress size={18} /> : <AddCircleOutlineRoundedIcon fontSize="small" />}
                                            </IconButton>
                                        </span>
                                    </Tooltip>
                                    <input
                                        type="file"
                                        accept={PHOTO_TYPES.join(',')}
                                        ref={fileInputRef}
                                        style={{ display: 'none' }}
                                        onChange={handleFileSelect}
                                    />
                                </>
                            ) : null}

                            <OutlinedInput
                                inputRef={inputRef}
                                placeholder="Aa"
                                size="small"
                                fullWidth
                                value={inputMessage}
                                onChange={(e) => {
                                    draftSentRef.current = false;
                                    setInputMessage(e.target.value);
                                }}
                                onKeyDown={(e) => {
                                    // Prevent single-line form submit when Enter confirms IME composition.
                                    if (e.key === 'Enter' && isComposingKey(e)) {
                                        e.preventDefault();
                                    }
                                }}
                                onFocus={() => {
                                    scrollToBottom();
                                    setTimeout(scrollToBottom, 150);
                                }}
                                disabled={!partnerId}
                                inputProps={{ 'aria-label': 'Type a message', ...ime.compositionProps }}
                                sx={{
                                    borderRadius: 3,
                                    bgcolor: 'background.default',
                                    fontSize: '0.875rem',
                                    '& .MuiOutlinedInput-input': {
                                        py: 0.75,
                                        px: 1.5,
                                    },
                                }}
                            />

                            {inputMessage.trim() ? (
                                <IconButton
                                    type="submit"
                                    aria-label="Send message"
                                    size="small"
                                    sx={{
                                        width: 44,
                                        height: 44,
                                        bgcolor: 'primary.main',
                                        color: 'primary.contrastText',
                                        flexShrink: 0,
                                        transition: 'background-color 0.15s ease, transform 0.15s ease',
                                        '&:hover': {
                                            bgcolor: 'primary.dark',
                                            transform: 'translateY(-2px)'
                                        },
                                        '&:active': { transform: 'scale(0.95)' },
                                        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                                    }}
                                >
                                    <SendIcon fontSize="small" />
                                </IconButton>
                            ) : (
                                <Tooltip title="Send a thumbs-up">
                                    <span>
                                        <IconButton
                                            type="button"
                                            aria-label="Send a thumbs-up"
                                            onClick={handleSendQuickLike}
                                            disabled={!partnerId}
                                            size="small"
                                            sx={{
                                                width: 44,
                                                height: 44,
                                                color: 'primary.main',
                                                flexShrink: 0,
                                                transition: 'background-color 0.15s ease, transform 0.15s ease',
                                                '&:hover': {
                                                    bgcolor: 'action.hover',
                                                    transform: 'translateY(-2px)',
                                                },
                                                '&:active': { transform: 'scale(0.95)' },
                                                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                                            }}
                                        >
                                            <ThumbUpOutlinedIcon fontSize="small" />
                                        </IconButton>
                                    </span>
                                </Tooltip>
                            )}
                        </Box>
                        )}
                    </>
                ) : null}
            </Box>
            <MediaLightbox
                open={Boolean(lightboxPhoto)}
                onClose={() => setLightboxPhoto(null)}
                images={lightboxPhoto ? [lightboxPhoto.url] : []}
                authorName={lightboxPhoto?.authorName || ''}
                authorPic={lightboxPhoto?.authorPic || ''}
                title={lightboxPhoto?.title || ''}
            />
        </Paper>
    );
}

FloatingChatPopup.propTypes = {
    chat: PropTypes.shape({
        _id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        name: PropTypes.string,
        username: PropTypes.string,
        avatarUrl: PropTypes.string,
        profilePic: PropTypes.string,
        isMinimized: PropTypes.bool
    }),
    partner: PropTypes.shape({
        _id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        name: PropTypes.string,
        username: PropTypes.string,
        avatarUrl: PropTypes.string,
        profilePic: PropTypes.string,
        isMinimized: PropTypes.bool
    }),
    index: PropTypes.number,
    isMobile: PropTypes.bool,
    isOnline: PropTypes.bool,
    messages: PropTypes.arrayOf(PropTypes.object),
    loadingMessages: PropTypes.bool,
    currentUserId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    onSendMessage: PropTypes.func,
    onRetryMessage: PropTypes.func,
    onUploadPhoto: PropTypes.func,
    isUploadingPhoto: PropTypes.bool,
    onMinimize: PropTypes.func,
    onClose: PropTypes.func,
    communityMembers: PropTypes.arrayOf(PropTypes.object),
    onSelectCommunityMember: PropTypes.func,
    onViewProfile: PropTypes.func
};
