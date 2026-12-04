import { useState, useEffect, useContext } from 'react';
import PropTypes from 'prop-types';
import { Box, Typography, LinearProgress } from '@mui/material';
import { AuthContext } from '../context/AuthContext';
import { ServerStatusContext } from '../context/ServerStatusContext';

const API_URL = import.meta.env.VITE_API_URL || '';

const WARMUP_MESSAGE = 'Waking up the server, this can take up to a minute';

/**
 * ServerWarmup Component
 *
 * Pings /api/status in the background until the API answers (the free tier sleeps and takes up
 * to a minute to wake). Signed-out visitors see the public pages straight away; only signed-in
 * users, whose pages need data at once, wait on the calm loading block.
 */
export default function ServerWarmup({ children }) {
    const [serverReady, setServerReady] = useState(false);
    const signedIn = Boolean(useContext(AuthContext)?.user);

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
                timeoutId = setTimeout(pingServer, 3000);
            }
        };

        pingServer();

        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, []);

    if (serverReady || !signedIn) {
        return (
            <ServerStatusContext.Provider value={{ ready: serverReady }}>
                {children}
            </ServerStatusContext.Provider>
        );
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
                    component="img"
                    src="/logo-mark.svg"
                    alt=""
                    aria-hidden="true"
                    sx={{ width: 40, height: 40, display: 'block' }}
                />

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
                    {WARMUP_MESSAGE}
                </Typography>
            </Box>
        </Box>
    );
}

ServerWarmup.propTypes = {
    children: PropTypes.node,
};
