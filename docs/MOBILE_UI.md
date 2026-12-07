# Mobile UI rules

Below the `md` breakpoint (900px) the site is a phone app, not a narrow website. Same colours, logo and
components as desktop; different layout. Many members open it from the Home Screen, full screen.
Desktop layout must not change when working on these.

## Screen
- **One scroller per screen.** Never a scrolling box inside a scrolling page. The header and tab bar do
  not move when a list is pulled (`overscroll-behavior`).
- **Two kinds of screen.** Tab screens (Home, Community, Players, Tournaments, Messages) show the tab bar.
  Detail screens (a conversation) cover it and have a back button.
- **One title.** No page title plus card title saying the same thing, and no subtitle that explains the obvious.
- **Edge to edge lists.** Rows and feed cards touch the screen edges; text starts 16px in. No card around a list.
- Respect the safe areas. Nothing floats over content.

## Touch and type
- Targets at least 44x44px, 8px apart. List rows 56-72px. The main action is full width, near the thumb.
- Body text 16px, secondary 14px, tab labels 11px or more. Inputs 16px, or iOS zooms in.
- Spacing on a 4/8 grid: 16px sides, 12px between related things, 24px between groups.
- Press feedback is a background change. No hover lifts on touch (`@media (hover: hover)`).
- Never take over the left-edge back swipe. The back button, swipe and browser history all agree.

## Speed
- **Show what we have, then refresh.** A screen opened before shows its saved content at once.
- **Never show an empty state until the server has answered.** Use a skeleton on the first load only.
- Preload the tab screens' code after sign-in, so switching tabs shows no spinner.
- Switching back to a tab keeps its scroll position. Animate only transform and opacity, under 250ms, and
  respect reduced motion.

## Messages
- Inbox: large title, search, rows. Everything scrolls together, and the tab bar stays.
- Conversation: full screen with no tab bar; header (back, photo, name, status), messages, composer.
- It opens at the newest message with no scroll animation. Loading older messages keeps your place. A new
  message only scrolls you down if you were already at the bottom.
- The composer sits on top of the keyboard. Sending shows the bubble at once; a failure keeps the text with Retry.
- Saved messages are per account and are erased at sign-out.

Based on Apple's Human Interface Guidelines, partly by way of
[platform-design-skills](https://github.com/ehmo/platform-design-skills) (MIT).
