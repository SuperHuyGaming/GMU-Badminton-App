# Release 4: Turn On Google Sign-In and Emails

Releases 1-3 (password reset, email confirmation, Google sign-in, tester sign-in) are already in
`develop` and on staging, but **switched off** until the settings below exist. This page is the
owner's checklist: what to click, what to paste where, then how to test on staging before going live.

Order: **A → B → C → D on staging → E test → F go live.** Allow about an hour.

---

## A. Google Cloud: two sign-in clients (live and staging)

1. Open https://console.cloud.google.com and create a project, e.g. `Mason Badminton Connect`.
2. **APIs & Services → OAuth consent screen** (also called "Google Auth Platform → Branding"):
   - User type: **External**.
   - App name `Mason Badminton Connect`, support email = your email.
   - App domain / homepage: `https://gmubadmintonschedule.bentruong.dev`
   - Privacy policy: `https://gmubadmintonschedule.bentruong.dev/privacy`
   - Authorized domain: `bentruong.dev`
   - Scopes: only the defaults `openid`, `email`, `profile` (no review needed for these).
3. **Credentials → Create credentials → OAuth client ID → Web application**, twice:

   | Client name | Authorized JavaScript origins | Redirect URIs |
   | --- | --- | --- |
   | `live` | `https://gmubadmintonschedule.bentruong.dev` | none |
   | `staging` | `https://staging.gmubadmintonschedule.bentruong.dev` and `http://localhost:5173` | none |

   Copy each **Client ID** (ends in `.apps.googleusercontent.com`). The client *secret* is not used.
4. Leave the consent screen in **Testing** while you test on staging, and add your own Google
   account(s) under **Audience → Test users**. Only test users can sign in while it is in Testing.
5. Before step F, press **Publish app** so any Google account can sign in.

## B. Google Search Console: prove you own bentruong.dev

1. Open https://search.google.com/search-console → **Add property → Domain** → `bentruong.dev`.
2. It shows a `TXT` record. Add it where you manage the bentruong.dev DNS (the same place the
   Render custom-domain records live). Click **Verify** (can take a few minutes).

Use the same Google account as in step A, so Google links the domain to the sign-in screen.

## C. Resend: send password-reset and confirmation emails (free tier)

1. Sign up at https://resend.com → **Domains → Add domain** → `bentruong.dev`.
2. Resend lists 3-4 DNS records (a `TXT` for SPF, a `TXT` for DKIM, an `MX` on a `send` subdomain).
   Add each one in your DNS exactly as shown, then click **Verify**.
3. **API Keys → Create API key**, permission **Sending access**. Copy it (starts with `re_`); it is
   shown once. You can use one key for both live and staging, or make two.

## D. Render: paste the settings

Render dashboard → the service → **Environment** → add, then **Save changes** (it redeploys).

### Staging API (the service that tracks `develop`)

| Variable | Value |
| --- | --- |
| `APP_ENV` | `staging` |
| `GOOGLE_CLIENT_ID` | the **staging** client ID from A |
| `GOOGLE_AUTH_ENABLED` | `true` |
| `RESEND_API_KEY` | the key from C |
| `EMAIL_FROM` | `Mason Badminton Connect <no-reply@bentruong.dev>` |
| `FRONTEND_URL` | `https://staging.gmubadmintonschedule.bentruong.dev` (links in emails point here) |
| `ENABLE_TEST_LOGIN` | `true` (optional; lets testers sign in without Google) |
| `TEST_LOGIN_SECRET` | 24+ random characters, e.g. output of `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` |
| `TEST_LOGIN_ALLOWLIST` | comma-separated tester emails that may use it, e.g. `tester1@example.com,tester2@example.com` |

If any test-login setting is wrong the staging API **refuses to start** and the Render log says
which one. That is on purpose.

### Live API (`gmu-badminton-api`)

| Variable | Value |
| --- | --- |
| `APP_ENV` | `production` |
| `GOOGLE_CLIENT_ID` | the **live** client ID from A |
| `GOOGLE_AUTH_ENABLED` | leave **unset** (or `false`) until step F |
| `RESEND_API_KEY` | the key from C |
| `EMAIL_FROM` | `Mason Badminton Connect <no-reply@bentruong.dev>` |

**Never** add `ENABLE_TEST_LOGIN` to the live API: the server refuses to start with it.

## E. Test on staging (tick each box)

Open https://staging.gmubadmintonschedule.bentruong.dev in a private window.

Google sign-in
- [ ] The sign-in page shows **Continue with Google**.
- [ ] A brand-new Google account (a test user) signs in and lands in the app with its Google name.
- [ ] Sign out, sign in with Google again: same account, no duplicate.
- [ ] An existing password account with the **same email**: Google sign-in links to it. If its email
      was never confirmed, the old password is cleared and the message about it shows (expected).

Emails
- [ ] **Forgot password** on a password account: the email arrives (check spam), the link opens the
      staging site, the new password works, the old one does not.
- [ ] A reset link used twice is refused the second time.
- [ ] The **confirm your email** banner shows on an unconfirmed account; **Resend link** sends a
      mail; clicking the link in it removes the banner.

Passwords
- [ ] A Google-only account can **Set password** under Profile → Edit profile, then sign in with email + password.
- [ ] **Change password** (same place) works and the old password stops working.

Tester sign-in (only if you turned it on)
- [ ] The **Test sign-in (staging only)** panel shows on staging.
- [ ] Allowed email + right secret works; wrong secret or an email not on the list is refused.

Live site, still before release
- [ ] https://gmubadmintonschedule.bentruong.dev has **no** Google button and **no** test panel.
- [ ] `https://gmu-badminton-api.onrender.com/api/auth/config` says `"googleEnabled":false` and
      `"testLoginEnabled":false`.

Tell Claude the results; any failed box gets fixed before going live.

## F. Go live

1. In Google Cloud, **Publish app** (step A.5).
2. Ask Claude for the `develop → main` release PR (Claude checks `JWT_SECRET` first) and merge it.
3. After the live deploy finishes, set `GOOGLE_AUTH_ENABLED=true` on `gmu-badminton-api` and save.
4. On the live site: Google button shows; sign in once with Google; forgot-password email arrives.
5. Open `https://gmu-badminton-api.onrender.com/api/auth/config`. It must say
   `"googleEnabled":true` and `"testLoginEnabled":false`. If test login shows `true`, remove the
   test-login settings from the live API.

To switch Google sign-in off again at any time: set `GOOGLE_AUTH_ENABLED=false`. No release needed.

**Heads-up:** every existing member has an unconfirmed email today. The first time one of them
uses Google with the same address, their old password is cleared (they are told) and their
sessions end. That is the takeover guard working; they can set a new password afterwards.
