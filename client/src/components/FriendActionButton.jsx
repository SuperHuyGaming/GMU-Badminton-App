import { useState, useContext, useRef } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Button, CircularProgress } from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import CheckIcon from '@mui/icons-material/Check';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import { toast } from 'react-hot-toast';
import apiFetch from '../utils/api';
import { AuthContext } from '../context/AuthContext';
import { syncFriendProfileCache } from '../utils/profileCache';

const CANCEL_GRACE_MS = 800;

export default function FriendActionButton({
  targetUserId,
  targetUserName = 'player',
  initialStatus = 'none',
  currentUserId,
  onStatusChange,
  fullWidth = false,
  size = 'medium',
  variant,
  sx = {},
  disabled = false,
}) {
  const authContext = useContext(AuthContext);
  const queryClient = useContext(QueryClientContext);
  const user = authContext?.user;

  const normalizeStatus = (s) => {
    if (!s) return 'none';
    if (s === 'request_sent') return 'pending';
    return s;
  };

  const isSubmittingRef = useRef(false);
  // When the last send finished: a tap right after it is a double-tap, not a cancel.
  const sentAtRef = useRef(0);
  const [isLoading, setIsLoading] = useState(false);
  const [prevInitialStatus, setPrevInitialStatus] = useState(initialStatus);
  const [status, setStatus] = useState(() => normalizeStatus(initialStatus));

  if (initialStatus !== prevInitialStatus) {
    setPrevInitialStatus(initialStatus);
    setStatus(normalizeStatus(initialStatus));
  }

  const effectiveCurrentUserId = currentUserId || user?.id || user?._id;
  const syncCache = (nextStatus) => {
    syncFriendProfileCache(queryClient, {
      targetUserId,
      currentUserId: effectiveCurrentUserId,
      status: nextStatus,
    });
  };
  if (
    effectiveCurrentUserId &&
    targetUserId &&
    String(effectiveCurrentUserId) === String(targetUserId)
  ) {
    return null;
  }

  const handleAction = async (e) => {
    if (e?.stopPropagation) e.stopPropagation();
    if (disabled || isLoading || isSubmittingRef.current || status === 'friends') return;
    if (status === 'pending' && Date.now() - sentAtRef.current < CANCEL_GRACE_MS) return;

    isSubmittingRef.current = true;
    setIsLoading(true);

    const prevStatus = status;
    const actionType = status === 'none' ? 'req' : (status === 'request_received' ? 'acc' : 'can');
    const idempotencyKey = `friend-${actionType}-${effectiveCurrentUserId || 'anon'}-${targetUserId}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

    if (status === 'none') {
      // Optimistic transition to pending, confirmed right away; a failure replaces this toast.
      setStatus('pending');
      if (onStatusChange) onStatusChange('pending', targetUserId);
      const toastId = `friend-request-${targetUserId}`;
      toast.success(`Friend request sent to ${targetUserName}!`, { id: toastId });

      try {
        const res = await apiFetch('/api/friends/request', {
          keepalive: true,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            recipientId: targetUserId,
            friendId: targetUserId,
          }),
        });

        if (res && res.ok === false) {
          let errData = {};
          try {
            errData = await res.json();
          } catch {
            // ignore non-json response body
          }
          throw new Error(errData?.message || 'Failed to send friend request');
        }

        // They had already asked us, so the server made us friends straight away.
        let body = {};
        try {
          body = (await res?.json?.()) || {};
        } catch {
          // ignore non-json response body
        }
        if (/accepted automatically/i.test(body.message || '')) {
          setStatus('friends');
          if (onStatusChange) onStatusChange('friends', targetUserId);
          syncCache('friends');
          toast.success(`You and ${targetUserName} are now friends!`, { id: toastId });
        } else {
          syncCache('pending');
        }
      } catch (err) {
        // Rollback on failure
        setStatus(prevStatus);
        if (onStatusChange) onStatusChange(prevStatus, targetUserId);

        // Don't show toast if it's already sent, just keep the status as pending
        if (err.message === 'Request already sent') {
           setStatus('pending');
           if (onStatusChange) onStatusChange('pending', targetUserId);
           syncCache('pending');
        } else if (err.message === 'Already friends') {
           setStatus('friends');
           if (onStatusChange) onStatusChange('friends', targetUserId);
           syncCache('friends');
           toast.success(`You and ${targetUserName} are already friends.`, { id: toastId });
        } else {
           toast.error(err.message || 'Failed to send friend request', { id: toastId });
        }
      } finally {
        isSubmittingRef.current = false;
        sentAtRef.current = Date.now();
        setIsLoading(false);
      }
    } else if (status === 'request_received') {
      // Optimistic transition to friends
      setStatus('friends');
      if (onStatusChange) onStatusChange('friends', targetUserId);

      try {
        const res = await apiFetch('/api/friends/accept', {
          keepalive: true,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            requesterId: targetUserId,
            friendId: targetUserId,
            userId: effectiveCurrentUserId,
          }),
        });

        if (res && res.ok === false) {
          let errData = {};
          try {
            errData = await res.json();
          } catch {
            // ignore non-json response body
          }
          throw new Error(errData?.message || 'Failed to accept friend request');
        }

        syncCache('friends');
        toast.success(`You and ${targetUserName} are now friends!`);
      } catch (err) {
        if (err.message === 'Already friends') {
          // Accepted already (another tab, or they sent one back): show the truth.
          setStatus('friends');
          if (onStatusChange) onStatusChange('friends', targetUserId);
          syncCache('friends');
          toast.success(`You and ${targetUserName} are already friends.`);
        } else if (err.message === 'No pending friend request from this user') {
          // Gone a moment ago (cancelled, or declined elsewhere): nothing left to accept.
          setStatus('none');
          if (onStatusChange) onStatusChange('none', targetUserId);
          syncCache('none');
          toast.success('That friend request is no longer pending.');
        } else {
          // Rollback on failure
          setStatus(prevStatus);
          if (onStatusChange) onStatusChange(prevStatus, targetUserId);
          toast.error(err.message || 'Failed to accept friend request');
        }
      } finally {
        isSubmittingRef.current = false;
        setIsLoading(false);
      }
    } else if (status === 'pending') {
      // Optimistic transition to none (Undo); shares the send toast's id so the two never stack.
      setStatus('none');
      if (onStatusChange) onStatusChange('none', targetUserId);
      const toastId = `friend-request-${targetUserId}`;

      try {
        const res = await apiFetch('/api/friends/cancel', {
          keepalive: true,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            recipientId: targetUserId,
          }),
        });

        if (res && res.ok === false) {
          let errData = {};
          try {
            errData = await res.json();
          } catch {
            // ignore non-json response body
          }
          throw new Error(errData?.message || 'Failed to cancel friend request');
        }

        syncCache('none');
        toast.success(`Friend request to ${targetUserName} cancelled.`, { id: toastId });
      } catch (err) {
        if (err.message === 'Already friends') {
          // They accepted a moment before the cancel arrived.
          setStatus('friends');
          if (onStatusChange) onStatusChange('friends', targetUserId);
          syncCache('friends');
          toast.success(`${targetUserName} accepted just before you cancelled. You are now friends.`, { id: toastId });
        } else if (err.message === 'No pending request to cancel.') {
          // Already gone (declined, accepted elsewhere or cancelled in another tab): nothing to undo.
          syncCache('none');
          toast.success(`The request to ${targetUserName} is no longer pending.`, { id: toastId });
        } else {
          // Rollback on failure
          setStatus(prevStatus);
          if (onStatusChange) onStatusChange(prevStatus, targetUserId);
          toast.error(err.message || 'Failed to cancel friend request', { id: toastId });
        }
      } finally {
        isSubmittingRef.current = false;
        setIsLoading(false);
      }
    } else {
      isSubmittingRef.current = false;
      setIsLoading(false);
    }
  };

  let label = 'Add friend';
  let buttonVariant = variant || 'contained';
  let buttonColor = 'primary';
  let buttonIcon = <PersonAddIcon fontSize="small" />;
  let isDisabled = disabled || isLoading;

  if (status === 'pending') {
    label = 'Request Sent';
    buttonVariant = variant || 'outlined';
    buttonColor = 'inherit';
    buttonIcon = <CheckIcon fontSize="small" />;
    // Tapping it again takes the request back; locked only while a request is in flight.
    isDisabled = disabled || isLoading;
  } else if (status === 'friends') {
    label = 'Friends';
    buttonVariant = variant || 'outlined';
    buttonColor = 'success';
    buttonIcon = <HowToRegIcon fontSize="small" />;
    isDisabled = true;
  } else if (status === 'request_received') {
    label = 'Accept Request';
    buttonVariant = variant || 'contained';
    buttonColor = 'primary';
    buttonIcon = isLoading ? (
      <CircularProgress size={16} color="inherit" />
    ) : (
      <PersonAddIcon fontSize="small" />
    );
    isDisabled = disabled || isLoading;
  } else if (isLoading) {
    buttonIcon = <CircularProgress size={16} color="inherit" />;
  }

  return (
    <Button
      variant={buttonVariant}
      color={buttonColor}
      disabled={isDisabled}
      fullWidth={fullWidth}
      size={size}
      onClick={handleAction}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      startIcon={buttonIcon}
      aria-label={status === 'pending' ? `Request Sent, tap to cancel friend request to ${targetUserName}` : `${label} for ${targetUserName}`}
      sx={{
        whiteSpace: 'nowrap',
        minHeight: { xs: 40, sm: undefined },
        ...(status === 'pending' && {
          bgcolor: 'action.hover',
          color: 'text.secondary',
        }),
        // It can't be pressed, but it says something true, so it isn't greyed out.
        ...(status === 'friends' && {
          '&.Mui-disabled': { color: 'success.main', borderColor: 'success.main' },
        }),
        ...sx,
      }}
    >
      {label}
    </Button>
  );
}
