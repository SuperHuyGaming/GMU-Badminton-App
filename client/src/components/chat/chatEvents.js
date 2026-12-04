// Window events the chat dock (FloatingChatDock) listens for, so any part of the app can open a chat.

/** Open a small chat window for this one person (on phones: their conversation on the Messages page). */
export const openChatWindow = (person) =>
    window.dispatchEvent(new CustomEvent('openChatWithUser', { detail: person }));

/** Open the "New message" window. */
export const openNewMessageWindow = () => window.dispatchEvent(new CustomEvent('openNewMessage'));
