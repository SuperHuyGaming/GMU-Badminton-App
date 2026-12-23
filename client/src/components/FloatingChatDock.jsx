import { useState, useEffect, useRef, useCallback, useMemo, useReducer } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, useTheme, useMediaQuery } from '@mui/material';
import { useAuth } from '../context/AuthContext';
import apiFetch from '../utils/api';
import socket from '../utils/socket';
import useReconnect from '../hooks/useReconnect';
import { CHAT_READ_EVENT, idOf, makeClientMessageId, mergeMessage, notifyChatRead } from '../utils/chatState';
import FloatingChatPopup from './FloatingChatPopup';
import FloatingChatBubble from './FloatingChatBubble';
import FloatingGroupWindow from './chat/FloatingGroupWindow';
import { groupWindowId } from './chat/chatEvents';
import { aboveBottomNav } from '../theme';
import { dockReducer, initialDockState } from './chat/dockReducer';
import { getPartner, previewText } from './chat/chatFormat';
import { formatMessagePreview, mergeServerAndLiveMessages } from './messages/messageUtils';
import { compressImage } from '../utils/imageUtils';
import { PHOTO_MAX_BYTES, PHOTO_TOO_BIG, PHOTO_TYPES } from './messages/photoRules';

// Small chat windows docked at the bottom right, opened from the top-bar Chats list (or any
// 'openChatWithUser' event). Minimize keeps a round bubble; close removes the chat.
export default function FloatingChatDock() {
    const { user } = useAuth();
    const currentUserId = user?._id || user?.id;
    const selfId = currentUserId ? String(currentUserId) : '';
    const navigate = useNavigate();

    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('md'));

    const [dock, dispatch] = useReducer(dockReducer, initialDockState);
    const [messagesByChat, setMessagesByChat] = useState({});
    const [loadingByChat, setLoadingByChat] = useState({});
    const [uploadingByChat, setUploadingByChat] = useState({});
    const [recentConversations, setRecentConversations] = useState([]);
    const [onlineUserIds, setOnlineUserIds] = useState(() => new Set());
    const [communityMembers, setCommunityMembers] = useState([]);

    // Live refs so socket listeners are bound once.
    const dockRef = useRef(dock);
    const isMobileRef = useRef(isMobile);
    const recentConversationsRef = useRef(recentConversations);
    useEffect(() => {
        dockRef.current = dock;
        isMobileRef.current = isMobile;
        recentConversationsRef.current = recentConversations;
    }, [dock, isMobile, recentConversations]);

    const fetchMessages = useCallback(async (recipientId) => {
        if (!selfId || !recipientId) return;
        setLoadingByChat(prev => ({ ...prev, [recipientId]: true }));
        try {
            const res = await apiFetch(`/api/messages/${selfId}/${recipientId}?page=1&limit=50`);
            if (res.ok) {
                const data = await res.json();
                const list = Array.isArray(data) ? data : (data.messages || []);
                setMessagesByChat(prev => ({
                    ...prev,
                    [recipientId]: mergeServerAndLiveMessages(list, [], prev[recipientId] || [], selfId)
                }));
                setRecentConversations(prev => prev.map(c =>
                    idOf(getPartner(c)) === String(recipientId) && c.unreadCount ? { ...c, unreadCount: 0 } : c
                ));
                dispatch({ type: 'clearUnread', id: recipientId });

                notifyChatRead(recipientId, { optimistic: true });
                Promise.resolve(apiFetch(`/api/messages/read/${selfId}/${recipientId}`, { method: 'PUT' }))
                    .then(() => notifyChatRead(recipientId))
                    .catch(() => {});
            }
        } catch (err) {
            console.warn('[FloatingChatDock] Failed to load messages:', err.message);
        } finally {
            setLoadingByChat(prev => ({ ...prev, [recipientId]: false }));
        }
    }, [selfId]);

    const fetchRecentConversations = useCallback(async () => {
        if (!selfId) return;
        try {
            const res = await apiFetch(`/api/messages/recent/${selfId}`);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data)) setRecentConversations(data);
            }
        } catch (err) {
            console.warn('[FloatingChatDock] Failed to load recent conversations:', err.message);
        }
    }, [selfId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (selfId) fetchRecentConversations();
    }, [selfId, fetchRecentConversations]);

    // Load a window's messages the first time it opens.
    useEffect(() => {
        dock.windows.forEach(w => {
            if (!w.isNewMessage && !w.isGroup && w._id && !messagesByChat[w._id] && !loadingByChat[w._id]) {
                fetchMessages(w._id);
            }
        });
    }, [dock.windows, messagesByChat, loadingByChat, fetchMessages]);

    // Messages sent while the connection was down never arrive live: load open windows again.
    // (Group windows do this themselves, in useGroupChat.)
    useReconnect(() => {
        dockRef.current.windows.forEach(w => {
            if (!w.isNewMessage && !w.isGroup && w._id) fetchMessages(w._id);
        });
    });

    const openChatWithUser = useCallback((target) => {
        const id = String(idOf(target) || '');
        if (!id || id === selfId) return;
        // Phones: a small window does not fit, so open the full conversation instead.
        if (isMobileRef.current) {
            navigate(`/messages?userId=${encodeURIComponent(id)}`);
            return;
        }
        const knownUnavailable = recentConversationsRef.current.some(
            c => idOf(getPartner(c)) === id && getPartner(c)?.unavailable
        );
        dispatch({
            type: 'open',
            user: {
                _id: id,
                name: target.name || target.username || 'Badminton Player',
                avatarUrl: target.avatarUrl || target.profilePic || '',
                ...(target.unavailable || knownUnavailable ? { unavailable: true } : {}),
            },
            now: Date.now(),
        });
    }, [selfId, navigate]);

    const openGroup = useCallback((target) => {
        const groupId = String(target?.groupId || idOf(target) || '');
        if (!groupId) return;
        // Phones: the group opens full screen on the Messages page.
        if (isMobileRef.current) {
            navigate(`/messages?group=${encodeURIComponent(groupId)}`);
            return;
        }
        dispatch({
            type: 'open',
            user: { _id: groupWindowId(groupId), name: target.name || 'Group chat', isGroup: true, groupId },
            now: Date.now(),
        });
    }, [navigate]);

    // 'openChatWithUser' (top-bar Chats list, hover cards, directory), 'openGroupChat' and 'openNewMessage' (pencil).
    useEffect(() => {
        const handleOpenChat = (e) => { if (e?.detail) openChatWithUser(e.detail); };
        const handleOpenGroup = (e) => { if (e?.detail) openGroup(e.detail); };
        const handleNewMessage = () => {
            if (isMobileRef.current) {
                navigate('/messages');
                return;
            }
            dispatch({ type: 'openComposer', now: Date.now() });
        };
        window.addEventListener('openChatWithUser', handleOpenChat);
        window.addEventListener('openGroupChat', handleOpenGroup);
        window.addEventListener('openNewMessage', handleNewMessage);
        return () => {
            window.removeEventListener('openChatWithUser', handleOpenChat);
            window.removeEventListener('openGroupChat', handleOpenGroup);
            window.removeEventListener('openNewMessage', handleNewMessage);
        };
    }, [openChatWithUser, openGroup, navigate]);

    // Groups in the dock: a minimized group's bubble counts new messages, and leaving or being
    // removed closes its window. (An open window shows messages itself, through GroupChat.)
    useEffect(() => {
        if (!selfId) return undefined;
        const handleGroupMessage = (msg) => {
            const id = groupWindowId(msg?.group);
            const bubble = dockRef.current.bubbles.find((b) => String(b._id) === id);
            const fromMe = String(idOf(msg?.sender) || '') === selfId || String(msg?.actor || '') === selfId;
            if (!bubble || fromMe) return;
            const first = (msg.sender?.name || '').trim().split(/\s+/)[0];
            const text = msg.kind === 'photo' ? 'Photo' : msg.content;
            dispatch({ type: 'incoming', partner: bubble, preview: first ? `${first}: ${text}` : text });
        };
        const handleGroupRemoved = ({ group } = {}) => {
            // An open window stays and says "You're no longer in this group"; a minimized bubble just goes.
            if (group) dispatch({ type: 'dismissBubble', id: groupWindowId(group) });
        };
        // Read in another tab or on another device.
        const handleGroupRead = ({ group, user } = {}) => {
            if (group && String(user) === selfId) dispatch({ type: 'clearUnread', id: groupWindowId(group) });
        };
        socket.on('groupRead', handleGroupRead);
        socket.on('groupMessage', handleGroupMessage);
        socket.on('groupRemoved', handleGroupRemoved);
        return () => {
            socket.off('groupRead', handleGroupRead);
            socket.off('groupMessage', handleGroupMessage);
            socket.off('groupRemoved', handleGroupRemoved);
        };
    }, [selfId]);

    // People to pick from in the New message window.
    const composerOpen = dock.windows.some(w => w.isNewMessage);
    useEffect(() => {
        if (!composerOpen || communityMembers.length > 0) return undefined;
        let cancelled = false;
        (async () => {
            try {
                const res = await apiFetch('/api/forum/members?limit=50');
                if (!cancelled && res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data?.users)) {
                        setCommunityMembers(data.users.filter(u => String(idOf(u)) !== selfId));
                    }
                }
            } catch (err) {
                console.warn('[FloatingChatDock] Failed to load people for a new message:', err.message);
            }
        })();
        return () => { cancelled = true; };
    }, [composerOpen, communityMembers.length, selfId]);

    // Read elsewhere (Messages page, another tab): clear counts here too.
    useEffect(() => {
        const handleChatRead = (e) => {
            const partnerId = e?.detail?.partnerId;
            if (!partnerId) return;
            setRecentConversations(prev => prev.map(c =>
                idOf(getPartner(c)) === partnerId && c.unreadCount ? { ...c, unreadCount: 0 } : c
            ));
            dispatch({ type: 'clearUnread', id: partnerId });
        };
        window.addEventListener(CHAT_READ_EVENT, handleChatRead);
        return () => window.removeEventListener(CHAT_READ_EVENT, handleChatRead);
    }, []);

    // Live messages and online dots.
    useEffect(() => {
        if (!socket || !selfId) return undefined;

        const handlePrivateMessage = (msg) => {
            if (!msg) return;
            const senderId = idOf(msg.sender);
            const recipientId = idOf(msg.receiver ?? msg.recipient);
            const isMine = senderId === selfId;
            const partnerId = isMine ? recipientId : senderId;
            if (!partnerId) return;

            const isOpen = dockRef.current.windows.some(w => String(w._id) === partnerId);
            if (isOpen) {
                setMessagesByChat(prev => ({
                    ...prev,
                    [partnerId]: mergeMessage(prev[partnerId] || [], msg, { selfId })
                }));
                if (!isMine) {
                    Promise.resolve(apiFetch(`/api/messages/read/${selfId}/${partnerId}`, { method: 'PUT' }))
                        .then(() => notifyChatRead(partnerId))
                        .catch(() => {});
                }
                return;
            }

            if (!isMine) {
                const sender = typeof msg.sender === 'object' && msg.sender ? msg.sender : {};
                dispatch({
                    type: 'incoming',
                    partner: {
                        _id: partnerId,
                        name: sender.name || 'Badminton Player',
                        avatarUrl: sender.avatarUrl || sender.profilePic || '',
                    },
                    preview: formatMessagePreview(msg),
                });
                // Drop a stale copy so the window loads fresh history when it opens.
                setMessagesByChat(prev => {
                    if (!prev[partnerId]) return prev;
                    const next = { ...prev };
                    delete next[partnerId];
                    return next;
                });
                fetchRecentConversations();
            }
        };

        const handleOnlineUsers = (users) => {
            if (Array.isArray(users)) {
                setOnlineUserIds(new Set(users.map(u => String(typeof u === 'string' ? u : idOf(u)))));
            }
        };

        socket.on('privateMessage', handlePrivateMessage);
        socket.on('onlineUsersUpdate', handleOnlineUsers);
        return () => {
            socket.off('privateMessage', handlePrivateMessage);
            socket.off('onlineUsersUpdate', handleOnlineUsers);
        };
    }, [selfId, fetchRecentConversations]);

    const postMessage = useCallback(async (chatId, trimmed, optimisticId, clientMessageId) => {
        const markFailed = () => setMessagesByChat(prev => ({
            ...prev,
            [chatId]: (prev[chatId] || []).map(m => (m._id === optimisticId ? { ...m, status: 'failed' } : m))
        }));

        try {
            const res = await apiFetch('/api/messages', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ senderId: selfId, receiverId: chatId, content: trimmed, clientMessageId })
            });
            if (res && res.ok) {
                const saved = await res.json();
                if (saved && saved._id) {
                    setMessagesByChat(prev => ({
                        ...prev,
                        [chatId]: mergeMessage(prev[chatId] || [], saved, { selfId, tempId: optimisticId })
                    }));
                }
                return true;
            }
            if (res?.status === 404) {
                const win = dockRef.current.windows.find(w => String(w._id) === String(chatId));
                if (win) dispatch({ type: 'open', user: { ...win, unavailable: true }, now: Date.now() });
            }
            markFailed();
            return false;
        } catch (err) {
            console.warn('[FloatingChatDock] Message send failed:', err.message);
            if (err?.status === 404) {
                const win = dockRef.current.windows.find(w => String(w._id) === String(chatId));
                if (win) dispatch({ type: 'open', user: { ...win, unavailable: true }, now: Date.now() });
            }
            markFailed();
            return false;
        }
    }, [selfId]);

    const handleSendMessage = useCallback(async (chatId, content, { isPhoto = false } = {}) => {
        const trimmed = typeof content === 'string' ? content.trim() : '';
        const targetChat = dockRef.current.windows.find(w => String(w._id) === String(chatId));
        if (!trimmed || !chatId || !selfId || targetChat?.unavailable) return false;

        const optimisticId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const clientMessageId = makeClientMessageId();
        const now = new Date().toISOString();
        const newMsg = {
            _id: optimisticId,
            clientMessageId,
            content: trimmed,
            isPhoto: Boolean(isPhoto),
            sender: { _id: selfId, name: user?.name || 'You', avatarUrl: user?.avatarUrl || '' },
            receiver: { _id: chatId, name: targetChat?.name || 'Player' },
            timestamp: now,
            createdAt: now,
            status: 'sending'
        };

        setMessagesByChat(prev => ({ ...prev, [chatId]: [...(prev[chatId] || []), newMsg] }));
        dispatch({ type: 'touch', id: chatId, now: Date.now() });

        return postMessage(chatId, trimmed, optimisticId, clientMessageId);
    }, [selfId, user, postMessage]);

    const handleRetryMessage = useCallback(async (chatId, failedMsg) => {
        if (!failedMsg || failedMsg.status !== 'failed' || !chatId || !selfId) return false;
        const targetChat = dockRef.current.windows.find(w => String(w._id) === String(chatId));
        if (targetChat?.unavailable) return false;

        const clientMessageId = failedMsg.clientMessageId || makeClientMessageId();
        const now = new Date().toISOString();
        setMessagesByChat(prev => ({
            ...prev,
            [chatId]: (prev[chatId] || []).map(m =>
                m._id === failedMsg._id ? { ...m, clientMessageId, status: 'sending', timestamp: now, createdAt: now } : m
            )
        }));

        return postMessage(chatId, failedMsg.content, failedMsg._id, clientMessageId);
    }, [selfId, postMessage]);

    const handleUploadPhoto = useCallback(async (chatId, picked) => {
        const targetChat = dockRef.current.windows.find(w => String(w._id) === String(chatId));
        if (!picked || !chatId || !selfId || targetChat?.unavailable) return false;

        if (!PHOTO_TYPES.includes(picked.type)) {
            alert('Please select a valid image file (PNG, JPG, WebP, GIF).');
            return false;
        }

        setUploadingByChat(prev => ({ ...prev, [chatId]: true }));
        try {
            const file = await compressImage(picked);
            if (file.size > PHOTO_MAX_BYTES) {
                alert(PHOTO_TOO_BIG);
                return false;
            }
            const formData = new FormData();
            formData.append('image', file);
            formData.append('type', 'postAttachment');

            const res = await apiFetch('/api/upload/image', {
                method: 'POST',
                body: formData,
            });
            const data = await res.json();
            if (res.ok && data?.imageUrl) {
                return await handleSendMessage(chatId, data.imageUrl, { isPhoto: true });
            }
            alert(data?.message || 'Failed to upload image.');
            return false;
        } catch (err) {
            console.warn('[FloatingChatDock] Image upload failed:', err?.message);
            alert(err?.status ? err.message : 'Network error occurred while uploading image.');
            return false;
        } finally {
            setUploadingByChat(prev => ({ ...prev, [chatId]: false }));
        }
    }, [selfId, handleSendMessage]);

    // The last thing said in a chat: from the open window's messages, else the recent list.
    const recentById = useMemo(() => {
        const map = new Map();
        recentConversations.forEach(c => {
            const pid = idOf(getPartner(c));
            if (pid) map.set(String(pid), c);
        });
        return map;
    }, [recentConversations]);

    const lastPreviewFor = useCallback((id) => {
        const list = messagesByChat[id];
        if (list && list.length > 0) {
            const last = list[list.length - 1];
            return previewText({ lastMessage: last }, selfId);
        }
        const conv = recentById.get(String(id));
        return conv ? previewText(conv, selfId) : '';
    }, [messagesByChat, recentById, selfId]);

    const handleMinimizeChat = useCallback((chatId) => {
        dispatch({ type: 'minimize', id: chatId, preview: lastPreviewFor(chatId) });
    }, [lastPreviewFor]);

    const handleCloseChat = useCallback((chatId) => {
        dispatch({ type: 'close', id: chatId });
    }, []);

    const handleBubbleClick = useCallback((bubbleId) => {
        const bubble = dockRef.current.bubbles.find(b => String(b._id) === String(bubbleId));
        if (!bubble) return;
        if (bubble.isGroup) openGroup(bubble);
        else openChatWithUser(bubble);
    }, [openChatWithUser, openGroup]);

    const handleBubbleDismiss = useCallback((bubbleId) => {
        dispatch({ type: 'dismissBubble', id: bubbleId });
    }, []);

    const handlePickRecipient = useCallback((member) => {
        const id = String(idOf(member) || '');
        if (!id) return;
        dispatch({
            type: 'pickRecipient',
            user: { _id: id, name: member.name || 'Badminton Player', avatarUrl: member.profilePic || member.avatarUrl || '' },
            now: Date.now(),
        });
    }, []);

    const handleViewProfile = useCallback((personId) => {
        if (personId) navigate(`/profile/${personId}`);
    }, [navigate]);

    if (!selfId) return null;

    return (
        <>
            {isMobile ? null : dock.windows.map((chat, idx) => chat.isGroup ? (
                <FloatingGroupWindow
                    key={chat._id}
                    chat={chat}
                    index={idx}
                    selfId={selfId}
                    onMinimize={handleMinimizeChat}
                    onClose={handleCloseChat}
                />
            ) : (
                <FloatingChatPopup
                    key={chat._id}
                    chat={chat}
                    index={idx}
                    isMobile={false}
                    isOnline={chat.isNewMessage ? false : onlineUserIds.has(String(chat._id))}
                    messages={messagesByChat[chat._id] || []}
                    loadingMessages={Boolean(loadingByChat[chat._id])}
                    currentUserId={selfId}
                    onSendMessage={handleSendMessage}
                    onRetryMessage={handleRetryMessage}
                    onUploadPhoto={handleUploadPhoto}
                    isUploadingPhoto={Boolean(uploadingByChat[chat._id])}
                    onMinimize={handleMinimizeChat}
                    onClose={handleCloseChat}
                    communityMembers={communityMembers}
                    onSelectCommunityMember={handlePickRecipient}
                    onViewProfile={handleViewProfile}
                />
            ))}

            {/* Minimized chats: round profile-photo bubbles on the right edge. */}
            {isMobile || dock.bubbles.length === 0 ? null : (
                <Box
                    data-testid="floating-chat-dock-rail"
                    sx={{
                        position: 'fixed',
                        right: { xs: 16, sm: 20 },
                        bottom: { xs: aboveBottomNav(16), md: 24 },
                        zIndex: (t) => t.zIndex.speedDial + 10, // above page content, below drawers and dialogs
                        display: 'flex',
                        flexDirection: 'column-reverse',
                        gap: 1.5,
                        alignItems: 'center'
                    }}
                >
                    {dock.bubbles.map((bubble) => (
                        <FloatingChatBubble
                            key={bubble._id}
                            bubble={bubble}
                            preview={bubble.preview || lastPreviewFor(bubble._id)}
                            isOnline={onlineUserIds.has(String(bubble._id))}
                            onClick={handleBubbleClick}
                            onDismiss={handleBubbleDismiss}
                        />
                    ))}
                </Box>
            )}
        </>
    );
}
