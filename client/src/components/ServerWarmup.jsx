import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { Box, Typography, LinearProgress } from '@mui/material';
import SportsTennisIcon from '@mui/icons-material/SportsTennis';

const API_URL = import.meta.env.VITE_API_URL || '';

const STATUS_MESSAGES = [
    'Connecting to the server…',
    'Waking up the server…',
    'Still connecting, please wait…',
    'Almost ready…',
];

/**
 * ServerWarmup Component
 *
 * Detects cold starts by pinging /api/status.
 * Shows a calm loading block while the server spins back up.
 */
export default function ServerWarmup({ children }) {
    const [serverReady, setServerReady] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [message, setMessage] = useState(STATUS_MESSAGES[0]);

    useEffect(() => {
        let cancelled = false;
        let timeoutId;

        const pingServer = async () => {
            try {
                const controller = new AbortController();
                timeoutId = setTimeout(() => controller.abort(), 5000);

                const normalizedApiUrl = API_URL.replace(/\/+$/, '');
                const res = await fetch(`${normalizedApiUrl}/api/status`, {
                    signal: controller.signal,
                });
                clearTimeout(timeoutId);

                if (res.ok && !cancelled) {
                    setServerReady(true);
                    return;
                }
            } catch {
                // Server not ready yet
            }

            if (!cancelled) {
                setAttempt((prev) => {
                    const next = prev + 1;
                    setMessage(STATUS_MESSAGES[Math.min(next, STATUS_MESSAGES.length - 1)]);
                    return next;
                });
                timeoutId = setTimeout(pingServer, 3000);
            }
        };

        pingServer();

        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, []);

    if (serverReady) {
        return children;
    }

    return (
        <Box
            sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '100vh',
                px: 3,
                bgcolor: 'background.default',
            }}
        >
            <Box
                sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                    gap: 1.5,
                    maxWidth: 280,
                }}
            >
                <Box
                    aria-hidden="true"
                    sx={{
                        width: 40,
                        height: 40,
                        borderRadius: 1,
                        bgcolor: 'primary.main',
                        color: 'primary.contrastText',
                        display: 'grid',
                        placeItems: 'center',
                    }}
                >
                    <SportsTennisIcon fontSize="small" />
                </Box>

                <Typography variant="subtitle1" color="text.primary">
                    GMU Badminton
                </Typography>

                <LinearProgress
                    sx={{
                        width: 160,
                        borderRadius: 1,
                    }}
                />

                <Typography variant="caption" color="text.secondary">
                    {message}
                </Typography>

                {attempt > 3 && (
                    <Typography variant="caption" color="text.secondary">
                        Free-tier servers take up to 60 seconds to wake up after inactivity.
                    </Typography>
                )}
            </Box>
        </Box>
    );
}

ServerWarmup.propTypes = {
    children: PropTypes.node,
};
