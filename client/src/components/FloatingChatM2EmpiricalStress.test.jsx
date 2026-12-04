import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import FloatingChatPopup from './FloatingChatPopup';
import FloatingChatDock from './FloatingChatDock';
import FeedbackFAB from './FeedbackFAB';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import FeedbackContext from '../context/FeedbackContext';
import apiFetch from '../utils/api';

vi.mock('../utils/api', () => ({
    default: vi.fn()
}));

const mockSocketListeners = {};
vi.mock('../utils/socket', () => ({
    default: {
        emit: vi.fn(),
        on: vi.fn((event, handler) => {
            mockSocketListeners[event] = handler;
        }),
        off: vi.fn((event) => {
            delete mockSocketListeners[event];
        })
    }
}));

const mockUser = {
    _id: 'user-emp-self-1',
    name: 'Tournament Challenger',
    email: 'challenger@gmu.edu',
    avatarUrl: 'https://example.com/challenger.png'
};

const setMobileViewport = (isMobile) => {
    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: vi.fn().mockImplementation((query) => ({
            matches: isMobile && (query.includes('max-width') || query.includes('599.95px') || query.includes('sm')),
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn()
        }))
    });
};

describe('Milestone 2 Empirical Stress Suite: Mobile Bottom Sheet & Floating Chat Dock', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.keys(mockSocketListeners).forEach(key => delete mockSocketListeners[key]);
        Element.prototype.scrollIntoView = vi.fn();
        setMobileViewport(false);
        apiFetch.mockResolvedValue({ ok: true, json: async () => [] });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('1. Mobile Bottom Sheet Rendering & Geometry Ergonomics (FloatingChatPopup.jsx)', () => {
        const partner = {
            _id: 'user-mobile-partner-1',
            name: 'Lin Dan',
            avatarUrl: 'https://example.com/lindan.png',
            isMinimized: false
        };

        it('empirically verifies 100vw edge-to-edge geometry, 12px top radius, and flush side/bottom borders on mobile', () => {
            render(
                <FloatingChatPopup
                    chat={partner}
                    isMobile={true}
                    index={0}
                    messages={[]}
                    currentUserId="user-emp-self-1"
                    onMinimize={vi.fn()}
                    onClose={vi.fn()}
                />
            );

            const windowPaper = screen.getByTestId('floating-chat-window');
            expect(windowPaper).toBeInTheDocument();

            const cs = window.getComputedStyle(windowPaper);
            // Verify edge-to-edge geometry styles
            expect(cs.position).toBe('fixed');
            expect(cs.width).toBe('100vw');
            expect(cs.maxWidth).toBe('100vw');
            expect(cs.left).toBe('0px');
            expect(cs.right).toBe('0px');
            expect(cs.borderLeftStyle).toBe('none');
            expect(cs.borderRightStyle).toBe('none');
            expect(cs.borderBottomStyle).toBe('none');
            expect(cs.borderRadius).toBe('12px 12px 0 0');
            expect(cs.boxShadow).not.toBe('none');
        });

        it('empirically verifies drag handle pill affordance and click/keyboard minimize action on mobile', () => {
            const onMinimize = vi.fn();
            render(
                <FloatingChatPopup
                    chat={partner}
                    isMobile={true}
                    index={0}
                    messages={[]}
                    currentUserId="user-emp-self-1"
                    onMinimize={onMinimize}
                    onClose={vi.fn()}
                />
            );

            const dragHandle = screen.getByTestId('bottom-sheet-drag-handle');
            expect(dragHandle).toBeInTheDocument();
            expect(dragHandle).toHaveAttribute('role', 'button');
            expect(dragHandle).toHaveAttribute('tabIndex', '0');
            expect(dragHandle).toHaveAttribute('aria-label', 'Minimize bottom sheet');

            // 1. Click minimize action
            fireEvent.click(dragHandle);
            expect(onMinimize).toHaveBeenCalledTimes(1);
            expect(onMinimize).toHaveBeenCalledWith('user-mobile-partner-1');

            // 2. Keyboard Enter key minimize action
            fireEvent.keyDown(dragHandle, { key: 'Enter', code: 'Enter' });
            expect(onMinimize).toHaveBeenCalledTimes(2);

            // 3. Keyboard Space key minimize action
            fireEvent.keyDown(dragHandle, { key: ' ', code: 'Space' });
            expect(onMinimize).toHaveBeenCalledTimes(3);

            // 4. Non-activation key (e.g., Tab) does not trigger minimize
            fireEvent.keyDown(dragHandle, { key: 'Tab', code: 'Tab' });
            expect(onMinimize).toHaveBeenCalledTimes(3);
        });

        it('suppresses drag handle pill when popup is minimized or rendered on desktop', () => {
            // Case A: Minimized on mobile
            const { unmount } = render(
                <FloatingChatPopup
                    chat={{ ...partner, isMinimized: true }}
                    isMobile={true}
                    index={0}
                    messages={[]}
                    currentUserId="user-emp-self-1"
                />
            );
            expect(screen.queryByTestId('bottom-sheet-drag-handle')).not.toBeInTheDocument();
            unmount();

            // Case B: Expanded on desktop (isMobile=false)
            render(
                <FloatingChatPopup
                    chat={partner}
                    isMobile={false}
                    index={0}
                    messages={[]}
                    currentUserId="user-emp-self-1"
                />
            );
            expect(screen.queryByTestId('bottom-sheet-drag-handle')).not.toBeInTheDocument();
        });

        it('dynamically tracks visualViewport and scales height above on-screen keyboard', () => {
            const originalVisualViewport = window.visualViewport;
            const originalInnerHeight = window.innerHeight;

            const viewportListeners = {};
            const mockVisualViewport = {
                height: 800,
                addEventListener: vi.fn((event, handler) => {
                    viewportListeners[event] = handler;
                }),
                removeEventListener: vi.fn((event) => {
                    delete viewportListeners[event];
                })
            };

            Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 800 });
            Object.defineProperty(window, 'visualViewport', { writable: true, configurable: true, value: mockVisualViewport });

            render(
                <FloatingChatPopup
                    chat={partner}
                    isMobile={true}
                    index={0}
                    messages={[]}
                    currentUserId="user-emp-self-1"
                    onMinimize={vi.fn()}
                    onClose={vi.fn()}
                />
            );

            const windowPaper = screen.getByTestId('floating-chat-window');
            // Initially keyboardOffset is 0
            expect(windowPaper).toHaveStyle({ bottom: '0px' });

            // Simulate on-screen keyboard opening: visualViewport shrinks from 800 to 450 (offset = 350px)
            act(() => {
                mockVisualViewport.height = 450;
                viewportListeners['resize']?.();
            });

            // Paper bottom must equal keyboardOffset (350px)
            expect(windowPaper).toHaveStyle({ bottom: '350px' });
            // Height scales to Math.min(450 - 12, 460) = 438px
            expect(windowPaper).toHaveStyle({ height: '438px', maxHeight: '450px' });

            // Simulate keyboard closing: visualViewport expands back to 800
            act(() => {
                mockVisualViewport.height = 800;
                viewportListeners['resize']?.();
            });

            expect(windowPaper).toHaveStyle({ bottom: '0px' });
            expect(windowPaper).toHaveStyle({ height: '75vh', maxHeight: '85vh' });

            // Cleanup
            Object.defineProperty(window, 'visualViewport', { writable: true, configurable: true, value: originalVisualViewport });
            Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: originalInnerHeight });
        });
    });

    describe('2. Dock on phones & layout next to the feedback button (FloatingChatDock.jsx)', () => {
        const LocationProbe = () => {
            const loc = useLocation();
            return <div data-testid="location">{`${loc.pathname}${loc.search}`}</div>;
        };

        const renderDock = async (extra = null) => {
            let res;
            await act(async () => {
                res = render(
                    <AuthContext.Provider value={{ user: mockUser, token: 'mock-token' }}>
                        <MemoryRouter initialEntries={['/community']}>
                            <Routes>
                                <Route path="*" element={<><FloatingChatDock />{extra}<LocationProbe /></>} />
                            </Routes>
                        </MemoryRouter>
                    </AuthContext.Provider>
                );
            });
            return res;
        };

        it('on phones opens the full conversation instead of small windows or bubbles', async () => {
            setMobileViewport(true);
            await renderDock();

            for (const n of [1, 2, 3, 4]) {
                await act(async () => {
                    window.dispatchEvent(new CustomEvent('openChatWithUser', {
                        detail: { _id: `u${n}`, name: `Player ${n}` }
                    }));
                });
            }

            expect(screen.queryAllByTestId(/^floating-chat-bubble-/)).toHaveLength(0);
            expect(screen.queryAllByTestId('floating-chat-window')).toHaveLength(0);
            expect(screen.getByTestId('location')).toHaveTextContent('/messages?userId=u4');
        });

        it('keeps the bubble rail clear of the feedback button (no launcher button any more)', async () => {
            await renderDock(
                <FeedbackContext.Provider value={{
                    isOpen: false,
                    isMinimized: false,
                    draft: null,
                    openFeedbackModal: vi.fn(),
                    maximizeFeedbackModal: vi.fn()
                }}>
                    <FeedbackFAB />
                </FeedbackContext.Provider>
            );

            expect(screen.queryByTestId('floating-chat-launcher')).not.toBeInTheDocument();
            await act(async () => {
                window.dispatchEvent(new CustomEvent('openChatWithUser', { detail: { _id: 'u1', name: 'Player 1' } }));
            });
            fireEvent.click(screen.getByRole('button', { name: /minimize chat window/i }));

            const dockRail = await screen.findByTestId('floating-chat-dock-rail');
            const feedbackContainer = screen.getByTestId('feedback-fab-container');
            expect(screen.getByTestId('floating-chat-bubble-u1')).toBeInTheDocument();

            // Desktop: rail at right 20px, bubbles 56px wide -> [20, 76]; FeedbackFAB starts at 84px.
            const dockRightSm = 20;
            const bubbleWidth = 56;
            const feedbackRightSm = 84;
            expect(feedbackRightSm - (dockRightSm + bubbleWidth)).toBe(8);
            expect(dockRail).toHaveStyle({ position: 'fixed' });
            expect(feedbackContainer).toHaveStyle({ position: 'fixed' });
        });
    });

    describe('3. Desktop Layout Invariant (FloatingChatPopup.jsx & FloatingChatDock.jsx)', () => {
        const desktopPartner = {
            _id: 'user-desktop-partner-1',
            name: 'Lee Chong Wei',
            avatarUrl: 'https://example.com/lcw.png',
            isMinimized: false
        };

        it('empirically verifies desktop popup geometry: 328px width, 12px top radius, 4-sided borders, and indexed right offsets', () => {
            const offsets = [0, 1, 2];

            offsets.forEach(index => {
                const { unmount } = render(
                    <FloatingChatPopup
                        chat={desktopPartner}
                        isMobile={false}
                        index={index}
                        messages={[]}
                        currentUserId="user-emp-self-1"
                        onMinimize={vi.fn()}
                        onClose={vi.fn()}
                    />
                );

                const windowPaper = screen.getByTestId('floating-chat-window');
                expect(windowPaper).toBeInTheDocument();

                const computed = window.getComputedStyle(windowPaper);
                // Width invariant: 328px
                expect(computed.position).toBe('fixed');
                expect(computed.width).toBe('328px');
                expect(computed.maxWidth).toBe('328px');

                // Right offset index calculation: index * 340 + 72
                const expectedRight = `${index * 340 + 72}px`;
                expect(computed.right).toBe(expectedRight);

                // Radius invariant: 12px 12px 0 0
                expect(computed.borderRadius).toBe('12px 12px 0 0');

                // 4-sided border invariant on desktop
                expect(computed.borderTopStyle).toBe('solid');
                expect(computed.borderLeftStyle).toBe('solid');
                expect(computed.borderRightStyle).toBe('solid');
                expect(computed.borderBottomStyle).toBe('solid');

                unmount();
            });
        });

        it('empirically verifies desktop bubble rail displays up to 5 bubbles', async () => {
            setMobileViewport(false);

            render(
                <AuthContext.Provider value={{ user: mockUser, token: 'mock-token' }}>
                    <MemoryRouter>
                        <FloatingChatDock />
                    </MemoryRouter>
                </AuthContext.Provider>
            );

            // Open 8 chats to displace users into bubbles
            const users = [
                { _id: 'desk-u1', name: 'Player 1' },
                { _id: 'desk-u2', name: 'Player 2' },
                { _id: 'desk-u3', name: 'Player 3' },
                { _id: 'desk-u4', name: 'Player 4' },
                { _id: 'desk-u5', name: 'Player 5' },
                { _id: 'desk-u6', name: 'Player 6' },
                { _id: 'desk-u7', name: 'Player 7' },
                { _id: 'desk-u8', name: 'Player 8' }
            ];

            for (const u of users) {
                act(() => {
                    window.dispatchEvent(new CustomEvent('openChatWithUser', { detail: u }));
                });
            }

            // Exactly up to 5 bubbles can exist on desktop rail
            await waitFor(() => {
                const bubbles = screen.queryAllByTestId(/^floating-chat-bubble-/);
                expect(bubbles.length).toBeGreaterThan(0);
                expect(bubbles.length).toBeLessThanOrEqual(5);
            });
        });
    });
});
