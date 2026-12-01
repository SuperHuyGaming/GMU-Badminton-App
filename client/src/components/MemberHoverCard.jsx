import { useState, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import {
  Popover,
  Box,
  Typography,
  Avatar,
  Chip,
  Button,
  Divider,
  Badge,
  CircularProgress,
} from '@mui/material';
import ChatBubbleOutlinedIcon from '@mui/icons-material/ChatBubbleOutlined';
import SportsScoreIcon from '@mui/icons-material/SportsScore';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import WhatshotIcon from '@mui/icons-material/Whatshot';
import apiFetch from '../utils/api';
import FriendActionButton from './FriendActionButton';

// Short-lived client-side cache so re-hovering a member renders instantly.
// Entries are scoped to the signed-in viewer (friendship status and privacy are
// viewer-specific) and expire so presence / check-in data does not go stale.
const MEMBER_CARD_CACHE_TTL_MS = 60 * 1000;
const memberCardCache = new Map();

function getViewerId() {
  try {
    const stored = JSON.parse(localStorage.getItem('user') || 'null');
    return String(stored?._id || stored?.id || 'anonymous');
  } catch {
    return 'anonymous';
  }
}

function getCacheKey(memberId) {
  return `${getViewerId()}:${memberId}`;
}

function readCachedCard(memberId) {
  if (!memberId) return null;
  const key = getCacheKey(memberId);
  const entry = memberCardCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > MEMBER_CARD_CACHE_TTL_MS) {
    memberCardCache.delete(key);
    return null;
  }
  return entry.data;
}

function writeCachedCard(memberId, data) {
  memberCardCache.set(getCacheKey(memberId), { data, cachedAt: Date.now() });
}

function isActiveCheckIn(checkIn) {
  if (!checkIn?.courtNumber) return false;
  if (!checkIn.expiresAt) return true;
  return new Date(checkIn.expiresAt).getTime() > Date.now();
}

// Props supplied by the parent (e.g. live presence) win over cached/fetched data.
function withoutUndefined(obj) {
  if (!obj) return {};
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

const DEFAULT_BIOS = new Set(["i'm ready to play!", 'ready to play!']);

function getDisplayBio(rawBio) {
  const trimmed = typeof rawBio === 'string' ? rawBio.trim() : '';
  if (!trimmed || DEFAULT_BIOS.has(trimmed.toLowerCase())) return '';
  return trimmed;
}

export default function MemberHoverCard({
  userId,
  user: initialUser = null,
  children,
  disabled = false,
  placement = 'bottom',
}) {
  const [anchorEl, setAnchorEl] = useState(null);
  const [fetchedUser, setFetchedUser] = useState(() => readCachedCard(userId));
  const [isLoading, setIsLoading] = useState(false);

  const hoverTimerRef = useRef(null);
  const leaveTimerRef = useRef(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
    };
  }, []);

  const fetchMemberCard = useCallback(async () => {
    if (!userId) return;
    const cached = readCachedCard(userId);
    if (cached) {
      setFetchedUser(cached);
      return;
    }

    setIsLoading(true);
    try {
      const res = await apiFetch(`/api/forum/members/${userId}/card`);
      if (res && res.ok) {
        const data = await res.json();
        if (data?.user && isMountedRef.current) {
          writeCachedCard(userId, data.user);
          setFetchedUser(data.user);
        }
      }
    } catch {
      // Silently fall back to initial user data on fetch error
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [userId]);

  const handleOpen = (event) => {
    if (disabled || !userId) return;
    const currentTarget = event.currentTarget;
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }

    hoverTimerRef.current = setTimeout(() => {
      setAnchorEl(currentTarget);
      fetchMemberCard();
    }, 280);
  };

  const handleClose = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }

    leaveTimerRef.current = setTimeout(() => {
      setAnchorEl(null);
    }, 200);
  };

  const handlePopoverMouseEnter = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const handlePopoverMouseLeave = () => {
    leaveTimerRef.current = setTimeout(() => {
      setAnchorEl(null);
    }, 200);
  };

  const handleOpenChat = (e) => {
    e.stopPropagation();
    setAnchorEl(null);
    if (userData || userId) {
      const chatTarget = userData || { _id: userId, name: 'Club Member' };
      window.dispatchEvent(
        new CustomEvent('openChatWithUser', { detail: chatTarget })
      );
    }
  };

  const handleChallenge = (e) => {
    e.stopPropagation();
    setAnchorEl(null);
    const eventDetail = userData || { _id: userId, name: 'Club Member' };
    window.dispatchEvent(
      new CustomEvent('challengeUser', { detail: eventDetail })
    );
  };

  const userData = fetchedUser || initialUser
    ? { ...(fetchedUser || {}), ...withoutUndefined(initialUser) }
    : null;
  const propOnline = initialUser?.isOnline ?? initialUser?.online;
  const isOpen = Boolean(anchorEl);
  const isOnline = Boolean(propOnline ?? (userData?.isOnline || userData?.online));
  const displayName = userData?.name || 'Club Member';
  const roleLabel = userData?.role === 'admin' ? 'Club Exec' : (userData?.role || 'Member');
  const skillLabel = userData?.skillLevel || 'Intermediate';
  const singlesElo = userData?.singlesElo || 1200;
  const doublesElo = userData?.doublesElo || 1200;
  const bio = getDisplayBio(userData?.bio);
  const courtCheckIn = isActiveCheckIn(userData?.currentCourtCheckIn)
    ? userData.currentCourtCheckIn
    : null;

  return (
    <>
      <Box
        component="span"
        onMouseEnter={handleOpen}
        onMouseLeave={handleClose}
        onFocus={handleOpen}
        onBlur={handleClose}
        sx={{ display: 'inline-flex', verticalAlign: 'middle', cursor: 'pointer' }}
        data-testid="member-hover-card-trigger"
      >
        {children}
      </Box>

      <Popover
        id={isOpen ? `member-hover-popover-${userId}` : undefined}
        open={isOpen}
        anchorEl={anchorEl}
        anchorOrigin={{
          vertical: placement === 'top' ? 'top' : 'bottom',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: placement === 'top' ? 'bottom' : 'top',
          horizontal: 'center',
        }}
        onClose={() => setAnchorEl(null)}
        disableRestoreFocus
        disableAutoFocus
        disableEnforceFocus
        disableScrollLock
        sx={{ pointerEvents: 'none' }}
        slotProps={{
          paper: {
            onMouseEnter: handlePopoverMouseEnter,
            onMouseLeave: handlePopoverMouseLeave,
            sx: {
              pointerEvents: 'auto',
              p: 2,
              width: 300,
              maxWidth: '90vw',
              borderRadius: 1.5,
              border: 1,
              borderColor: 'divider',
              boxShadow: 4,
              bgcolor: 'background.paper',
              mt: placement === 'top' ? 0 : 1,
              mb: placement === 'top' ? 1 : 0,
            },
          },
        }}
      >
        <Box data-testid="member-hover-card-popover">
          {isLoading && !userData ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
              <CircularProgress size={24} />
            </Box>
          ) : (
            <Box>
            {/* Header: Avatar, Name, Presence & Role */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
              <Badge
                overlap="circular"
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                variant="dot"
                color={isOnline ? 'success' : 'default'}
                sx={{
                  '& .MuiBadge-badge': {
                    bgcolor: isOnline ? 'success.main' : 'text.disabled',
                    border: '2px solid',
                    borderColor: 'background.paper',
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                  },
                }}
              >
                <Avatar
                  src={userData?.profilePic}
                  alt={displayName}
                  sx={{ width: 48, height: 48 }}
                >
                  {displayName.charAt(0).toUpperCase()}
                </Avatar>
              </Badge>

              <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                <Typography
                  variant="subtitle1"
                  noWrap
                  sx={{ color: 'text.primary' }}
                >
                  {displayName}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.5, flexWrap: 'wrap' }}>
                  <Chip
                    label={skillLabel}
                    size="small"
                    color="primary"
                    variant="outlined"
                  />
                  <Chip
                    label={roleLabel}
                    size="small"
                    sx={{ bgcolor: 'action.hover' }}
                  />
                </Box>
              </Box>
            </Box>

            {/* Bio */}
            {bio && (
              <Typography
                variant="body2"
                color="text.secondary"
                noWrap
                sx={{ mb: 1.5 }}
              >
                {bio}
              </Typography>
            )}

            {/* Active Physical Court Status if Checked In */}
            {courtCheckIn?.courtNumber && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  mb: 1.5,
                  px: 1,
                  py: 0.75,
                  borderRadius: 1,
                  bgcolor: 'action.selected',
                  color: 'primary.main',
                }}
              >
                <LocationOnIcon sx={{ fontSize: 16 }} />
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  Checked in at RAC Court {courtCheckIn.courtNumber}
                </Typography>
              </Box>
            )}

            {/* Quick Stats: Elo & Win Streak */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 1,
                p: 1.5,
                borderRadius: 1,
                bgcolor: 'action.hover',
                mb: 2,
              }}
            >
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  Singles Elo
                </Typography>
                <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                  {singlesElo}
                </Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  Doubles Elo
                </Typography>
                <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                  {doublesElo}
                </Typography>
              </Box>
              {userData?.stats?.winStreak !== undefined && userData.stats.winStreak > 0 && (
                <Box sx={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
                  <WhatshotIcon sx={{ fontSize: 16, color: 'error.main' }} />
                  <Typography variant="caption" sx={{ fontWeight: 600, color: 'error.main' }}>
                    {userData.stats.winStreak} Match Win Streak!
                  </Typography>
                </Box>
              )}
            </Box>

            <Divider sx={{ mb: 1.5 }} />

            {/* Actions: FriendActionButton + Message + Challenge */}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {userData?.friendshipStatus !== 'self' && (
                <FriendActionButton
                  targetUserId={userId}
                  targetUserName={displayName}
                  initialStatus={userData?.friendshipStatus || 'none'}
                  fullWidth
                  size="small"
                />
              )}

              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button
                  variant="outlined"
                  size="small"
                  fullWidth
                  startIcon={<ChatBubbleOutlinedIcon fontSize="small" />}
                  onClick={handleOpenChat}
                  aria-label={`Message ${displayName}`}
                  sx={{ minHeight: { xs: 40, sm: undefined } }}
                >
                  Message
                </Button>
                <Button
                  variant="outlined"
                  color="warning"
                  size="small"
                  fullWidth
                  startIcon={<SportsScoreIcon fontSize="small" />}
                  onClick={handleChallenge}
                  aria-label={`Challenge ${displayName}`}
                  sx={{ minHeight: { xs: 40, sm: undefined } }}
                >
                  Challenge
                </Button>
              </Box>
            </Box>
          </Box>
        )}
        </Box>
      </Popover>
    </>
  );
}

MemberHoverCard.propTypes = {
  userId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  user: PropTypes.shape({
    _id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    name: PropTypes.string,
    profilePic: PropTypes.string,
    role: PropTypes.string,
    skillLevel: PropTypes.string,
    bio: PropTypes.string,
    isOnline: PropTypes.bool,
    online: PropTypes.bool,
    singlesElo: PropTypes.number,
    doublesElo: PropTypes.number,
    friendshipStatus: PropTypes.string,
    currentCourtCheckIn: PropTypes.shape({
      courtNumber: PropTypes.number,
      expiresAt: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
    }),
    stats: PropTypes.shape({
      winStreak: PropTypes.number,
      winRate: PropTypes.number,
      totalMatches: PropTypes.number,
    }),
  }),
  children: PropTypes.node.isRequired,
  disabled: PropTypes.bool,
  placement: PropTypes.oneOf(['top', 'bottom']),
};
