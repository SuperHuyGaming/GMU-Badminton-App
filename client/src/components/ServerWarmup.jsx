import { useState, useEffect, useContext } from 'react';
import PropTypes from 'prop-types';
import { Box, Typography, LinearProgress } from '@mui/material';
import { AuthContext } from '../context/AuthContext';
import { ServerStatusContext } from '../context/ServerStatusContext';

const API_URL = import.meta.env.VITE_API_URL || '';

const CONNECTING_MESSAGE = 'Connecting...';

/**
 * ServerWarmup Component
 *
 * Pings /api/status in the background until the API answers. Everyone goes straight into the
 * app; signed-in members see a slim non-blocking "Connecting..." bar until the server answers.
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

	return (
		<ServerStatusContext.Provider value={{ ready: serverReady }}>
			{!serverReady && signedIn && (
				<Box
					role="status"
					aria-live="polite"
					sx={{
						width: '100%',
						flexShrink: 0,
						bgcolor: 'background.paper',
						borderBottom: '1px solid',
						borderColor: 'divider',
						pt: 'env(safe-area-inset-top)',
					}}
				>
					<Box
						sx={{
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							px: 2,
							py: 0.5,
						}}
					>
						<Typography variant="caption" color="text.secondary">
							{CONNECTING_MESSAGE}
						</Typography>
					</Box>
					<LinearProgress
						aria-label="Connecting to server"
						sx={{ height: 2 }}
					/>
				</Box>
			)}
			{children}
		</ServerStatusContext.Provider>
	);
}

ServerWarmup.propTypes = {
    children: PropTypes.node,
};
