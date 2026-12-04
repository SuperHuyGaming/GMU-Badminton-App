# Production clean-up: bot posts, crypto spam and NSFW content

Goal: take down posts and comments on the live site that came from bots or test runs, sell crypto
("sell Bitcoin", "DM me on Telegram"), or are not safe for work. Nothing is removed until you have
read the list and approved it.

## The five steps

1. **Report (ready now, read-only).** `server/scripts/spam-report.js` reads the live database and
   writes a list of candidates with the reason for each. It changes nothing: it only reads, and it
   connects with index-building and collection-creation turned off.
2. **You review.** Open `flagged-content.csv`, delete the rows that should **stay**, and send back
   the file. Check `candidate-accounts.csv` too if you ran with `--include-accounts`.
3. **Backup (written after step 2).** Export exactly the approved posts, comments and replies to a
   file you keep, so anything can be put back.
4. **Remove gently (written after step 2).** Set each approved post's `status` to `"deleted"`, the
   app's own way of removing a post: it disappears from feeds, search and profiles, and the post's
   feed entry is dropped automatically. Approved comments and replies are taken out of their post
   the same way the app's own "delete comment" does. Bot accounts are listed, not deleted, unless
   you ask.
5. **Stop it coming back.** Make sure no automated test can reach the live database (the old
   browser-test suite reads `server/.env`), and add the same crypto and NSFW word check to new posts
   so they are held for review instead of published.

Steps 3 and 4 are a separate script, written only after you approve the report.

## Step 1: run the report

Run this on your own computer, from the repository folder. Paste your MongoDB connection string
only into your own terminal; never into chat, a file in the repo, or a commit.

PowerShell:

```powershell
cd server
$env:MONGO_URI = "<paste your production MONGO_URI here>"
node scripts/spam-report.js --out ..\spam-report --include-accounts
Remove-Item Env:MONGO_URI
```

Git Bash:

```bash
cd server
MONGO_URI='<paste your production MONGO_URI here>' node scripts/spam-report.js --out ../spam-report --include-accounts
```

It writes three files to `spam-report/` (ignored by git, so it can't be committed by accident):

| File | What it holds |
| --- | --- |
| `summary.md` | Counts per reason and every author of flagged items |
| `flagged-content.csv` | One row per flagged post, comment or reply: id, date, author, masked email, reasons, first 120 characters |
| `candidate-accounts.csv` | Accounts that look like bots or test users (only with `--include-accounts`) |

Emails are always masked (`n***n@gmu.edu`).

## What gets flagged

| Reason | Means | Examples |
| --- | --- | --- |
| `bot-account` | Written by an account the tests or seed scripts create | "Bot Alice", "Test User", "User 3", `alice.bot.<run>@gmu.edu`, `@example.com` |
| `suspicious-name` | Author name is keyboard mash or only digits | "retfgb rgfbhn", "11" |
| `crypto-spam` | Selling or pushing crypto, money scams, Telegram/WhatsApp lures | "sell bitcoin fast", "double your money", "DM me on Telegram" |
| `nsfw` | Explicit words | a short list in `server/scripts/spamPatterns.js` |
| `link-spam` | Three or more links to other sites | |

Deliberately **not** flagged: "I lost my wallet at the RAC" (wallet without crypto), "shuttle cock"
(a badminton word). Posts already removed are skipped and only counted. The word lists live in
`server/scripts/spamPatterns.js`; the rules and their tests are `server/utils/spamRules.js` and
`server/tests/spamRules.test.js`.
