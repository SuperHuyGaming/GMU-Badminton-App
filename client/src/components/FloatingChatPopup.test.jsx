import { act, render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import FloatingChatPopup from './FloatingChatPopup';

describe('FloatingChatPopup Component', () => {
    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn();
    });

    const mockPartner = {
        _id: 'user-partner-1',
        name: 'Jordan Smith',
        avatarUrl: 'https://example.com/jordan.png',
        isMinimized: false
    };

    const mockMessages = [
        { _id: 'm1', content: 'Ready for singles?', sender: { _id: 'user-partner-1' } }
    ];

    it('renders partner name, online status, and message history', () => {
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={mockMessages}
                currentUserId="user-self-1"
                isOnline={true}
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );
        expect(screen.getByText('Jordan Smith')).toBeInTheDocument();
        expect(screen.getByText('Active now')).toBeInTheDocument();
        expect(screen.getByText('Ready for singles?')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('Aa')).toBeInTheDocument();
    });

    it('keeps the history but replaces the message box when the account was deleted', () => {
        render(
            <FloatingChatPopup
                chat={{ _id: 'gone-1', name: 'Unavailable user', unavailable: true, isMinimized: false }}
                messages={[{ _id: 'm9', content: 'See you Friday', sender: { _id: 'gone-1' } }]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );
        expect(screen.getByText('See you Friday')).toBeInTheDocument();
        expect(screen.getByText("This account is no longer available. You can't reply.")).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Aa')).toBeNull();
    });

    it('renders in collapsed state when isMinimized is true', () => {
        const minimizedPartner = { ...mockPartner, isMinimized: true };
        render(
            <FloatingChatPopup
                chat={minimizedPartner}
                messages={mockMessages}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );
        expect(screen.getByText('Jordan Smith')).toBeInTheDocument();
        // Message thread and input composer should not be visible when minimized
        expect(screen.queryByPlaceholderText('Aa')).not.toBeInTheDocument();
        expect(screen.queryByText('Ready for singles?')).not.toBeInTheDocument();
    });

    it('triggers onMinimize when clicking the header bar of a minimized popup', () => {
        const onMinimize = vi.fn();
        const minimizedPartner = { ...mockPartner, isMinimized: true };
        render(
            <FloatingChatPopup
                chat={minimizedPartner}
                messages={[]}
                currentUserId="user-self-1"
                onMinimize={onMinimize}
                onClose={vi.fn()}
            />
        );
        fireEvent.click(screen.getByText('Jordan Smith'));
        expect(onMinimize).toHaveBeenCalledWith('user-partner-1');
    });

    it('triggers onMinimize and onClose when action buttons are clicked', () => {
        const onMinimize = vi.fn();
        const onClose = vi.fn();
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[]}
                currentUserId="user-self-1"
                onMinimize={onMinimize}
                onClose={onClose}
                onSendMessage={vi.fn()}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /minimize chat window/i }));
        expect(onMinimize).toHaveBeenCalledWith('user-partner-1');

        fireEvent.click(screen.getByRole('button', { name: /close chat window/i }));
        expect(onClose).toHaveBeenCalledWith('user-partner-1');
    });

    it('submits typed message via onSendMessage callback', () => {
        const onSendMessage = vi.fn();
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={onSendMessage}
            />
        );
        const input = screen.getByPlaceholderText('Aa');
        fireEvent.change(input, { target: { value: 'Doubles tonight?' } });
        fireEvent.click(screen.getByRole('button', { name: /send message/i }));
        expect(onSendMessage).toHaveBeenCalledWith('user-partner-1', 'Doubles tonight?');
    });

    it('the New message window shows a To: search over people, and picking one is reported', () => {
        const onSelect = vi.fn();
        render(
            <FloatingChatPopup
                chat={{ _id: 'new-message', name: 'New message', isNewMessage: true }}
                communityMembers={[
                    { _id: 'm1', name: 'Taylor Lee', skillLevel: 'Intermediate' }
                ]}
                currentUserId="user-self-1"
                onSelectCommunityMember={onSelect}
                onMinimize={vi.fn()}
                onClose={vi.fn()}
            />
        );
        expect(screen.getByRole('heading', { name: 'New message' })).toBeInTheDocument();
        expect(screen.getByRole('combobox', { name: 'To' })).toHaveFocus();
        expect(screen.queryByPlaceholderText('Aa')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /minimize chat window/i })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /chat with taylor lee/i }));
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ _id: 'm1' }));
    });

    it('the name in the header opens a menu with View profile', () => {
        const onViewProfile = vi.fn();
        render(
            <FloatingChatPopup
                chat={mockPartner}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onViewProfile={onViewProfile}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /options for jordan smith/i }));
        fireEvent.click(screen.getByRole('menuitem', { name: 'View profile' }));
        expect(onViewProfile).toHaveBeenCalledWith('user-partner-1');
    });

    it('puts time dividers between bursts and "Sent ... ago" under my last message', () => {
        const now = Date.now();
        const iso = (minsAgo) => new Date(now - minsAgo * 60 * 1000).toISOString();
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[
                    { _id: 'a', content: 'Court 2 at 7?', sender: { _id: 'user-partner-1' }, createdAt: iso(120) },
                    { _id: 'b', content: 'Sounds good', sender: { _id: 'user-self-1' }, createdAt: iso(118) },
                    { _id: 'c', content: 'Bring shuttles', sender: { _id: 'user-self-1' }, createdAt: iso(2) }
                ]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );
        // Two bursts (2h apart) -> two dividers; the 2-minute gap inside the first burst adds none.
        const dividers = screen.getAllByText(/^\d{1,2}:\d{2} (AM|PM)$|, \d{1,2}:\d{2} (AM|PM)$/);
        expect(dividers).toHaveLength(2);
        expect(screen.getByText('Sent 2m ago')).toBeInTheDocument();
    });

    it('sends quick thumbs-up (👍) when clicking thumbs-up button with empty input', () => {
        const onSendMessage = vi.fn();
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={onSendMessage}
            />
        );
        const thumbsUpBtn = screen.getByRole('button', { name: /send a thumbs-up/i });
        expect(thumbsUpBtn).toBeInTheDocument();
        fireEvent.click(thumbsUpBtn);
        expect(onSendMessage).toHaveBeenCalledWith('user-partner-1', '👍');
    });

    it('renders partner avatar alongside incoming messages and large 👍 for thumbs-up', () => {
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[
                    { _id: 'm1', content: 'See you on court!', sender: { _id: 'user-partner-1' } },
                    { _id: 'm2', content: '👍', sender: { _id: 'user-self-1' } }
                ]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );
        expect(screen.getByText('See you on court!')).toBeInTheDocument();
        expect(screen.getByText('👍')).toBeInTheDocument();
        // Partner mini avatar next to their message (decorative: the header names the person)
        const message = screen.getByText('See you on court!').closest('div').parentElement;
        expect(message.querySelector('.MuiAvatar-root')).not.toBeNull();
    });

    it('renders photo messages as clickable thumbnails that open the full-page lightbox instead of raw URLs', () => {
        const photoUrl = 'https://res.cloudinary.com/demo/image/upload/v1/doubles.jpg';
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[
                    { _id: 'm-img', content: photoUrl, isPhoto: true, sender: { _id: 'user-partner-1' } }
                ]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );

        expect(screen.queryByText(photoUrl)).not.toBeInTheDocument();
        const photoBtn = screen.getByRole('button', { name: /view photo from jordan smith/i });
        fireEvent.click(photoBtn);

        const lightboxImg = screen.getByAltText('Media attachment 1');
        expect(lightboxImg).toHaveAttribute('src', photoUrl);

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByAltText('Media attachment 1')).not.toBeInTheDocument();
    });

    it('keeps a picture address from anywhere else a link and never loads it', () => {
        const content = 'https://res.cloudinary.com/someone-else/image/upload/v1/pixel.png';
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[{ _id: 'm-far', content, sender: { _id: 'user-partner-1' } }]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );
        expect(screen.getByRole('link', { name: content })).toHaveAttribute('href', content);
        expect(document.querySelector(`img[src="${content}"]`)).toBeNull();
        expect(screen.queryByRole('button', { name: /view photo/i })).not.toBeInTheDocument();
    });

    it('shows <3 as typed', () => {
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[{ _id: 'm-heart', content: 'I &lt;3 this', sender: { _id: 'user-partner-1' } }]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );
        expect(screen.getByText('I <3 this')).toBeInTheDocument();
    });

    it('keeps ordinary links clickable inside floating chat messages', () => {
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[
                    { _id: 'm-link', content: 'Hours: https://recreation.gmu.edu/facilities-hours/', sender: { _id: 'user-partner-1' } }
                ]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
            />
        );

        const link = screen.getByRole('link', { name: 'https://recreation.gmu.edu/facilities-hours/' });
        expect(link).toHaveAttribute('href', 'https://recreation.gmu.edu/facilities-hours/');
        expect(link).toHaveAttribute('target', '_blank');
    });

    it('blocks composing Enter from submitting the single-line form without preventing non-Enter keys', () => {
        const onSendMessage = vi.fn();
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={onSendMessage}
            />
        );

        const input = screen.getByRole('textbox', { name: 'Type a message' });
        fireEvent.change(input, { target: { value: 'tin nhắn' } });

        const composingEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
        input.dispatchEvent(composingEnter);
        expect(composingEnter.defaultPrevented).toBe(true);

        const safariEnter = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true, isComposing: false });
        input.dispatchEvent(safariEnter);
        expect(safariEnter.defaultPrevented).toBe(true);

        const composingLetter = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true, isComposing: true });
        input.dispatchEvent(composingLetter);
        expect(composingLetter.defaultPrevented).toBe(false);

        expect(onSendMessage).not.toHaveBeenCalled();
    });

    it('commits composing text on Send click, avoids blur on normal send, deduplicates rapid submits, and allows resending same text', () => {
        const onSendMessage = vi.fn();
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={onSendMessage}
            />
        );

        const input = screen.getByRole('textbox', { name: 'Type a message' });
        act(() => {
            input.focus();
        });

        fireEvent.compositionStart(input);
        fireEvent.change(input, { target: { value: 'tin nh' } });
        input.addEventListener('blur', () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'tin nhắn');
            input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'nhắn' }));
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }, { once: true });

        fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
        expect(onSendMessage).toHaveBeenCalledTimes(1);
        expect(onSendMessage).toHaveBeenLastCalledWith('user-partner-1', 'tin nhắn');
        expect(input.value).toBe('');
        expect(document.activeElement).toBe(input);

        // Normal send does not blur and two submits before re-render send once
        const blurSpy = vi.spyOn(input, 'blur');
        fireEvent.change(input, { target: { value: 'tin nhắn' } });
        const form = input.closest('form');
        act(() => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        expect(blurSpy).not.toHaveBeenCalled();
        expect(onSendMessage).toHaveBeenCalledTimes(2);
        expect(onSendMessage).toHaveBeenLastCalledWith('user-partner-1', 'tin nhắn');
        expect(input.value).toBe('');
    });

    it('shows a failed message with a retry button that calls onRetryMessage', () => {
        const onRetryMessage = vi.fn();
        const failed = { _id: 'temp-1', content: 'Did not send', sender: { _id: 'user-self-1' }, status: 'failed' };
        render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[failed]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={vi.fn()}
                onRetryMessage={onRetryMessage}
            />
        );

        expect(screen.getByText('Did not send')).toBeInTheDocument();
        const retryBtn = screen.getByRole('button', { name: 'Not sent. Tap to retry' });
        fireEvent.click(retryBtn);
        expect(onRetryMessage).toHaveBeenCalledWith('user-partner-1', failed);
    });

    it('passes a picked photo to onUploadPhoto instead of sending fake [Image: ...] text', () => {
        const onSendMessage = vi.fn();
        const onUploadPhoto = vi.fn();
        const { container } = render(
            <FloatingChatPopup
                chat={mockPartner}
                messages={[]}
                currentUserId="user-self-1"
                onMinimize={vi.fn()}
                onClose={vi.fn()}
                onSendMessage={onSendMessage}
                onUploadPhoto={onUploadPhoto}
            />
        );

        const fileInput = container.querySelector('input[type="file"]');
        const photo = new File(['img'], 'court.jpg', { type: 'image/jpeg' });
        fireEvent.change(fileInput, { target: { files: [photo] } });

        expect(onUploadPhoto).toHaveBeenCalledWith('user-partner-1', photo);
        expect(onSendMessage).not.toHaveBeenCalled();
    });
});
