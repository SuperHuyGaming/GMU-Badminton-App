import PropTypes from 'prop-types';
import { useState, useRef, useEffect, useCallback } from 'react';
import {
    Box, Paper, Typography, Avatar, IconButton, OutlinedInput,
    Badge, Tooltip, CircularProgress, Menu, MenuItem, ListItemAvatar, ListItemText, Button,
    useTheme, useMediaQuery
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import AddIcon from '@mui/icons-material/Add';
import SendIcon from '@mui/icons-material/Send';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import ThumbUpOutlinedIcon from '@mui/icons-material/ThumbUpOutlined';
import { markChatVisible, idOf } from '../utils/chatState';
import EmptyState from './EmptyState';

const getPartnerFromConv = (c) => (c && (c.friend || c.partner || c.user)) || c || {};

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
    onMinimize,
    onClose,
    communityMembers = [],
    onSelectCommunityMember,
    recentConversations = [],
    onSwitchConversation
}) {
    const theme = useTheme();
    const mediaQueryMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const isMobile = isMobileProp !== undefined ? Boolean(isMobileProp) : mediaQueryMobile;

    const activeTarget = chat || partnerProp || {};
    const partnerId = String(activeTarget._id || activeTarget.id || '');
    const partnerName = activeTarget.name || activeTarget.username || (partnerId ? 'Badminton Player' : 'Badminton Chat');
    const avatarUrl = activeTarget.avatarUrl || activeTarget.profilePic || '';
    const initial = partnerName ? partnerName.charAt(0).toUpperCase() : 'P';
    const isMinimized = Boolean(activeTarget.isMinimized);

    const [inputMessage, setInputMessage] = useState('');
    const [conversationsMenuAnchor, setConversationsMenuAnchor] = useState(null);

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
        const trimmed = inputMessage.trim();
        if (!trimmed || !partnerId) return;

        onSendMessage?.(partnerId, trimmed);
        setInputMessage('');
        setTimeout(scrollToBottom, 50);
    };

    const handleSendQuickLike = () => {
        if (!partnerId) return;
        onSendMessage?.(partnerId, '👍');
        setTimeout(scrollToBottom, 50);
    };

    const handleFileSelect = (e) => {
        const file = e.target.files?.[0];
        if (!file || !partnerId) return;
        if (file.type.startsWith('image/')) {
            onSendMessage?.(partnerId, `[Image: ${file.name}]`);
        } else {
            onSendMessage?.(partnerId, `[File: ${file.name}]`);
        }
        if (fileInputRef.current) fileInputRef.current.value = '';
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
                data-testid={`floating-chat-popup-${partnerId || 'new'}`}
                sx={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', minHeight: 0 }}
            >
                {/* TOP DRAG HANDLE PILL (MOBILE ONLY) */}
                {isMobile && !isMinimized && (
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
                )}
                {/* POPUP HEADER */}
                <Box
                    onClick={() => {
                        if (isMinimized) onMinimize?.(partnerId);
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
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, overflow: 'hidden', minWidth: 0 }}>
                        <Badge
                            color="success"
                            variant="dot"
                            invisible={!isOnline}
                            overlap="circular"
                            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                        >
                            <Avatar
                                src={avatarUrl}
                                alt={partnerName}
                                onClick={(e) => {
                                    if (!isMinimized && partnerId) {
                                        e.stopPropagation();
                                        window.open(`/profile/${partnerId}`, '_blank');
                                    }
                                }}
                                sx={{
                                    width: 30,
                                    height: 30,
                                    fontSize: '0.8rem',
                                    bgcolor: 'primary.main',
                                    color: 'primary.contrastText',
                                    cursor: (!isMinimized && partnerId) ? 'pointer' : 'default',
                                    transition: 'opacity 0.15s ease',
                                    '&:hover': (!isMinimized && partnerId) ? { opacity: 0.85 } : {}
                                }}
                            >
                                {initial}
                            </Avatar>
                        </Badge>

                        <Box
                            sx={{ minWidth: 0, cursor: (!isMinimized && partnerId) ? 'pointer' : 'default' }}
                            onClick={(e) => {
                                if (!isMinimized && partnerId) {
                                    e.stopPropagation();
                                    window.open(`/profile/${partnerId}`, '_blank');
                                }
                            }}
                        >
                            <Typography
                                variant="subtitle2"
                                noWrap
                                sx={{
                                    lineHeight: 1.25,
                                    '&:hover': (!isMinimized && partnerId) ? { textDecoration: 'underline' } : {}
                                }}
                            >
                                {partnerName}
                            </Typography>
                            {!isMinimized && (
                                <Typography
                                    variant="caption"
                                    sx={{
                                        color: !partnerId ? 'text.secondary' : (isOnline ? 'success.main' : 'text.secondary'),
                                        display: 'block',
                                        lineHeight: 1.15
                                    }}
                                >
                                    {!partnerId ? 'Choose a player' : (isOnline ? 'Active now' : 'Offline')}
                                </Typography>
                            )}
                        </Box>
                    </Box>

                    {/* Header Controls */}
                    <Box
                        sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {!isMinimized && recentConversations.length > 1 && onSwitchConversation && (
                            <Tooltip title="Switch Conversation">
                                <IconButton
                                    size="small"
                                    aria-label="Switch conversation partner"
                                    onClick={(e) => setConversationsMenuAnchor(e.currentTarget)}
                                    sx={{ color: 'text.secondary', p: 0.5 }}
                                >
                                    <PeopleAltIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        )}

                        <Tooltip title={isMinimized ? 'Restore' : 'Minimize'}>
                            <IconButton
                                size="small"
                                aria-label="Minimize chat window"
                                onClick={() => onMinimize?.(partnerId)}
                                sx={{ color: 'text.secondary', p: 0.5 }}
                            >
                                {isMinimized ? <AddIcon fontSize="small" /> : <RemoveIcon fontSize="small" />}
                            </IconButton>
                        </Tooltip>

                        <Tooltip title="Close">
                            <IconButton
                                size="small"
                                aria-label="Close chat window"
                                onClick={() => onClose?.(partnerId)}
                                sx={{ color: 'text.secondary', p: 0.5 }}
                            >
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    </Box>
                </Box>

                {/* SWITCH CONVERSATION MENU */}
                {recentConversations.length > 1 && (
                    <Menu
                        anchorEl={conversationsMenuAnchor}
                        open={Boolean(conversationsMenuAnchor)}
                        onClose={() => setConversationsMenuAnchor(null)}
                        slotProps={{ paper: { sx: { width: 260, maxHeight: 300 } } }}
                    >
                        <Typography variant="overline" sx={{ px: 2, py: 0.5, display: 'block', color: 'text.secondary' }}>
                            Recent Chats
                        </Typography>
                        {recentConversations.map((c, i) => {
                            const p = getPartnerFromConv(c);
                            const pId = p._id || p.id;
                            const isSelected = partnerId === String(pId);
                            return (
                                <MenuItem
                                    key={pId || i}
                                    selected={isSelected}
                                    onClick={() => {
                                        onSwitchConversation?.({
                                            _id: pId,
                                            name: p.name || p.username || 'Player',
                                            avatarUrl: p.avatarUrl || p.profilePic || ''
                                        });
                                        setConversationsMenuAnchor(null);
                                    }}
                                >
                                    <ListItemAvatar sx={{ minWidth: 40 }}>
                                        <Avatar src={p.avatarUrl || p.profilePic} sx={{ width: 28, height: 28, fontSize: '0.75rem' }}>
                                            {p.name ? p.name.charAt(0) : 'U'}
                                        </Avatar>
                                    </ListItemAvatar>
                                    <ListItemText
                                        primary={p.name || 'Player'}
                                        slotProps={{ primary: { variant: 'body2', sx: { fontWeight: isSelected ? 700 : 500 } } }}
                                    />
                                </MenuItem>
                            );
                        })}
                    </Menu>
                )}

                {/* EXPANDED BODY & FOOTER */}
                {!isMinimized && (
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
                            ) : !partnerId ? (
                                <Box sx={{ p: 0.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
                                    <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mb: 0.5 }}>
                                        Select a badminton partner to start chatting
                                    </Typography>
                                    {(communityMembers.length > 0 ? communityMembers : [
                                        { _id: '65f01a1b2c3d4e5f6a7b8c91', name: 'Alex Chen', role: 'Advanced Singles' },
                                        { _id: '65f01a1b2c3d4e5f6a7b8c92', name: 'David Kim', role: 'Intermediate Doubles' }
                                    ]).map((m) => (
                                        <Box
                                            key={m._id || m.id}
                                            onClick={() => onSelectCommunityMember?.(m)}
                                            sx={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                p: 1,
                                                borderRadius: 1,
                                                bgcolor: 'background.paper',
                                                border: '1px solid',
                                                borderColor: 'divider',
                                                cursor: 'pointer',
                                                transition: 'background-color 0.15s ease',
                                                '&:hover': { bgcolor: 'action.hover' }
                                            }}
                                        >
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
                                                <Avatar src={m.profilePic || m.avatarUrl} sx={{ width: 32, height: 32, fontSize: '0.8rem' }}>
                                                    {m.name ? m.name.charAt(0) : 'U'}
                                                </Avatar>
                                                <Box sx={{ minWidth: 0 }}>
                                                    <Typography variant="subtitle2" noWrap>
                                                        {m.name}
                                                    </Typography>
                                                    <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                                                        {m.skillLevel || m.role || 'Member'}
                                                    </Typography>
                                                </Box>
                                            </Box>
                                            <Button
                                                size="small"
                                                variant="outlined"
                                                aria-label={`Chat with ${m.name}`}
                                                sx={{ flexShrink: 0 }}
                                            >
                                                Chat
                                            </Button>
                                        </Box>
                                    ))}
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

                                    return (
                                        <Box
                                            key={m._id || m.id || idx}
                                            sx={{
                                                display: 'flex',
                                                alignItems: 'flex-end',
                                                gap: 0.75,
                                                maxWidth: '85%',
                                                alignSelf: isSelf ? 'flex-end' : 'flex-start'
                                            }}
                                        >
                                            {!isSelf && (
                                                <Avatar
                                                    src={avatarUrl}
                                                    alt={partnerName}
                                                    sx={{
                                                        width: 24,
                                                        height: 24,
                                                        fontSize: '0.65rem',
                                                        bgcolor: 'primary.main',
                                                        color: 'primary.contrastText',
                                                        mb: 0.25,
                                                        flexShrink: 0
                                                    }}
                                                >
                                                    {initial}
                                                </Avatar>
                                            )}
                                            <Tooltip
                                                title={m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                                placement={isSelf ? 'left' : 'right'}
                                            >
                                                {isThumbsUp ? (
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
                                                            fontSize: '0.875rem',
                                                            lineHeight: 1.45,
                                                            wordBreak: 'break-word',
                                                        }}
                                                    >
                                                        {m.content}
                                                    </Box>
                                                )}
                                            </Tooltip>
                                        </Box>
                                    );
                                })
                            )}
                            <div ref={messagesEndRef} />
                        </Box>

                        {/* MESSAGE INPUT COMPOSER */}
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
                            <Tooltip title="Attach photo or file">
                                <span>
                                    <IconButton
                                        size="small"
                                        aria-label="Attach file"
                                        onClick={() => fileInputRef.current?.click()}
                                        disabled={!partnerId}
                                        sx={{
                                            color: 'primary.main',
                                            width: 36,
                                            height: 36,
                                            '&:hover': { bgcolor: 'action.hover' }
                                        }}
                                    >
                                        <AddCircleOutlineRoundedIcon fontSize="small" />
                                    </IconButton>
                                </span>
                            </Tooltip>
                            <input
                                type="file"
                                ref={fileInputRef}
                                style={{ display: 'none' }}
                                onChange={handleFileSelect}
                            />

                            <OutlinedInput
                                inputRef={inputRef}
                                placeholder="Aa"
                                size="small"
                                fullWidth
                                value={inputMessage}
                                onChange={(e) => setInputMessage(e.target.value)}
                                onFocus={() => {
                                    scrollToBottom();
                                    setTimeout(scrollToBottom, 150);
                                }}
                                disabled={!partnerId}
                                inputProps={{ 'aria-label': 'Type a message' }}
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
                                        width: 36,
                                        height: 36,
                                        bgcolor: 'primary.main',
                                        color: 'primary.contrastText',
                                        flexShrink: 0,
                                        '&:hover': {
                                            bgcolor: 'primary.dark'
                                        }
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
                                                width: 36,
                                                height: 36,
                                                color: 'primary.main',
                                                flexShrink: 0,
                                                '&:hover': {
                                                    bgcolor: 'action.hover',
                                                }
                                            }}
                                        >
                                            <ThumbUpOutlinedIcon fontSize="small" />
                                        </IconButton>
                                    </span>
                                </Tooltip>
                            )}
                        </Box>
                    </>
                )}
            </Box>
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
    onMinimize: PropTypes.func,
    onClose: PropTypes.func,
    communityMembers: PropTypes.arrayOf(PropTypes.object),
    onSelectCommunityMember: PropTypes.func,
    recentConversations: PropTypes.arrayOf(PropTypes.object),
    onSwitchConversation: PropTypes.func
};
