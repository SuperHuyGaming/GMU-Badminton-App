// client/src/components/ErrorBoundary.jsx
import React from 'react';
import PropTypes from 'prop-types';
import { Box, Typography, Button, Stack } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import { useFeedback } from '../context/FeedbackContext';
import { reportError } from '../utils/errorReporter';

class ErrorBoundaryInner extends React.Component {
    constructor(props) {
        super(props);
        this.state = {
            hasError: false,
            error: null,
            errorInfo: null,
        };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        this.setState({ errorInfo });
        reportError({ error, source: 'render' });
        console.error('[ErrorBoundary] Caught render exception:', error, errorInfo);
    }

    handleReload = () => {
        this.setState({ hasError: false, error: null, errorInfo: null });
        if (typeof this.props.onReset === 'function') {
            this.props.onReset();
        } else if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
            window.location.reload();
        }
    };

    handleReport = () => {
        const { feedback } = this.props;
        const { error, errorInfo } = this.state;
        const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
        const errorMessage = error?.message || 'Unknown render error';
        const componentStack = errorInfo?.componentStack || '';

        if (feedback?.openFeedbackModal) {
            feedback.openFeedbackModal({
                type: 'bug',
                severity: 'critical',
                pageUrl: currentPath,
                title: `Render Error: ${errorMessage.slice(0, 80)}`,
                description: `Error: ${errorMessage}\n\nStack:\n${componentStack.slice(0, 500)}`,
                initialData: {
                    type: 'bug',
                    severity: 'critical',
                    pageUrl: currentPath,
                    title: `Render Error: ${errorMessage.slice(0, 80)}`,
                    description: `Error: ${errorMessage}\n\nStack:\n${componentStack.slice(0, 500)}`,
                },
            });
        }
    };

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback;
            }

            const showDevDetails = Boolean(import.meta.env.DEV && this.state.error);

            return (
                <Box
                    sx={{
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        minHeight: '50vh',
                        py: 4,
                        px: 2,
                    }}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            textAlign: 'center',
                            py: 6,
                            px: 3,
                            maxWidth: 480,
                            width: '100%',
                            borderRadius: 1.5,
                            border: 1,
                            borderColor: 'divider',
                            bgcolor: 'background.paper',
                        }}
                    >
                        <Box
                            role="img"
                            aria-label="Error"
                            sx={{
                                width: 48,
                                height: 48,
                                borderRadius: '50%',
                                display: 'grid',
                                placeItems: 'center',
                                bgcolor: (theme) => alpha(theme.palette.error.main, 0.1),
                                color: 'error.main',
                                mb: 2,
                            }}
                        >
                            <ErrorOutlineOutlinedIcon fontSize="medium" />
                        </Box>

                        <Typography variant="h6" component="p" sx={{ color: 'text.primary' }}>
                            Something went wrong
                        </Typography>

                        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5, maxWidth: 400 }}>
                            This section ran into an unexpected problem. Reload the page or return home.
                        </Typography>

                        <Stack
                            direction="row"
                            spacing={1}
                            useFlexGap
                            sx={{ mt: 2.5, flexWrap: 'wrap', justifyContent: 'center' }}
                        >
                            <Button
                                variant="contained"
                                color="primary"
                                onClick={this.handleReload}
                                sx={{ minHeight: 40 }}
                            >
                                Reload page
                            </Button>

                            <Button
                                variant="outlined"
                                href="/"
                                sx={{ minHeight: 40 }}
                            >
                                Go home
                            </Button>
                        </Stack>

                        {this.props.feedback?.openFeedbackModal && (
                            <Button
                                variant="text"
                                size="small"
                                color="inherit"
                                onClick={this.handleReport}
                                sx={{ mt: 1.5, color: 'text.secondary' }}
                            >
                                Report issue
                            </Button>
                        )}

                        {showDevDetails && (
                            <Box
                                component="details"
                                sx={{
                                    mt: 2.5,
                                    width: '100%',
                                    textAlign: 'left',
                                    p: 1.5,
                                    borderRadius: 1,
                                    bgcolor: 'action.hover',
                                    border: 1,
                                    borderColor: 'divider',
                                }}
                            >
                                <Typography
                                    component="summary"
                                    variant="caption"
                                    sx={{ cursor: 'pointer', color: 'text.secondary', fontWeight: 600 }}
                                >
                                    Developer details
                                </Typography>
                                <Typography
                                    component="pre"
                                    variant="caption"
                                    sx={{
                                        mt: 1,
                                        mb: 0,
                                        whiteSpace: 'pre-wrap',
                                        wordBreak: 'break-word',
                                        fontFamily: 'monospace',
                                        color: 'text.secondary',
                                    }}
                                >
                                    {this.state.error?.message || String(this.state.error)}
                                    {this.state.errorInfo?.componentStack ? `\n${this.state.errorInfo.componentStack}` : ''}
                                </Typography>
                            </Box>
                        )}
                    </Box>
                </Box>
            );
        }

        return this.props.children;
    }
}

ErrorBoundaryInner.propTypes = {
    children: PropTypes.node,
    fallback: PropTypes.node,
    onReset: PropTypes.func,
    feedback: PropTypes.object,
};

export default function ErrorBoundary({ children, fallback, onReset }) {
    const feedback = useFeedback();
    return (
        <ErrorBoundaryInner feedback={feedback} fallback={fallback} onReset={onReset}>
            {children}
        </ErrorBoundaryInner>
    );
}

ErrorBoundary.propTypes = {
    children: PropTypes.node,
    fallback: PropTypes.node,
    onReset: PropTypes.func,
};
