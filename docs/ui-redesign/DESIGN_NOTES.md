# UI Redesign Sprint — Design Notes

## Final report

**Where:** every change is on `develop`, pushed after each verified step. Milestone "UI Redesign Sprint" (#6): **16 of 16 issues closed.** Before/after captures: `docs/ui-redesign/before/` and `docs/ui-redesign/after/` (same 11 screens, 1440 and 390 side by side).

**What changed per screen**
- **Theme + shell:** one MUI theme (`client/src/theme`): Mason green + neutral greys, 8px grid, 8/12px radius, light shadows, no glass or bouncy hovers. White app bar, desktop side nav (with unread badge and an Admin section), phone bottom nav, PageHeader, one EmptyState, skip link, route-keyed error boundary.
- **Community:** neutral post tags, quiet cards, MUI icons in menus, Saved filter chip, comment panel on a card surface.
- **Home (Dashboard):** PageHeader with Log match / Find players / Tournaments; court status, rating and recent matches beside a club-updates panel.
- **Tournaments, Players, Profile, Messages, Leaderboard, Search, Admin + Tournament approvals, Landing, Auth, 404:** all on the theme and PageHeader; no emoji icons, gradients or giant heroes; checked in Chrome at 1440 and 390.
- **Dialogs, prompts and shared states:** one dialog family (full screen on phones for forms); pending-match confirmations inline at the top of the page; floating controls clear the bottom nav and the iOS home indicator.

**Checks**
- Client Vitest 70 files / 856 tests pass; lint and a11y lint clean; production build passes.
- Server Jest 82 suites / 1236 tests pass (after the date fix below).
- Two-bot harness (real browser, in-memory DB): **67/67**.
- No horizontal overflow at 390px on 11 routes; dark mode checked.
- Code review (medium) over the sprint: 7 findings, all fixed in `83e9535`.

**CI**
- `develop` was red from a backend test with fixed dates that had passed (`challenger_m6_link_stress` 3.3). Fixed in `64e45ed` with relative dates.
- That let CI reach the Playwright e2e step, where 5 specs still expected the old copy. Updated in `8f4d3fa`.

**Not done**
- `simplify` was not run (skipped to save quota; the code review covered correctness).
- `CourtQueueViewer.jsx` and `UmpireDigitalPad.jsx` were not restyled. No page imports them, so users never see them.
- Playwright e2e was not run locally (its config starts the API with `server/.env`); CI runs it.

## Setup

- **Stack:** React 19 + Vite 8 + MUI 9 (already installed) + framer-motion + react-router 7.
- **Path taken:** the app is React and already uses MUI, so this sprint consolidates everything onto **one MUI theme** (`client/src/theme/`) and a shared app shell, rather than adding MUI.
- **How it was run locally:** `cd test-automation/two-bots && API_PORT=5299 WEB_PORT=5275 node run-all.cjs --serve` — in-memory MongoDB + API + Vite. No real database, env or secrets were touched. Demo data was seeded into the in-memory DB only (4 players, 2 posts, 3 tournaments).
- **Deploys:** `render.yaml` deploys production from `main` only. A push to `develop` runs CI (`ci.yml`) but deploys nothing.
- **Viewport checks:** the Chrome window is maximised at 2048 CSS px, so every check loads the route inside two same-origin iframes sized exactly 1440×900 and 390×844.

## Decisions

| Decision | Why |
|---|---|
| Consolidate on MUI, no new component library | MUI 9 is already a dependency and used on every screen. |
| One theme module in `client/src/theme/` replacing the inline `createAppTheme` in `App.jsx` | One source of truth for palette, type, spacing, radius, shadows; `App.jsx` keeps re-exporting `createAppTheme` so tests keep working. |
| Brand colour: Mason green `#006633`, neutrals from a cool grey scale; Mason gold kept only as a small accent (badges/avatars), never on buttons | One brand colour + greys, per the brief; gold buttons in the app bar fought with the primary action. |
| Remove glassmorphism (`backdropFilter`, translucent paper), bouncy easing, scale-on-hover IconButtons, 4px lift on every Card | All on the "AI-looking" list; the taste skill caps hover lift at 2px and only on linked cards. |
| Radius 8px for controls, 12px for cards/dialogs | Brief says 8–12px. |
| Font: Inter stays (already loaded), type scale tightened (page title 24/28px, section 18px, body 14–15px) | Product apps (FB/Reddit pattern) use compact type; current 56px headings read like a landing page. |
| App shell: sticky top app bar + left nav rail on ≥md (1200px+: full side nav), bottom navigation on phones | Brief: side nav on desktop, bottom nav on mobile. |
| Admin links move from yellow app-bar buttons into the side nav / account menu | Two loud yellow buttons in the bar were the strongest "unfinished" signal. |
| Feeds/lists use a centred column (max 680px) with side panels at ≥lg | FB/Reddit layout pattern from the brief. |
| `Landing.jsx` restyled to the app system, **not** run through design-taste-frontend's full gate workflow | It is the logged-out front door inside the app shell, not a standalone marketing site; the gate's photo-per-section rules don't fit a club app. Its type/colour/hover guidance is applied. |
| Did not run the to-tickets "quiz the user" step | User is away and asked for no questions; breakdown is logged in the milestone instead. |
| Skipped setup-matt-pocock-skills | It writes repo config the user didn't ask for; GitHub Issues + milestone is the tracker. |
| Seeded admin is `jordan@gmu.edu` (in-memory DB only) | The first seed account was rejected by validation; irrelevant outside the local run. |

## Before — problems per screen

Before GIFs: `docs/ui-redesign/before/`.

**Global / shell**
- Theme lives inline in `App.jsx`; ~700 hard-coded hex/rgba values across components (EmptyState 129, Landing 118, NotFound 90, Navbar 80, PostCard 60 …).
- Glassmorphism: translucent `Paper` with `backdropFilter: blur(20px)` everywhere, blurred app bar.
- Bouncy micro-interactions: IconButtons scale 1.1, Chips lift, FAB rotates, every Card lifts 4px on hover (even non-clickable ones).
- `index.css` still carries the Vite template's purple tokens (`--accent: #7c3aed`) and 56px h1 styles.
- App bar: pill search, nav links centred, two yellow/gold "Admin Panel" / "Tournament Approvals" buttons in the bar.
- No side navigation; phones get a hamburger drawer only.
- Page transitions fade/scale out for ~1s → blank frames between routes.
- Horizontal scrollbar on several pages (page wider than viewport).
- "Stay in the match" push prompt floats over page content at every route; feedback + chat FABs stack on top of it.
- Page titles inconsistent: some 56px centred heroes, some plain h5, some none.

**Landing (logged out `/`)** — 3D racket hero (giant hero), centred everything, emoji icons in feature cards (racket, trophy, speech bubble, picture), orphan 4th card on its own row, glowing pill CTA.

**Auth** — "Welcome Back" centred card is fine structurally; uppercase tabs and button, heavy title.

**Dashboard** — green gradient "Welcome back, Jordan Patel!" banner; content column ~60% width with empty right side; court-status card styled differently from other cards; on phone the banner fills the first screen.

**Community** — layout is close (3 columns) but chip filter row overflows on phone, action labels wrap ("Commen/t"), emoji in filter chips, cards lift on hover though they aren't links.

**Players** — 40px "Community Directory" title, emoji meta icons (school, racket), cards with two competing buttons, filter row scrolls sideways on phone.

**Profile** — huge gold avatar, very tall grey cover, stats in mismatched boxes.

**Messages** — no page header, empty states are bare grey text, conversation list fixed width with no hierarchy.

**Leaderboard** — centred hero card with 40px title, "Advanced Filters" with sparkle icon, table header in solid green band; on phone the hero fills the first screen.

**Tournaments** — 48px title wrapping to 3 lines on phone; toolbar with 5 differently styled buttons including a red "Clear & Reset"; dark green flyer placeholders with emoji.

**Search** — yellow Search button, filters sidebar stacks above results on phone, illustrated magnifier empty state.

**Admin** — "Admin Tab" centred title, emoji section icons, horizontal overflow on phone.

**404** — 3D court illustration, gradient "404" text, "Shuttlecock Out of Bounds!" copy.

## Plan (sprint issues)

See GitHub milestone "UI Redesign Sprint". Order: theme → shell/navigation → Community → Dashboard → Tournaments → Players → Profile → Messages → Leaderboard → Search → Auth/Landing/404 → Admin → states → mobile → accessibility.

## Progress log

- Sprint set up: before GIFs recorded, problems listed, milestone #6 with issues #218–#233 created (theme #218, shell #219, nav #220, Community #221, Dashboard #222, Tournaments #223, Players #224, Profile #225, Messages #226, Leaderboard #227, Search #228, Auth/Landing/404 #229, Admin #230, states #231, mobile #232, a11y #233).
- 17:30 `2e1049d` theme + shell + nav (#218, #220 closed). `65b14f8` PageHeader + EmptyState.
- 17:55 `c4580e2` Community (#221). agy lane: Leaderboard + Admin `4db3c8a`, `9f05c7b` (#227, #230).
- 18:00 agy lane: Tournaments `0641abf` (#223). Dashboard `63fa40f` (#222). Profile `64ac472` (#225).
- 18:07 agy lanes: Players + Search `c505b06` (#224, #228), Messages `657b9d6` (#226). #219 closed.
- 18:25 Landing / Auth / 404 `c1342ff` (#229).

## More decisions made along the way

| Decision | Why |
|---|---|
| Split work with agy in disjoint-file lanes (Tournaments; Leaderboard+Admin; Players+Search; Messages; dialogs; shared states), each in its own scratch worktree; I copied their files in, reviewed the diff and ran the full suite before each commit | Parallel lanes without two agents editing one file. |
| Reviewed every agy diff with a "lost handler / API call / data-testid / aria-label" check against HEAD | agy's report is a claim; this caught nothing lost, but caught a changed label format a cross-cutting test relied on (fixed in `9f05c7b`). |
| Community's own left rail now only shows at ≥1536px; a "Saved" chip in the filter row replaces its one unique entry | The app side nav already covers the rail's links; Saved posts must stay reachable. |
| "Find Players" post filter renamed "Looking for partners" | It filters posts of that type; the old label duplicated the Players nav link. |
| Category tags on posts are one neutral style (was 9 colours) | Colour carried no meaning and made the feed noisy. |
| Like/reaction colour is the brand green, not Facebook blue `#1877F2` | Brief: don't copy reference colours. |
| Dashboard title is "Home"; the greeting moved into the subtitle as name · level · university | No "Welcome back, X!" filler; still personal. |
| Dashboard layout uses CSS grid instead of `<Grid xs md>` | MUI 9 ignores those Grid props, which is why the old page sat at ~60% width. |
| Achievements are labelled chips; the glossy SVG shields were removed | Gradient art badges were the most "AI-made" element on Profile. |
| Disabled "Coming soon" video/voice call buttons removed from chat | Dead UI that looked unfinished. |
| Global search hidden for signed-out visitors | `/search` requires an account; the box only led to the login page. |
| Did not run the Playwright e2e suite | Its config starts the real API with `server/.env`, which may point at a live database; the brief says not to touch the database. Selectors I changed were updated in the specs. The two-bot harness (in-memory DB) was run instead. |

## Things that need your call

- **CI on `develop` was red from a date-dependent backend test** (`challenger_m6_link_stress` 3.3), not the UI work. Fixed in `64e45ed` with your OK (relative fixture dates).
- **`develop` has a "required status check: test" rule that this account bypasses on direct pushes.** You asked for direct pushes to develop, so I used them; GitHub logged each as a bypass.
