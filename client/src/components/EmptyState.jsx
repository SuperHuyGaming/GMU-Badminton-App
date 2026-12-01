// client/src/components/EmptyState.jsx
// One empty-state pattern for every screen: icon, title, one line of help, up to two actions.
import PropTypes from 'prop-types';
import { Box, Typography, Button, Stack } from '@mui/material';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined';
import SearchOffOutlinedIcon from '@mui/icons-material/SearchOffOutlined';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import ChatBubbleOutlineOutlinedIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';

const presets = {
    'no-players': {
        Icon: GroupOutlinedIcon,
        label: 'No players',
        title: 'No players found',
        description: 'Try a different skill level or search term.',
    },
    'no-tournaments': {
        Icon: EmojiEventsOutlinedIcon,
        label: 'No tournaments',
        title: 'No tournaments match these filters',
        description: 'Clear a filter, or check back when new events are posted.',
    },
    'no-buddies': {
        Icon: PersonAddAltOutlinedIcon,
        label: 'No friends',
        title: 'No friends yet',
        description: 'Add players at your level to see them here and message them.',
    },
    'no-results': {
        Icon: SearchOffOutlinedIcon,
        label: 'No results',
        title: 'No results',
        description: 'Check the spelling or try a broader search.',
    },
    'no-posts': {
        Icon: ArticleOutlinedIcon,
        label: 'No posts',
        title: 'No posts yet',
        description: 'Posts from the club will show up here.',
    },
    'no-messages': {
        Icon: ChatBubbleOutlineOutlinedIcon,
        label: 'No messages',
        title: 'No messages yet',
        description: 'Pick a conversation, or start one from the Players page.',
    },
};

// Older call sites pass these names.
const typeAliasMap = {
    'court-empty': 'no-players',
    'players': 'no-players',
    'matches': 'no-players',
    'no-events': 'no-tournaments',
    'tournaments': 'no-tournaments',
    'events': 'no-tournaments',
    'find-partners': 'no-buddies',
    'friends': 'no-buddies',
    'buddies': 'no-buddies',
    'generic': 'no-results',
    'search': 'no-results',
    'marketplace': 'no-results',
    'default': 'no-results',
    'posts': 'no-posts',
    'messages': 'no-messages',
};

export default function EmptyState({
    type = 'no-results',
    title,
    description,
    subtitle, // alias for description
    actionLabel,
    onAction,
    actionIcon,
    secondaryActionLabel,
    onSecondaryAction,
    secondaryActionIcon,
    compact = false,
    maxWidth = 440,
    icon,
    bordered = true,
    sx = {},
    children,
}) {
    const resolvedKey = typeAliasMap[type] || type;
    const config = presets[resolvedKey] || presets['no-results'];
    const Icon = config.Icon;

    const displayTitle = title ?? config.title;
    const displayDescription = description ?? subtitle ?? config.description;
    const hasActions = Boolean((actionLabel && onAction) || (secondaryActionLabel && onSecondaryAction) || children);

    return (
        <Box
            data-testid="empty-state"
            sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                py: compact ? 3 : 6,
                px: compact ? 2 : 3,
                borderRadius: 1.5,
                bgcolor: bordered ? 'background.paper' : 'transparent',
                border: bordered ? 1 : 0,
                borderColor: 'divider',
                width: '100%',
                ...sx,
            }}
        >
            <Box
                role="img"
                aria-label={config.label}
                sx={{
                    width: compact ? 40 : 48,
                    height: compact ? 40 : 48,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    bgcolor: 'action.selected',
                    color: 'primary.main',
                    mb: compact ? 1.5 : 2,
                }}
            >
                {icon || <Icon fontSize={compact ? 'small' : 'medium'} />}
            </Box>

            {displayTitle && (
                <Typography variant={compact ? 'subtitle2' : 'h6'} component="p" sx={{ color: 'text.primary', maxWidth }}>
                    {displayTitle}
                </Typography>
            )}

            {displayDescription && (
                <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5, maxWidth }}>
                    {displayDescription}
                </Typography>
            )}

            {hasActions && (
                <Stack direction="row" spacing={1} useFlexGap sx={{ mt: compact ? 2 : 2.5, flexWrap: 'wrap', justifyContent: 'center' }}>
                    {actionLabel && onAction && (
                        <Button variant="contained" size={compact ? 'small' : 'medium'} onClick={onAction} startIcon={actionIcon}>
                            {actionLabel}
                        </Button>
                    )}
                    {secondaryActionLabel && onSecondaryAction && (
                        <Button variant="outlined" size={compact ? 'small' : 'medium'} onClick={onSecondaryAction} startIcon={secondaryActionIcon}>
                            {secondaryActionLabel}
                        </Button>
                    )}
                    {children}
                </Stack>
            )}
        </Box>
    );
}

EmptyState.propTypes = {
    type: PropTypes.string,
    title: PropTypes.node,
    description: PropTypes.node,
    subtitle: PropTypes.node,
    actionLabel: PropTypes.string,
    onAction: PropTypes.func,
    actionIcon: PropTypes.node,
    secondaryActionLabel: PropTypes.string,
    onSecondaryAction: PropTypes.func,
    secondaryActionIcon: PropTypes.node,
    compact: PropTypes.bool,
    maxWidth: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    icon: PropTypes.node,
    bordered: PropTypes.bool,
    sx: PropTypes.object,
    children: PropTypes.node,
};
