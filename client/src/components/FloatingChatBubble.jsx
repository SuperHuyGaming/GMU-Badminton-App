import PropTypes from 'prop-types';
import { useId } from 'react';
import { Box, Avatar, Badge, Tooltip, IconButton, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { formatMessagePreview } from './messages/messageUtils';

const visuallyHidden = {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clip: 'rect(0 0 0 0)',
    whiteSpace: 'nowrap',
};

// A minimized chat: the person's photo as a round bubble on the right edge. Hover or focus
// shows their name and last message, plus a small x to remove the bubble completely.
export default function FloatingChatBubble({
    bubble,
    preview = '',
    isOnline = false,
    onClick,
    onOpen,
    onDismiss
}) {
    const descriptionId = useId();
    if (!bubble) return null;

    const bubbleId = String(bubble._id || bubble.id || '');
    const bubbleName = bubble.name || bubble.username || 'Badminton Player';
    const avatarUrl = bubble.avatarUrl || bubble.profilePic || '';
    const initial = bubbleName ? bubbleName.charAt(0).toUpperCase() : 'P';
    const unreadCount = Number(bubble.unreadCount) || 0;
    const handleOpen = onClick || onOpen;
    const rawPreview = preview || bubble.preview || '';
    const shownPreview = rawPreview ? formatMessagePreview(rawPreview) : '';

    const card = (
        <Box sx={{ py: 0.25, maxWidth: 220 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>{bubbleName}</Typography>
            {shownPreview ? (
                <Typography variant="caption" sx={{ display: 'block', opacity: 0.9 }} noWrap>
                    {shownPreview}
                </Typography>
            ) : null}
        </Box>
    );

    return (
        <Box
            sx={{
                position: 'relative',
                '& .bubble-dismiss': { opacity: 0, transform: 'scale(0.8)' },
                '&:hover .bubble-dismiss, &:focus-within .bubble-dismiss': { opacity: 1, transform: 'scale(1)' },
            }}
        >
            <Tooltip title={card} placement="left" arrow>
                <Box
                    data-testid={`floating-chat-bubble-${bubbleId}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Chat with ${bubbleName}`}
                    aria-describedby={descriptionId}
                    onClick={() => handleOpen?.(bubbleId)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpen?.(bubbleId);
                        }
                    }}
                    sx={{
                        position: 'relative',
                        cursor: 'pointer',
                        borderRadius: '50%',
                        outline: 'none',
                        transition: 'transform 0.15s ease',
                        '&:hover': { transform: 'translateY(-2px)' },
                        '&:active': { transform: 'scale(0.95)' },
                        '&:focus-visible': {
                            outline: '2px solid',
                            outlineColor: 'primary.main',
                            outlineOffset: 2
                        }
                    }}
                >
                    <Box component="span" id={descriptionId} sx={visuallyHidden}>
                        {shownPreview ? `${bubbleName}: ${shownPreview}` : bubbleName}
                    </Box>
                    <Badge
                        badgeContent={unreadCount}
                        max={9}
                        color="error"
                        overlap="circular"
                        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
                        sx={{
                            '& .MuiBadge-badge': {
                                pointerEvents: 'none',
                                fontWeight: 700,
                                fontSize: '0.72rem'
                            }
                        }}
                    >
                        <Badge
                            color="success"
                            variant="dot"
                            invisible={!isOnline}
                            overlap="circular"
                            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                            sx={{ '& .MuiBadge-dot': { width: 12, height: 12, borderRadius: '50%', border: '2px solid', borderColor: 'background.paper' } }}
                        >
                            <Avatar
                                src={avatarUrl}
                                alt=""
                                sx={{
                                    width: 56,
                                    height: 56,
                                    bgcolor: 'primary.main',
                                    color: 'primary.contrastText',
                                    fontWeight: 700,
                                    boxShadow: 4
                                }}
                            >
                                {initial}
                            </Avatar>
                        </Badge>
                    </Badge>
                </Box>
            </Tooltip>

            <IconButton
                className="bubble-dismiss"
                data-testid={`dismiss-chat-bubble-${bubbleId}`}
                aria-label={`Remove chat with ${bubbleName}`}
                onClick={(e) => {
                    e.stopPropagation();
                    onDismiss?.(bubbleId);
                }}
                size="small"
                sx={{
                    position: 'absolute',
                    top: -6,
                    right: -6,
                    width: 24,
                    height: 24,
                    bgcolor: 'background.paper',
                    color: 'text.secondary',
                    border: '1px solid',
                    borderColor: 'divider',
                    boxShadow: 2,
                    transition: 'opacity 0.15s ease, transform 0.15s ease, background-color 0.15s ease',
                    zIndex: 2,
                    '&:hover': { bgcolor: 'action.hover', color: 'text.primary' },
                    '&:active': { transform: 'scale(0.9)' }
                }}
            >
                <CloseIcon sx={{ fontSize: 14 }} />
            </IconButton>
        </Box>
    );
}

FloatingChatBubble.propTypes = {
    bubble: PropTypes.shape({
        _id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        name: PropTypes.string,
        username: PropTypes.string,
        avatarUrl: PropTypes.string,
        profilePic: PropTypes.string,
        unreadCount: PropTypes.number,
        preview: PropTypes.string
    }).isRequired,
    preview: PropTypes.string,
    isOnline: PropTypes.bool,
    onClick: PropTypes.func,
    onOpen: PropTypes.func,
    onDismiss: PropTypes.func.isRequired
};
