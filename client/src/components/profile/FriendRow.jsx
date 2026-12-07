import { memo, useState } from 'react';
import PropTypes from 'prop-types';
import { Link as RouterLink } from 'react-router-dom';
import { Avatar, Box, IconButton, Link, ListItemIcon, Menu, MenuItem, Typography } from '@mui/material';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import PersonOutlineIcon from '@mui/icons-material/PersonOutlined';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import PersonRemoveOutlinedIcon from '@mui/icons-material/PersonRemoveOutlined';
import { getOptimizedAvatar } from '../../utils/image';
import FriendActionButton from '../FriendActionButton';

const profilePath = (person) => `/profile/${person._id}`;

// "N mutual friends" only when there are some; otherwise nothing under the name.
const secondLine = (person) => {
    const mutual = Number(person.mutualFriendsCount ?? person.mutualCount) || 0;
    return mutual > 0 ? `${mutual} mutual ${mutual === 1 ? 'friend' : 'friends'}` : '';
};

const focusRing = {
    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
};

// Comfortable thumb targets and room between neighbouring controls wherever Add friend appears.
const addFriendSx = { minHeight: 44, px: 2 };

/** The "..." menu on your own friends list: View profile, Message (small chat window), Unfriend. */
export function FriendRowMenu({ person, onUnfriend }) {
    const [anchorEl, setAnchorEl] = useState(null);
    const close = () => setAnchorEl(null);

    const openChat = () => {
        close();
        window.dispatchEvent(
            new CustomEvent('openChatWithUser', {
                detail: { _id: person._id, name: person.name, avatarUrl: person.profilePic || '' },
            })
        );
    };

    const askUnfriend = () => {
        close();
        onUnfriend(person);
    };

    return (
        <>
            <IconButton
                aria-label={`More options for ${person.name}`}
                aria-haspopup="menu"
                aria-expanded={anchorEl ? 'true' : undefined}
                onClick={(e) => setAnchorEl(e.currentTarget)}
                sx={{
                    width: 44,
                    height: 44,
                    bgcolor: 'action.hover',
                    transition: 'transform 0.1s ease, background-color 0.2s ease',
                    '&:hover': { bgcolor: 'action.selected' },
                    '&:active': { transform: 'scale(0.94)' },
                    ...focusRing,
                }}
            >
                <MoreHorizIcon />
            </IconButton>
            <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={close}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                slotProps={{ paper: { sx: { borderRadius: '12px', minWidth: 200, mt: 0.5 } } }}
            >
                <MenuItem component={RouterLink} to={profilePath(person)} onClick={close} sx={{ minHeight: 44, ...focusRing }}>
                    <ListItemIcon><PersonOutlineIcon fontSize="small" /></ListItemIcon>
                    View profile
                </MenuItem>
                <MenuItem onClick={openChat} sx={{ minHeight: 44, ...focusRing }}>
                    <ListItemIcon><ChatBubbleOutlineIcon fontSize="small" /></ListItemIcon>
                    Message
                </MenuItem>
                <MenuItem onClick={askUnfriend} sx={{ minHeight: 44, color: 'error.main', ...focusRing }}>
                    <ListItemIcon sx={{ color: 'inherit' }}><PersonRemoveOutlinedIcon fontSize="small" /></ListItemIcon>
                    Unfriend
                </MenuItem>
            </Menu>
        </>
    );
}

const personPropType = PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string,
    profilePic: PropTypes.string,
    skillLevel: PropTypes.string,
    mutualFriendsCount: PropTypes.number,
    mutualCount: PropTypes.number,
});

FriendRowMenu.propTypes = {
    person: personPropType.isRequired,
    onUnfriend: PropTypes.func.isRequired,
};

/**
 * One person in a friends list: a large round photo and the name both open their profile, mutual
 * friends under the name when there are any, and an action spot on the right (the "..." menu or Add friend).
 */
function FriendRow({ person, action, actionMode, friendshipStatus, onUnfriend }) {
    const detail = secondLine(person);

    let resolvedAction = action ?? null;
    if (resolvedAction === null && actionMode === 'menu' && onUnfriend) {
        resolvedAction = <FriendRowMenu person={person} onUnfriend={onUnfriend} />;
    } else if (resolvedAction === null && actionMode === 'friend-button') {
        resolvedAction = (
            <FriendActionButton
                targetUserId={person._id}
                targetUserName={person.name}
                initialStatus={friendshipStatus || 'none'}
                sx={addFriendSx}
            />
        );
    }

    return (
        <Box
            data-testid={`friend-row-${person._id}`}
            sx={{
                display: 'flex',
                alignItems: 'center',
                gap: { xs: 1.5, sm: 2 },
                p: { xs: 1.5, sm: 2 },
                borderRadius: '12px',
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                minWidth: 0,
                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                '& .friend-row-photo img': { transition: 'transform 0.3s ease' },
                '& .friend-row-name': { transition: 'color 0.15s ease' },
                '@media (hover: hover)': {
                    '&:hover': {
                        transform: 'translateY(-2px)',
                        boxShadow: 2,
                        '& .friend-row-photo img': { transform: 'scale(1.02)' },
                        '& .friend-row-name': { color: 'primary.main' },
                    },
                },
                '@media (prefers-reduced-motion: reduce)': {
                    transition: 'none',
                    '& .friend-row-photo img': { transition: 'none' },
                    '&:hover': {
                        transform: 'none',
                        '& .friend-row-photo img': { transform: 'none' },
                    },
                },
            }}
        >
            <Box
                component={RouterLink}
                to={profilePath(person)}
                aria-label={`${person.name}'s profile photo`}
                className="friend-row-photo"
                sx={{ textDecoration: 'none', color: 'inherit', flexShrink: 0, display: 'block', borderRadius: '50%', overflow: 'hidden', lineHeight: 0, ...focusRing }}
            >
                <Avatar
                    src={getOptimizedAvatar(person.profilePic)}
                    alt=""
                    sx={{ width: { xs: 56, sm: 88 }, height: { xs: 56, sm: 88 }, fontSize: { xs: 24, sm: 32 } }}
                >
                    {person.name?.charAt(0)?.toUpperCase()}
                </Avatar>
            </Box>

            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Link
                    component={RouterLink}
                    to={profilePath(person)}
                    underline="hover"
                    color="text.primary"
                    className="friend-row-name"
                    sx={{
                        fontWeight: 700,
                        fontSize: '1rem',
                        lineHeight: 1.35,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        wordBreak: 'break-word',
                        borderRadius: 0.5,
                        ...focusRing,
                    }}
                >
                    {person.name}
                </Link>
                {detail ? (
                    <Typography variant="body2" color="text.secondary" noWrap sx={{ mt: 0.25 }}>
                        {detail}
                    </Typography>
                ) : null}
            </Box>

            {resolvedAction ? <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', ml: 1 }}>{resolvedAction}</Box> : null}
        </Box>
    );
}

FriendRow.propTypes = {
    person: personPropType.isRequired,
    action: PropTypes.node,
    actionMode: PropTypes.oneOf(['menu', 'friend-button', 'none']),
    friendshipStatus: PropTypes.string,
    onUnfriend: PropTypes.func,
};

export default memo(FriendRow);
