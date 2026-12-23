import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import FriendActionButton from './FriendActionButton';
import apiFetch from '../utils/api';
import { toast } from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';

vi.mock('../utils/api', () => ({
  default: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('FriendActionButton Component', () => {
  const mockUser = {
    id: 'user_self_123',
    name: 'Self User',
  };

  const renderWithAuth = (ui, authValue = { user: mockUser }) => {
    return render(
      <AuthContext.Provider value={authValue}>
        {ui}
      </AuthContext.Provider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders "Add friend" button by default when initialStatus is "none"', () => {
    renderWithAuth(
      <FriendActionButton targetUserId="target_user_456" targetUserName="Bob" />
    );

    const button = screen.getByRole('button', { name: /add friend for bob/i });
    expect(button).toBeInTheDocument();
    expect(button).not.toBeDisabled();
    expect(button).toHaveTextContent('Add friend');
  });

  it('renders "Request Sent" (tappable to cancel) when initialStatus is "pending"', () => {
    renderWithAuth(
      <FriendActionButton
        targetUserId="target_user_456"
        targetUserName="Bob"
        initialStatus="pending"
      />
    );

    const button = screen.getByRole('button');
    expect(button).toBeInTheDocument();
    expect(button).not.toBeDisabled();
    expect(button).toHaveTextContent('Request Sent');
  });

  it('renders "Friends" and is disabled when initialStatus is "friends"', () => {
    renderWithAuth(
      <FriendActionButton
        targetUserId="target_user_456"
        targetUserName="Bob"
        initialStatus="friends"
      />
    );

    const button = screen.getByRole('button', { name: /friends for bob/i });
    expect(button).toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Friends');
  });

  it('renders "Accept Request" when initialStatus is "request_received"', () => {
    renderWithAuth(
      <FriendActionButton
        targetUserId="target_user_456"
        targetUserName="Bob"
        initialStatus="request_received"
      />
    );

    const button = screen.getByRole('button', { name: /accept request for bob/i });
    expect(button).toBeInTheDocument();
    expect(button).not.toBeDisabled();
    expect(button).toHaveTextContent('Accept Request');
  });

  it('does not render anything if targetUserId matches current user id', () => {
    const { container } = renderWithAuth(
      <FriendActionButton targetUserId="user_self_123" targetUserName="Self" />
    );

    expect(container.firstChild).toBeNull();
  });

  it('optimistically transitions to "Cancel Request" (disabled) on click and calls apiFetch', async () => {
    let resolveApi;
    apiFetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveApi = resolve;
        })
    );

    const onStatusChange = vi.fn();
    renderWithAuth(
      <FriendActionButton
        targetUserId="target_user_456"
        targetUserName="Bob"
        onStatusChange={onStatusChange}
      />
    );

    const button = screen.getByRole('button', { name: /add friend for bob/i });
    fireEvent.click(button);

    // Optimistic transition
    expect(onStatusChange).toHaveBeenCalledWith('pending', 'target_user_456');
    expect(screen.getByRole('button')).toHaveTextContent('Request Sent');
    expect(screen.getByRole('button')).toBeDisabled();

    // Resolve API
    resolveApi({ ok: true, json: async () => ({ message: 'Friend request sent' }) });

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/friends/request',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            recipientId: 'target_user_456',
            friendId: 'target_user_456',
          }),
        })
      );
      expect(toast.success).toHaveBeenCalledWith('Friend request sent to Bob!', expect.anything());
    });

    expect(screen.getByRole('button')).toHaveTextContent('Request Sent');
    expect(screen.getByRole('button')).not.toBeDisabled();
  });

  it('cancels a sent request when "Request Sent" is tapped', async () => {
    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Friend request cancelled successfully' }) });
    const onStatusChange = vi.fn();

    renderWithAuth(
      <FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="pending" onStatusChange={onStatusChange} />
    );
    const sent = screen.getByRole('button', { name: /cancel friend request to bob/i });
    expect(sent).toHaveTextContent('Request Sent');
    expect(sent).not.toBeDisabled();

    fireEvent.click(sent);

    expect(screen.getByRole('button')).toHaveTextContent('Add friend');
    expect(onStatusChange).toHaveBeenCalledWith('none', 'target_user_456');
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/api/friends/cancel', expect.objectContaining({ method: 'POST' }));
      expect(toast.success).toHaveBeenCalledWith('Friend request to Bob cancelled.', { id: 'friend-request-target_user_456' });
    });
  });

  it('names the button with its visible text so voice control can find it', () => {
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="pending" />);
    expect(screen.getByRole('button', { name: /^Request Sent/ })).toHaveAccessibleName('Request Sent, tap to cancel friend request to Bob');
  });

  it('ignores a fast second tap right after sending, so a double-tap does not cancel', async () => {
    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Friend request sent' }) });
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" />);

    fireEvent.click(screen.getByRole('button', { name: /add friend for bob/i }));
    await waitFor(() => expect(screen.getByRole('button')).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button'));

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button')).toHaveTextContent('Request Sent');
  });

  it('shows "Add friend" when the request was already gone (declined or cancelled elsewhere)', async () => {
    apiFetch.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'No pending request to cancel.' }) });
    const onStatusChange = vi.fn();
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="pending" onStatusChange={onStatusChange} />);

    fireEvent.click(screen.getByRole('button', { name: /cancel friend request to bob/i }));

    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button')).not.toBeDisabled());
    expect(screen.getByRole('button')).toHaveTextContent('Add friend');
    expect(onStatusChange).not.toHaveBeenCalledWith('pending', 'target_user_456');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('replaces the "sent" toast with the "cancelled" one instead of stacking them', async () => {
    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="pending" />);

    fireEvent.click(screen.getByRole('button', { name: /cancel friend request to bob/i }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Friend request to Bob cancelled.', { id: 'friend-request-target_user_456' });
    });
  });

  it('keeps "Request Sent" locked while the send is still in flight', () => {
    apiFetch.mockImplementation(() => new Promise(() => {}));
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" />);

    fireEvent.click(screen.getByRole('button', { name: /add friend for bob/i }));
    fireEvent.click(screen.getByRole('button'));

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('confirms a sent request instantly, before the server answers', () => {
    apiFetch.mockImplementation(() => new Promise(() => {}));

    const { container } = renderWithAuth(
      <FriendActionButton targetUserId="target_user_456" targetUserName="Bob" />
    );
    fireEvent.click(screen.getByRole('button', { name: /add friend for bob/i }));

    expect(toast.success).toHaveBeenCalledWith(
      'Friend request sent to Bob!',
      expect.objectContaining({ id: expect.any(String) })
    );
    expect(container.querySelector('.MuiCircularProgress-root')).toBeNull();
  });

  it('replaces the instant confirmation with the error when sending fails', async () => {
    apiFetch.mockRejectedValueOnce(new Error('Server error occurred'));

    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" />);
    fireEvent.click(screen.getByRole('button', { name: /add friend for bob/i }));

    const toastId = toast.success.mock.calls[0][1].id;
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Server error occurred', { id: toastId });
    });
  });

  it('shows "Friends" when the server auto-accepts because they had already asked you', async () => {
    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Friend request accepted automatically' }) });
    const onStatusChange = vi.fn();

    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" onStatusChange={onStatusChange} />);
    fireEvent.click(screen.getByRole('button', { name: /add friend for bob/i }));

    await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('Friends'));
    expect(onStatusChange).toHaveBeenLastCalledWith('friends', 'target_user_456');
    expect(toast.success).toHaveBeenLastCalledWith('You and Bob are now friends!', expect.objectContaining({ id: expect.any(String) }));
  });

  it('shows "Friends" instead of "Add friend" when the server says they are already friends', async () => {
    apiFetch.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'Already friends' }) });

    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" />);
    fireEvent.click(screen.getByRole('button', { name: /add friend for bob/i }));

    await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('Friends'));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('rolls back to "Add Friend" on API error and shows toast error', async () => {
    apiFetch.mockRejectedValueOnce(new Error('Server error occurred'));

    const onStatusChange = vi.fn();
    renderWithAuth(
      <FriendActionButton
        targetUserId="target_user_456"
        targetUserName="Bob"
        onStatusChange={onStatusChange}
      />
    );

    const button = screen.getByRole('button', { name: /add friend for bob/i });
    fireEvent.click(button);

    // Initially optimistic
    expect(onStatusChange).toHaveBeenCalledWith('pending', 'target_user_456');

    await waitFor(() => {
      // Rolled back
      expect(onStatusChange).toHaveBeenCalledWith('pending', 'target_user_456');
      expect(screen.getByRole('button')).toHaveTextContent('Add friend');
      expect(screen.getByRole('button')).not.toBeDisabled();
      expect(toast.error).toHaveBeenCalledWith('Server error occurred', expect.anything());
    });
  });

  it('optimistically accepts friend request when status is "request_received"', async () => {
    apiFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: 'Friend request accepted' }),
    });

    const onStatusChange = vi.fn();
    renderWithAuth(
      <FriendActionButton
        targetUserId="target_user_456"
        targetUserName="Bob"
        initialStatus="request_received"
        onStatusChange={onStatusChange}
      />
    );

    const button = screen.getByRole('button', { name: /accept request for bob/i });
    fireEvent.click(button);

    // Optimistic transition
    expect(onStatusChange).toHaveBeenCalledWith('friends', 'target_user_456');

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/friends/accept',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            requesterId: 'target_user_456',
            friendId: 'target_user_456',
            userId: 'user_self_123',
          }),
        })
      );
      expect(toast.success).toHaveBeenCalledWith('You and Bob are now friends!');
      expect(screen.getByRole('button')).toHaveTextContent('Friends');
      expect(screen.getByRole('button')).toBeDisabled();
    });
  });

  it('shows "Add friend" when accepting a request the sender cancelled a moment ago', async () => {
    apiFetch.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'No pending friend request from this user' }) });
    const onStatusChange = vi.fn();
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="request_received" onStatusChange={onStatusChange} />);

    fireEvent.click(screen.getByRole('button', { name: /accept request for bob/i }));

    await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('Add friend'));
    expect(onStatusChange).toHaveBeenLastCalledWith('none', 'target_user_456');
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('That friend request is no longer pending.');
  });

  it('shows "Friends" when accepting a request that was already accepted in another tab', async () => {
    apiFetch.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'Already friends' }) });
    const onStatusChange = vi.fn();
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="request_received" onStatusChange={onStatusChange} />);

    fireEvent.click(screen.getByRole('button', { name: /accept request for bob/i }));

    await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('Friends'));
    expect(onStatusChange).toHaveBeenLastCalledWith('friends', 'target_user_456');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows "Friends" when they accepted just before the cancel went through', async () => {
    apiFetch.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'Already friends' }) });
    const onStatusChange = vi.fn();
    renderWithAuth(<FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="pending" onStatusChange={onStatusChange} />);

    fireEvent.click(screen.getByRole('button', { name: /cancel friend request to bob/i }));

    await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('Friends'));
    expect(onStatusChange).toHaveBeenLastCalledWith('friends', 'target_user_456');
    expect(toast.success).toHaveBeenLastCalledWith('Bob accepted just before you cancelled. You are now friends.', { id: 'friend-request-target_user_456' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('rolls back to "request_received" when accept API call fails', async () => {
    apiFetch.mockRejectedValueOnce(new Error('Network disconnected'));

    const onStatusChange = vi.fn();
    renderWithAuth(
      <FriendActionButton
        targetUserId="target_user_456"
        targetUserName="Bob"
        initialStatus="request_received"
        onStatusChange={onStatusChange}
      />
    );

    const button = screen.getByRole('button', { name: /accept request for bob/i });
    fireEvent.click(button);

    await waitFor(() => {
      expect(onStatusChange).toHaveBeenCalledWith('request_received', 'target_user_456');
      expect(screen.getByRole('button')).toHaveTextContent('Accept Request');
      expect(toast.error).toHaveBeenCalledWith('Network disconnected');
    });
  });

  it('updates and invalidates cached ["profile", id] entries after adding, accepting, and cancelling a friend request', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 1000 * 60 * 5 } },
    });
    qc.setQueryData(['profile', 'target_user_456'], {
      _id: 'target_user_456',
      name: 'Bob',
      friendshipStatus: 'none',
    });

    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Friend request sent' }) });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={{ user: mockUser }}>
          <FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="none" />
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /add friend for bob/i }));
    await waitFor(() => {
      expect(qc.getQueryData(['profile', 'target_user_456'])?.friendshipStatus).toBe('request_sent');
    });
    expect(qc.getQueryState(['profile', 'target_user_456'])?.isInvalidated).toBe(true);
    unmount();

    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Friend request cancelled' }) });
    const cancelView = render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={{ user: mockUser }}>
          <FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="pending" />
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /cancel friend request to bob/i }));
    await waitFor(() => {
      expect(qc.getQueryData(['profile', 'target_user_456'])?.friendshipStatus).toBe('none');
    });
    expect(qc.getQueryState(['profile', 'target_user_456'])?.isInvalidated).toBe(true);
    cancelView.unmount();

    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ message: 'Friend request accepted' }) });
    render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={{ user: mockUser }}>
          <FriendActionButton targetUserId="target_user_456" targetUserName="Bob" initialStatus="request_received" />
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /accept request for bob/i }));
    await waitFor(() => {
      expect(qc.getQueryData(['profile', 'target_user_456'])?.friendshipStatus).toBe('friends');
    });
    expect(qc.getQueryState(['profile', 'target_user_456'])?.isInvalidated).toBe(true);
  });
});
