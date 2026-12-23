// The chat dock's windows and bubbles, as one pure reducer so the rules are easy to test:
// - up to MAX_WINDOWS chat windows side by side; opening another minimizes the oldest;
// - minimize (-) turns a window into a round bubble; close (x) removes it completely;
// - up to MAX_BUBBLES bubbles, newest first; a bubble's x removes it;
// - the "New message" window takes a window slot and never becomes a bubble.

export const MAX_WINDOWS = 2;
export const MAX_BUBBLES = 5;
export const NEW_MESSAGE_ID = 'new-message';

export const initialDockState = { windows: [], bubbles: [] };

const sameId = (a, b) => String(a) === String(b);

const toBubble = (w, extra = {}) => ({
    _id: String(w._id),
    name: w.name,
    avatarUrl: w.avatarUrl || '',
    unreadCount: 0,
    ...(w.unavailable ? { unavailable: true } : {}),
    ...(w.isGroup ? { isGroup: true, groupId: w.groupId } : {}),
    ...extra,
});

const pushBubble = (bubbles, bubble) =>
    [bubble, ...bubbles.filter((b) => !sameId(b._id, bubble._id))].slice(0, MAX_BUBBLES);

const withoutBubble = (bubbles, id) => bubbles.filter((b) => !sameId(b._id, id));

const oldestIndex = (windows) => {
    let idx = 0;
    for (let i = 1; i < windows.length; i++) {
        if ((windows[i].lastActive || 0) < (windows[idx].lastActive || 0)) idx = i;
    }
    return idx;
};

// Put `win` into the window list, minimizing the oldest window when the dock is full.
const placeWindow = (state, win) => {
    const bubbles = withoutBubble(state.bubbles, win._id);
    if (state.windows.some((w) => sameId(w._id, win._id))) {
        return {
            windows: state.windows.map((w) => (
                sameId(w._id, win._id)
                    ? { ...w, ...(win.unavailable ? { unavailable: true } : {}), lastActive: win.lastActive }
                    : w
            )),
            bubbles,
        };
    }
    if (state.windows.length < MAX_WINDOWS) {
        return { windows: [...state.windows, win], bubbles };
    }
    const i = oldestIndex(state.windows);
    const displaced = state.windows[i];
    const windows = [...state.windows];
    windows[i] = win;
    return {
        windows,
        bubbles: displaced.isNewMessage ? bubbles : pushBubble(bubbles, toBubble(displaced, { preview: displaced.preview })),
    };
};

export function dockReducer(state, action) {
    switch (action.type) {
        case 'open': {
            const u = action.user;
            if (!u?._id) return state;
            return placeWindow(state, {
                _id: String(u._id),
                name: u.name,
                avatarUrl: u.avatarUrl || '',
                ...(u.unavailable ? { unavailable: true } : {}),
                ...(u.isGroup ? { isGroup: true, groupId: String(u.groupId) } : {}),
                lastActive: action.now ?? Date.now(),
            });
        }
        case 'openComposer':
            return placeWindow(state, {
                _id: NEW_MESSAGE_ID,
                name: 'New message',
                avatarUrl: '',
                isNewMessage: true,
                lastActive: action.now ?? Date.now(),
            });
        case 'pickRecipient': {
            const u = action.user;
            if (!u?._id) return state;
            const withoutComposer = { ...state, windows: state.windows.filter((w) => !w.isNewMessage) };
            return dockReducer(withoutComposer, { type: 'open', user: u, now: action.now });
        }
        case 'minimize': {
            const w = state.windows.find((x) => sameId(x._id, action.id));
            if (!w) return state;
            return {
                windows: state.windows.filter((x) => !sameId(x._id, action.id)),
                bubbles: w.isNewMessage ? state.bubbles : pushBubble(state.bubbles, toBubble(w, { preview: action.preview })),
            };
        }
        case 'close':
            return {
                windows: state.windows.filter((x) => !sameId(x._id, action.id)),
                bubbles: withoutBubble(state.bubbles, action.id),
            };
        case 'dismissBubble':
            return { ...state, bubbles: withoutBubble(state.bubbles, action.id) };
        case 'incoming': {
            const p = action.partner;
            if (!p?._id) return state;
            if (state.windows.some((w) => sameId(w._id, p._id))) return state;
            const existing = state.bubbles.find((b) => sameId(b._id, p._id));
            if (existing) {
                return {
                    ...state,
                    bubbles: state.bubbles.map((b) =>
                        sameId(b._id, p._id) ? { ...b, unreadCount: (b.unreadCount || 0) + 1, preview: action.preview ?? b.preview } : b
                    ),
                };
            }
            return {
                ...state,
                bubbles: pushBubble(state.bubbles, toBubble(p, { unreadCount: 1, preview: action.preview })),
            };
        }
        case 'clearUnread':
            if (!state.bubbles.some((b) => sameId(b._id, action.id) && b.unreadCount)) return state;
            return {
                ...state,
                bubbles: state.bubbles.map((b) => (sameId(b._id, action.id) ? { ...b, unreadCount: 0 } : b)),
            };
        case 'touch':
            return {
                ...state,
                windows: state.windows.map((w) => (sameId(w._id, action.id) ? { ...w, lastActive: action.now ?? Date.now() } : w)),
            };
        default:
            return state;
    }
}
