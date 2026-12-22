// Window events the chat dock (FloatingChatDock) listens for, so any part of the app can open a chat.

/** Open a small chat window for this one person (on phones: their conversation on the Messages page). */
export const openChatWindow = (person) =>
    window.dispatchEvent(new CustomEvent('openChatWithUser', { detail: person }));

/** Open the "New message" window. */
export const openNewMessageWindow = () => window.dispatchEvent(new CustomEvent('openNewMessage'));

/** Open a group chat in a small window (on phones: the group on the Messages page). `group` is { _id, name }. */
export const openGroupWindow = (group) =>
    window.dispatchEvent(new CustomEvent('openGroupChat', { detail: group }));

/** The dock window id for a group, kept apart from people's ids. */
export const groupWindowId = (groupId) => `group:${groupId}`;
