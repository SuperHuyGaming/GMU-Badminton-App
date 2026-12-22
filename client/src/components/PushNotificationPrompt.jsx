import { useState, useEffect } from 'react';
import { Snackbar, Button, Box, Typography, CircularProgress } from '@mui/material';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import apiFetch from '../utils/api';
import { claimSubscription } from '../utils/pushSession';
import { signedInId, urlB64ToUint8Array } from '../utils/pushUtils';
import { aboveBottomNav } from '../theme';

const PushNotificationPrompt = () => {
    const [open, setOpen] = useState(false);
    const [subscribing, setSubscribing] = useState(false);
    const [notice, setNotice] = useState("");

    useEffect(() => {
        const isSupported =
            typeof window !== 'undefined' &&
            Boolean(navigator.serviceWorker) &&
            Boolean(window.PushManager) &&
            Boolean(window.Notification);

        if (isSupported) {
            if (Notification.permission === 'default' && !localStorage.getItem('hidePushPrompt')) {
                // Wait 3 seconds so new users aren't immediately bombarded upon page load
                const timer = setTimeout(() => {
                    setOpen(true);
                }, 3000);
                return () => clearTimeout(timer);
            }
        }
    }, []);

    // Check after hooks
    if (typeof window !== 'undefined' && localStorage.getItem('hidePushPrompt') === 'true') {
        return null;
    }

    const handleDismiss = () => {
        localStorage.setItem('hidePushPrompt', 'true');
        setOpen(false);
    };

    const handleEnable = async () => {
        setSubscribing(true);
        // This can take a while, and someone else may be signed in when it finishes.
        const askedBy = signedInId();
        try {
            const permission = await Notification.requestPermission();
            if (permission === 'granted') {
                // Always ask the server: its public key must match the private key it sends with.
                let vapidKey = null;
                try {
                    const res = await apiFetch('/api/push/vapid-public-key');
                    const keyData = res?.ok ? await res.json() : null;
                    vapidKey = keyData?.publicKey || null;
                } catch (e) {
                    console.warn('[PushPrompt] Could not fetch public VAPID key:', e);
                }

                if (!vapidKey) {
                    // The server has no notification keys yet: say so, and ask again on a later visit.
                    setNotice("Notifications aren't available yet. Please try again later.");
                    return;
                }

                const registration = await navigator.serviceWorker.ready;
                const applicationServerKey = urlB64ToUint8Array(vapidKey);

                const subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: applicationServerKey
                });

                if (!(await claimSubscription(askedBy, subscription))) return;

                localStorage.setItem('hidePushPrompt', 'true');
                setOpen(false);
            } else {
                localStorage.setItem('hidePushPrompt', 'true');
                setOpen(false);
            }
        } catch (error) {
            console.error('[PushPrompt] Failed to subscribe to push notifications:', error);
            setOpen(false);
        } finally {
            setSubscribing(false);
        }
    };

    return (
        <Snackbar
            data-testid="push-notification-prompt"
            open={open}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            onClose={handleDismiss}
            sx={{
                mb: { xs: aboveBottomNav(16), md: 3 },
                zIndex: 1200,
                maxWidth: { xs: 'calc(100vw - 32px)', sm: 460 },
                width: '100%'
            }}
        >
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: { xs: 'wrap', sm: 'nowrap' },
                    gap: 1.5,
                    p: 2,
                    borderRadius: 1.5,
                    bgcolor: 'background.paper',
                    border: 1,
                    borderColor: 'divider',
                    boxShadow: 6,
                    width: '100%',
                    boxSizing: 'border-box'
                }}
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 40,
                        height: 40,
                        borderRadius: 2,
                        bgcolor: 'action.selected',
                        color: 'primary.main',
                        flexShrink: 0
                    }}
                >
                    <NotificationsActiveIcon fontSize="small" />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.primary', lineHeight: 1.3 }}>
                        Stay in the match
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25, lineHeight: 1.25 }}>
                        {notice || "Get instant alerts for messages, court challenges, and tournament openings."}
                    </Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: { xs: 'flex-end', sm: 'flex-start' }, width: { xs: '100%', sm: 'auto' }, gap: 1, flexShrink: 0 }}>
                    <Button
                        data-testid="push-enable-btn"
                        variant="contained"
                        size="small"
                        color="primary"
                        disabled={subscribing}
                        onClick={handleEnable}
                        startIcon={subscribing ? <CircularProgress size={14} color="inherit" /> : null}
                        sx={{
                            textTransform: 'none',
                            fontWeight: 600,
                            borderRadius: 2,
                            px: 1.75,
                            py: 0.5,
                            minWidth: 70,
                            minHeight: { xs: 44, sm: undefined }
                        }}
                    >
                        {subscribing ? 'Saving' : 'Enable'}
                    </Button>
                    <Button
                        data-testid="push-dismiss-btn"
                        variant="text"
                        size="small"
                        color="inherit"
                        onClick={handleDismiss}
                        sx={{
                            textTransform: 'none',
                            color: 'text.secondary',
                            borderRadius: 2,
                            px: 1.5,
                            py: 0.5,
                            minWidth: 'auto',
                            minHeight: { xs: 44, sm: undefined }
                        }}
                    >
                        Not Now
                    </Button>
                </Box>
            </Box>
        </Snackbar>
    );
};

export default PushNotificationPrompt;
