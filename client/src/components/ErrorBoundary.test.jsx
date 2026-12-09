import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ErrorBoundary from './ErrorBoundary';
import { reportError } from '../utils/errorReporter';

const mockOpenFeedbackModal = vi.fn();

vi.mock('../utils/errorReporter', () => ({
    reportError: vi.fn(),
}));

vi.mock('../context/FeedbackContext', () => ({
    useFeedback: () => ({
        openFeedbackModal: mockOpenFeedbackModal,
        isFeedbackModalOpen: false,
        activeTab: 'feedback',
        draftFeedback: {}
    })
}));

const BrokenComponent = () => {
    throw new Error('Test crash in component');
};

const WorkingComponent = () => <div>Normal Working Screen</div>;

describe('ErrorBoundary Component', () => {
    const originalConsoleError = console.error;

    beforeEach(() => {
        vi.clearAllMocks();
        // Suppress expected React boundary error logging
        console.error = vi.fn();
    });

    afterEach(() => {
        console.error = originalConsoleError;
    });

    it('renders children when there are no errors', () => {
        render(
            <ErrorBoundary>
                <WorkingComponent />
            </ErrorBoundary>
        );

        expect(screen.getByText('Normal Working Screen')).toBeInTheDocument();
    });

    it('catches render error and displays graceful UI fallback with triggers', () => {
        render(
            <ErrorBoundary>
                <BrokenComponent />
            </ErrorBoundary>
        );

        expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
        expect(screen.getByText(/This section ran into an unexpected problem/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /reload page/i })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /go home/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /report issue/i })).toBeInTheDocument();
    });

    it('supports custom fallback node when provided', () => {
        render(
            <ErrorBoundary fallback={<div>Custom Error Fallback</div>}>
                <BrokenComponent />
            </ErrorBoundary>
        );

        expect(screen.getByText('Custom Error Fallback')).toBeInTheDocument();
    });

    it('calls onReset when Reload page button is clicked', () => {
        const onResetMock = vi.fn();
        render(
            <ErrorBoundary onReset={onResetMock}>
                <BrokenComponent />
            </ErrorBoundary>
        );

        const reloadBtn = screen.getByRole('button', { name: /reload page/i });
        fireEvent.click(reloadBtn);

        expect(onResetMock).toHaveBeenCalledTimes(1);
    });

    it('opens feedback modal with prefilled error details when Report issue is clicked', () => {
        render(
            <ErrorBoundary>
                <BrokenComponent />
            </ErrorBoundary>
        );

        const reportBtn = screen.getByRole('button', { name: /report issue/i });
        fireEvent.click(reportBtn);

        expect(mockOpenFeedbackModal).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'bug',
                severity: 'critical',
                title: expect.stringContaining('Test crash in component'),
                description: expect.stringContaining('Test crash in component'),
                initialData: expect.objectContaining({
                    type: 'bug',
                    severity: 'critical',
                    title: expect.stringContaining('Test crash in component'),
                    description: expect.stringContaining('Test crash in component'),
                })
            })
        );
    });

    it('automatically reports caught render errors via reportError', () => {
        render(
            <ErrorBoundary>
                <BrokenComponent />
            </ErrorBoundary>
        );

        expect(reportError).toHaveBeenCalledWith({
            error: expect.objectContaining({ message: 'Test crash in component' }),
            source: 'render',
        });
    });
});
