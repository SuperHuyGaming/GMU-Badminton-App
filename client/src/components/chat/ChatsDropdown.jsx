import PropTypes from 'prop-types';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Avatar, Badge, Box, Button, Chip, CircularProgress, IconButton, InputAdornment, ListItemButton,
    Popover, TextField, Tooltip, Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import apiFetch from '../../utils/api';
import socket from '../../utils/socket';
import { idOf } from '../../utils/chatState';
import { getOptimizedAvatar } from '../../utils/image';
import { formatShortAgo, getPartner, previewText } from './chatFormat';
import { openChatWindow, openGroupWindow, openNewMessageWindow } from './chatEvents';
import useGroups from '../messages/useGroups';
import { toInboxItems } from '../messages/inbox';
import GroupRow from '../messages/GroupRow';

const toPerson = (conversation) => {
    const p = getPartner(conversation);
    return {
        _id: String(idOf(p) || ''),
        name: p.name || p.username || 'Badminton Player',
        avatarUrl: p.avatarUrl || p.profilePic || '',
        ...(p.unavailable ? { unavailable: true } : {}),
    };
};

const ChatRow = memo(function ChatRow({ conversation, selfId, isOnline, onPick }) {
    const person = toPerson(conversation);
    const unread = (conversation.unreadCount || 0) > 0;
    const last = conversation.lastMessage;
    const when = formatShortAgo(last?.createdAt || last?.timestamp);

    return (
        <ListItemButton
            onClick={() => onPick(person)}
            aria-label={`Chat with ${person.name}`}
            sx={{
                gap: 1.5,
                px: 1.5,
                py: 1,
                minHeight: 64,
                borderRadius: 2,
                transition: 'background-color 0.15s ease, transform 0.1s ease',
                '&:active': { transform: 'scale(0.99)' },
                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
            }}
        >
            <Badge
                variant="dot"
                color="success"
                overlap="circular"
                invisible={!isOnline}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                slotProps={{ badge: { 'aria-label': isOnline ? 'Online' : undefined, role: isOnline ? 'img' : undefined } }}
                sx={{ '& .MuiBadge-dot': { width: 12, height: 12, borderRadius: '50%', border: '2px solid', borderColor: 'background.paper' } }}
            >
                <Avatar
                    src={getOptimizedAvatar(person.avatarUrl, 56)}
                    alt=""
                    sx={{ width: 48, height: 48, bgcolor: 'primary.main', color: 'primary.contrastText', fontWeight: 700 }}
                >
                    {person.name.charAt(0).toUpperCase()}
                </Avatar>
            </Badge>
            <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" noWrap sx={{ fontWeight: unread ? 700 : 600, color: 'text.primary' }}>
                    {person.name}
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.5, color: unread ? 'text.primary' : 'text.secondary', minWidth: 0 }}>
                    <Typography variant="caption" noWrap sx={{ fontWeight: unread ? 700 : 400, minWidth: 0 }}>
                        {previewText(conversation, selfId)}
                    </Typography>
                    {when ? (
                        <Typography variant="caption" sx={{ flexShrink: 0, fontWeight: unread ? 700 : 400 }}>
                            {`· ${when}`}
                        </Typography>
                    ) : null}
                </Box>
            </Box>
            {unread ? (
                <Box
                    aria-label="Unread"
                    role="img"
                    sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: 'primary.main', flexShrink: 0 }}
                />
            ) : null}
        </ListItemButton>
    );
});

ChatRow.propTypes = {
    conversation: PropTypes.object.isRequired,
    selfId: PropTypes.string,
    isOnline: PropTypes.bool,
    onPick: PropTypes.func.isRequired,
};

/**
 * The "Chats" list under the top-bar message icon. Picking someone opens a small docked chat
 * window for that one person; the page underneath stays where it is.
 */
// `groups`: the top bar's already-loaded list; without it the dropdown loads its own while open.
export default function ChatsDropdown({ id, anchorEl, open, onClose, currentUserId, groups: groupsProp }) {
    const navigate = useNavigate();
    const [conversations, setConversations] = useState([]);
    const [loading, setLoading] = useState(false);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [onlineIds, setOnlineIds] = useState(() => new Set());
    const deferredQuery = useDeferredValue(query);

    const selfId = currentUserId ? String(currentUserId) : '';
    const openRef = useRef(open);
    useEffect(() => {
        openRef.current = open;
    }, [open]);

    const load = useCallback(async () => {
        if (!selfId) return;
        setLoading(true);
        try {
            const res = await apiFetch(`/api/messages/recent/${selfId}`);
            if (res?.ok) {
                const data = await res.json();
                setConversations(Array.isArray(data) ? data : []);
            }
        } catch (err) {
            console.warn('[ChatsDropdown] Failed to load chats:', err?.message);
        } finally {
            setLoading(false);
        }
    }, [selfId]);

    const own = useGroups(selfId, { enabled: Boolean(open) && !groupsProp });
    const groups = groupsProp || own.groups;

    // Fresh list every time it opens.
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when the list opens
        if (open) load();
    }, [open, load]);

    // Socket listeners once: online dots, and a refresh when a message arrives while the list is open.
    useEffect(() => {
        if (!socket) return undefined;
        const handleOnline = (users) => {
            if (Array.isArray(users)) setOnlineIds(new Set(users.map((u) => String(typeof u === 'string' ? u : idOf(u)))));
        };
        const handleMessage = () => {
            if (openRef.current) load();
        };
        socket.on('onlineUsersUpdate', handleOnline);
        socket.on('privateMessage', handleMessage);
        return () => {
            socket.off('onlineUsersUpdate', handleOnline);
            socket.off('privateMessage', handleMessage);
        };
    }, [load]);

    const visible = useMemo(() => {
        const q = deferredQuery.trim().toLowerCase();
        return conversations.filter((c) => {
            if (filter === 'unread' && !(c.unreadCount > 0)) return false;
            if (!q) return true;
            return (getPartner(c).name || '').toLowerCase().includes(q);
        });
    }, [conversations, deferredQuery, filter]);

    // Groups mixed in with the one-to-one chats, newest first.
    const rows = useMemo(() => {
        const q = deferredQuery.trim().toLowerCase();
        const groupRows = toInboxItems({ directChats: [], groups, selfId })
            .filter((g) => (filter !== 'unread' || g.unread > 0) && (!q || g.title.toLowerCase().includes(q)))
            .map((g) => ({ kind: 'group', key: g.key, at: new Date(g.lastAt || 0).getTime(), item: g }));
        const chatRows = visible.map((c) => {
            const last = c.lastMessage;
            return { kind: 'direct', key: String(idOf(getPartner(c)) || last?._id), at: new Date(last?.createdAt || last?.timestamp || 0).getTime(), conversation: c };
        });
        return [...groupRows, ...chatRows].sort((a, b) => b.at - a.at);
    }, [groups, selfId, visible, deferredQuery, filter]);

    const pickGroup = useCallback((groupId) => {
        const group = groups.find((g) => String(g._id) === String(groupId));
        openGroupWindow({ _id: groupId, name: group ? toInboxItems({ directChats: [], groups: [group], selfId })[0]?.title : 'Group chat' });
        onClose();
    }, [groups, selfId, onClose]);

    const handlePick = useCallback((person) => {
        if (!person._id) return;
        openChatWindow(person);
        onClose();
    }, [onClose]);

    const goToMessages = () => {
        onClose();
        navigate('/messages');
    };

    const startNewMessage = () => {
        openNewMessageWindow();
        onClose();
    };

    let emptyText = '';
    if (!loading && rows.length === 0) {
        if (deferredQuery.trim()) emptyText = 'No chats match that name.';
        else if (filter === 'unread') emptyText = 'No unread chats.';
        else emptyText = 'No chats yet. Start one with the pencil.';
    }

    return (
        <Popover
            id={id}
            open={Boolean(open && anchorEl)}
            anchorEl={anchorEl}
            onClose={onClose}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{
                paper: {
                    'aria-label': 'Chats',
                    sx: {
                        width: 360,
                        maxWidth: 'calc(100vw - 24px)',
                        maxHeight: 'min(640px, calc(100vh - 96px))',
                        display: 'flex',
                        flexDirection: 'column',
                        borderRadius: 3,
                        mt: 1,
                    },
                },
            }}
        >
            <Box sx={{ px: 2, pt: 2, pb: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                    <Typography component="h2" variant="h6" sx={{ fontWeight: 700 }}>
                        Chats
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 0.5 }}>
                        <Tooltip title="Open Messages">
                            <IconButton
                                aria-label="Open Messages"
                                onClick={goToMessages}
                                sx={{
                                    width: 44,
                                    height: 44,
                                    transition: 'background-color 0.15s ease, transform 0.15s ease',
                                    '&:hover': { transform: 'translateY(-2px)' },
                                    '&:active': { transform: 'scale(0.95)' },
                                    '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                                }}
                            >
                                <OpenInFullIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="New message">
                            <IconButton
                                aria-label="New message"
                                onClick={startNewMessage}
                                sx={{
                                    width: 44,
                                    height: 44,
                                    transition: 'background-color 0.15s ease, transform 0.15s ease',
                                    '&:hover': { transform: 'translateY(-2px)' },
                                    '&:active': { transform: 'scale(0.95)' },
                                    '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                                }}
                            >
                                <EditOutlinedIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    </Box>
                </Box>
                <TextField
                    fullWidth
                    size="small"
                    placeholder="Search chats"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    slotProps={{
                        htmlInput: { 'aria-label': 'Search chats' },
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon fontSize="small" />
                                </InputAdornment>
                            ),
                            sx: { borderRadius: 5, minHeight: 44 },
                        },
                    }}
                />
                <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
                    <Chip
                        label="All"
                        clickable
                        aria-pressed={filter === 'all'}
                        color={filter === 'all' ? 'primary' : 'default'}
                        variant={filter === 'all' ? 'filled' : 'outlined'}
                        onClick={() => setFilter('all')}
                        sx={{
                            minHeight: 44,
                            borderRadius: 5,
                            px: 0.75,
                            fontWeight: 600,
                            transition: 'transform 0.12s ease',
                            '&:active': { transform: 'scale(0.96)' },
                            '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                        }}
                    />
                    <Chip
                        label="Unread"
                        clickable
                        aria-pressed={filter === 'unread'}
                        color={filter === 'unread' ? 'primary' : 'default'}
                        variant={filter === 'unread' ? 'filled' : 'outlined'}
                        onClick={() => setFilter('unread')}
                        sx={{
                            minHeight: 44,
                            borderRadius: 5,
                            px: 0.75,
                            fontWeight: 600,
                            transition: 'transform 0.12s ease',
                            '&:active': { transform: 'scale(0.96)' },
                            '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                        }}
                    />
                </Box>
            </Box>

            <Box sx={{ flex: 1, overflowY: 'auto', px: 1, pb: 1, minHeight: 120 }}>
                {loading && rows.length === 0 ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                        <CircularProgress size={24} aria-label="Loading chats" />
                    </Box>
                ) : emptyText ? (
                    <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 4, px: 2 }}>
                        {emptyText}
                    </Typography>
                ) : (
                    rows.map((row) => {
                        if (row.kind === 'group') return <GroupRow key={row.key} item={row.item} onSelect={pickGroup} />;
                        const c = row.conversation;
                        const id = String(idOf(getPartner(c)) || '');
                        return (
                            <ChatRow
                                key={id || c.lastMessage?._id}
                                conversation={c}
                                selfId={selfId}
                                isOnline={onlineIds.has(id)}
                                onPick={handlePick}
                            />
                        );
                    })
                )}
            </Box>

            <Box sx={{ borderTop: '1px solid', borderColor: 'divider', p: 1, textAlign: 'center' }}>
                <Button fullWidth onClick={goToMessages} sx={{ minHeight: 44, fontWeight: 600 }}>
                    See all in Messages
                </Button>
            </Box>
        </Popover>
    );
}

ChatsDropdown.propTypes = {
    id: PropTypes.string,
    anchorEl: PropTypes.object,
    open: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    currentUserId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};
