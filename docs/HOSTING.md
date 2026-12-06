# Hosting & Go-Live Guide

This guide explains how the GMU Badminton App is hosted today, what you need to configure on Render before going live, how to test a production deploy, and what student hosting perks are worth checking out.

---

## 1. Today's Setup

### Production on Render (`render.yaml`)

Production deploys automatically from the **`main`** branch using `render.yaml`:

| Piece | Render Service Name | Source Folder | What It Does |
| --- | --- | --- | --- |
| **Frontend (Website)** | `GMU-Badminton-OpenPlaySchedule` (Static Site) | `client/` | Builds the React + Vite app (`npm install --legacy-peer-deps && npm run build`) and serves the static files from `dist/`. |
| **Backend API** | `gmu-badminton-api` (Node Web Service) | `server/` | Runs `node server.js` to serve all `/api/*` endpoints and real-time Socket.IO events (chat, typing indicators, notifications). |
| **Redis** | `gmu-redis-cluster` (Free Redis) | Managed by Render | Internal-only cache (`allkeys-lru`, `ipAllowList: []`) used for caching, rate limiting (`server/config/redis.js`), and the Socket.IO Redis adapter (`server/server.js`). |
| **MongoDB** | External (e.g. MongoDB Atlas) | Not in `render.yaml` | Stores users, posts, matches, messages, and tournaments. Connected through `MONGO_URI`. **Must be a replica set** (Atlas M0 free tier already is). |

> **Addresses people use:** production is **https://gmubadmintonschedule.bentruong.dev** and staging is **https://staging.gmubadmintonschedule.bentruong.dev** (custom domain on Render, HTTPS by Render). Use only these two in links, docs and settings; the `*.onrender.com` names still work underneath but are not shared.
>
> **Staging needs one Render setting:** on the staging website, Redirects/Rewrites: Source `/*`, Destination `/index.html`, Action **Rewrite**. Without it, any direct link or refresh (e.g. `/auth`, `/signup`) on staging returns a 404. Production already has it.

> **Live service names (checked in the Render dashboard on 2026-12-03):** the services were created by hand, so their names differ from `render.yaml`. The API is **`gmu-badminton-api`** (https://gmu-badminton-api.onrender.com) and the website is **`GMU-Badminton-OpenPlaySchedule`** (https://gmu-badminton-openplayschedule.onrender.com), both in the Render project "GMU Badminton App". Its API already has `JWT_SECRET`, `MONGO_URI`, `NODE_ENV`, `ADDITIONAL_ALLOWED_ORIGINS`, Cloudinary and Gemini keys set; `REDIS_URL` is not set (the app falls back to in-memory caching).

### Staging

Staging is not defined in `render.yaml`; it runs on separate free-tier Render services tracking the **`develop`** branch (see `docs/STAGING_SETUP.md`).

### Local Development / Docker (`docker-compose.yml`, `Dockerfile.*`)

For local testing or self-hosting with Docker:
- **`Dockerfile.api`**: Builds the Node.js API (`server/server.js`) on port `5005`.
- **`Dockerfile.client`**: Builds the Vite bundle and serves it with Nginx on port `80` (mapped to `localhost:5173` in `docker-compose.yml`), rewriting unknown paths to `/index.html` for React Router.
- **`Dockerfile.mongo` / `docker-compose.yml`**: Runs a local MongoDB instance (`mongo:7.0` with `--replSet rs0` in `docker-compose.yml`), local Redis instances, plus optional background services (Kafka, tournament scraper/Java core services, Prometheus, Grafana) that are **not** part of the Render deployment.

---

## 2. Step-by-Step: Go Live on Render

### Step A: Database (MongoDB Atlas)

1. Create a MongoDB Atlas cluster (the free M0 tier works and is already a replica set, which Mongoose transactions require).
2. Create a database user with read/write access and copy its connection string (`mongodb+srv://...`).
3. Under **Network Access** in Atlas, allow Render's outbound IPs (or `0.0.0.0/0` if you are on Render's free tier, where outbound IPs are not static).

### Step B: Configure Backend (`gmu-badminton-api`) Environment Variables

In Render Dashboard → **`gmu-badminton-api`** → **Environment**, check every variable below. Never commit real secret values to git.

#### Required in Production

| Variable | What to Set | What Happens If Missing |
| --- | --- | --- |
| `NODE_ENV` | `production` (set by `render.yaml`) | Disables production safety checks (such as requiring `JWT_SECRET`), uses dev Cloudinary folders, and exposes detailed error stacks. |
| `JWT_SECRET` | A long, random secret string (e.g. run `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` locally and paste the output). | **The API refuses to start in production.** `server/config/jwtSecret.js` intentionally throws an error if `NODE_ENV=production` and `JWT_SECRET` is unset. |
| `MONGO_URI` | Your MongoDB Atlas replica-set connection string (`sync: false` in `render.yaml`, so you must enter it in Render). | Database connection fails at startup (`server/server.js`) and logins, posts, friends, and messages will not work. *(Note: standalone cleanup scripts in `server/scripts/` also check `MONGODB_URI`, but the live API reads `MONGO_URI`.)* |

> **Heads-up when adding or rotating `JWT_SECRET`:**
> 1. Adding `JWT_SECRET` for the first time (or changing it later) **logs every currently signed-in user out once**, because previously issued access and refresh tokens were signed with the old secret. Everyone just needs to log back in.
> 2. Direct message encryption (`server/utils/encryption.js`) also falls back to `JWT_SECRET` if `ENCRYPTION_KEY` is not set. Set a dedicated `ENCRYPTION_KEY` below if you want to be able to rotate `JWT_SECRET` without making old encrypted DMs unreadable.

#### Strongly Recommended for Render Production

| Variable | What to Set | What Happens If Missing |
| --- | --- | --- |
| `REDIS_URL` | Wired automatically from `gmu-redis-cluster` by `render.yaml`. | The server still starts, but caching, rate limiting (`server/config/redis.js`), and Socket.IO (`server/server.js`) fall back to single-process memory. |
| `ENCRYPTION_KEY` | A long, random 32+ character secret for direct message encryption at rest (`server/utils/encryption.js`). | Falls back to `JWT_SECRET` (or a hardcoded dev fallback if neither is set). **Keep this value stable** once real users send DMs, or older messages will display `[Message could not be decrypted]`. |
| `FRONTEND_URL` | Your primary live website URL, production: `https://gmubadmintonschedule.bentruong.dev`, staging: `https://staging.gmubadmintonschedule.bentruong.dev` (no trailing slash). | Defaults to `https://gmubadmintonschedule.bentruong.dev` for shared links (`server/routes/forum.js`). |
| `ADDITIONAL_ALLOWED_ORIGINS` | Comma-separated extra frontend URLs (no trailing slashes) if you use a custom domain or another Render URL, e.g. `https://gmubadminton.com,https://www.gmubadminton.com`. | `server/server.js` already allows `localhost`, `*.gmu.edu`, `https://*gmu-*.onrender.com`, and a few preset Render URLs. If your live site uses any other domain and it is not in `FRONTEND_URL` or `ADDITIONAL_ALLOWED_ORIGINS`, browsers will block API calls and Socket.IO with CORS errors. |
| `NODE_OPTIONS` | `--max-old-space-size=300` | `server/server.js` logs a warning on Render's 512 MB free tier because Node's default V8 heap limit (>450 MB) can trigger out-of-memory container restarts. |

*(Render sets `PORT`, `RENDER`, and `RENDER_SERVICE_ID` automatically—you do not need to add them manually. Locally `PORT` defaults to `5005`.)*

#### Optional Feature & Tuning Variables

The API boots and core features work without these; add only the ones you actually use:

| Variable(s) | Used For | What Happens If Missing |
| --- | --- | --- |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Image and video uploads (avatars, post media, feedback screenshots) in `server/config/cloudinary.js`, `server/routes/upload.js`, `server/routes/feedback.js`. | Falls back to mock credentials; real image uploads fail and video uploads return placeholder URLs. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web push notifications (`server/routes/push.js`, `server/utils/pushNotifications.js`). Also set `VITE_VAPID_PUBLIC_KEY` on the frontend. | Browser push notifications are disabled. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini AI Coach and tournament flyer/text parsing (`server/utils/aiCoach.js`, `server/utils/aiParser.js`). `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. | AI Coach returns fallback tips and AI parsing is skipped. |
| `GOOGLE_PERSPECTIVE_API_KEY` | Extra toxicity scoring on posts/comments (`server/utils/aiModeration.js`). | Falls back to the built-in local spam/sentiment filter. |
| `APIFY_API_TOKEN` | Automated Instagram/web tournament scraping (`server/routes/scrape.js`, `server/utils/instagramScraper.js`, `server/utils/autonomousHunter.js`). | External scraping is skipped or uses fallback behavior. |
| `SCRAPER_SECRET` | Shared secret header (`x-scraper-secret`) protecting `POST /api/admin/tournaments/ingest` (`server/routes/adminTournaments.js`). | **Warning:** if unset, that ingest endpoint skips the secret check. Set a random string if you don't want unauthenticated ingest posts. |
| `RATE_LIMIT_MAX` | Max API requests per IP per 15 minutes (`server/server.js`). | Defaults to `5000`. |
| `HUNTER_HEAP_LIMIT_MB`, `HUNTER_HARD_HEAP_LIMIT_MB` | Memory ceilings for the background tournament scraper (`server/utils/autonomousHunter.js`). | Uses safe built-in defaults for 512 MB hosts. |
| `SEARCH_SERVICE_URL` | External search microservice URL (`server/routes/search.js`). | Defaults to `http://localhost:5001/search`; when unreachable, `/api/search` safely returns `{ results: [] }`. |
| `KAFKA_BROKERS`, `KAFKA_BROKER`, `KAFKA_URL`, `KAFKA_CLIENT_ID`, `KAFKA_GROUP_ID`, `KAFKA_SCRAPING_TOPIC`, `ENABLE_KAFKA_TESTS` | Optional Kafka tournament pipeline (`server/utils/kafkaProducer.js`, `server/utils/kafkaConsumer.js`). | Not needed on Render; Kafka publishing/consuming stays off. (`ENABLE_KAFKA_TESTS` is for automated tests only.) |

### Step C: Configure Frontend (`GMU-Badminton-OpenPlaySchedule`) on Render

In Render Dashboard → **`GMU-Badminton-OpenPlaySchedule`** → **Environment**:

| Variable | Required? | What to Set | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | **Required** | Full HTTPS URL of your Render API, e.g. `https://gmu-badminton-api.onrender.com` (no trailing slash). | `render.yaml` wires `property: host` (which omits `https://`). Because `Auth.jsx` and `ServerWarmup.jsx` pass `VITE_API_URL` straight to `fetch()`, make sure the live value includes `https://`. **Important:** Vite bakes `VITE_*` variables into the bundle at build time, so trigger a manual redeploy after changing them. |
| `VITE_VAPID_PUBLIC_KEY` | Optional | Matches the backend's `VAPID_PUBLIC_KEY`. | Only needed if you enable browser push notifications. |
| `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST` | Optional | PostHog project key and host (`client/src/utils/analytics.js`). | Analytics stay completely off if unset. |
| `VITE_TOURNAMENT_API_URL` | Optional | URL of the optional Java tournament microservice (`client/src/pages/Dashboard.jsx`). | Not deployed on Render; leave unset unless you host that service. |

Also check **Redirects/Rewrites** on **`GMU-Badminton-OpenPlaySchedule`**:
- Add a **Rewrite** rule: Source `/*` → Destination `/index.html`. Without this, opening `/signup`, `/register`, or refreshing `/community` directly will return Render's 404 page instead of loading the React app.

### Step D: Health Check & Free-Plan Cold Starts

- **Health check URL:** `GET /api/status` (for example, `https://<your-api-name>.onrender.com/api/status`). Configure this as the Health Check Path in Render's service settings; it returns HTTP `200` with JSON court status when the API is healthy.
- **Free-plan sleep behavior:** On Render's Free Web Service plan, the API goes to sleep after ~15 minutes with no traffic. The **first request after sleep takes about 50 seconds (up to a minute)** to wake up. The frontend's `ServerWarmup` component polls `/api/status` and shows *"Waking up the server, this can take up to a minute"* until the API responds.

---

## 3. After You Merge to `main`: 5-Minute Smoke Test

Once Render finishes deploying both `gmu-badminton-api` and `GMU-Badminton-OpenPlaySchedule`:

1. **Open the site & check health:** Visit your live frontend URL. If the free API was asleep, wait up to ~50 seconds for the wake-up screen to clear. Confirm `https://<your-api>.onrender.com/api/status` returns HTTP `200` JSON.
2. **Sign up:** Click **Sign up** in the top bar (or visit `/signup` and `/register` directly) and create a new test account. Confirm it lands on the Sign Up tab and completes registration without errors.
3. **Log out & log back in:** Log out from the account menu, then log back in at `/auth`. Refresh the page to confirm your session persists.
4. **Send a friend request:** Search for or open another account's profile and click to send a friend request. Confirm it succeeds (this verifies MongoDB replica-set transactions and CORS).
5. **Send a message:** Open **Messages** (or the chat dock), send a message to a friend, and refresh the page to verify real-time delivery and message persistence/decryption.

---

## 4. Student Pack: Move the API to an Always-On Host

The free Render API sleeps after ~15 minutes idle, so the next visitor waits up to a minute. The
Student Pack credit can pay for an API that never sleeps. **Only the API moves.** The website stays
on Render's free static hosting (it never sleeps), and MongoDB Atlas stays where it is.

> Offers and amounts change. Check **https://education.github.com/pack** for what you actually got.

### Which host: Heroku

Checked on 2026-12-06: the Pack no longer has DigitalOcean. **Heroku** gives $13/month credit for
24 months, which covers one **Basic** dyno (512 MB, always on, about $7/month). Skip the cheaper
*Eco* dyno: it sleeps like Render's free plan. Microsoft Azure ($100 once) is the fallback.

### Steps (Heroku)

1. Claim the offer from the Heroku card on https://education.github.com/pack/offers and confirm the credit shows
   under **Account → Billing**. (Heroku asks for a card to verify; the credit pays the dyno.)
2. Claude adds two small files at the repo root (a `package.json` that installs `server/` and a
   `Procfile` with `web: cd server && node --max-old-space-size=300 server.js`), because Heroku
   builds from the repo root and our API lives in `server/`. That ships through `develop` → `main`.
3. Heroku dashboard → **New → Create new app** (e.g. `gmu-badminton-api`, region United States).
4. **Deploy** tab → GitHub → repo `GMU-Badminton-App` → **Enable Automatic Deploys** from `main`
   → **Deploy Branch** once.
5. **Resources** tab → change the dyno type to **Basic**.
6. **Settings → Reveal Config Vars**: copy every variable from Render → `gmu-badminton-api` →
   Environment (`NODE_ENV`, `APP_ENV`, `JWT_SECRET`, `ENCRYPTION_KEY` if set, `MONGO_URI`,
   Cloudinary, Gemini, `FRONTEND_URL`, `ADDITIONAL_ALLOWED_ORIGINS`, Google/Resend ones from
   `docs/RELEASE_4_SETUP.md`). **`JWT_SECRET` and `ENCRYPTION_KEY` must be exactly the same**, or
   everyone is logged out and old direct messages cannot be read. Do not add `PORT`.
7. **Settings → Domains → Add domain** `api.gmubadmintonschedule.bentruong.dev`; create the
   `CNAME` it shows in your DNS. Turn on **Automatic Certificate Management** (HTTPS). Custom
   domains need a paid dyno, which Basic is.
8. **MongoDB Atlas → Network Access**: keep `0.0.0.0/0` (Heroku has no fixed outbound IPs).
9. Test the new API directly: `https://api.gmubadmintonschedule.bentruong.dev/api/status` and
   `/api/auth/config` should answer.
10. **Switch the website over**: Render → `GMU-Badminton-OpenPlaySchedule` → Environment →
    `VITE_API_URL` = `https://api.gmubadmintonschedule.bentruong.dev` → save and redeploy. The
    website's address does not change, so CORS and Google sign-in need no change.
11. Smoke test (section 3). Sign in, post, open chat. Keep the old Render API running for a week.

**Undo:** set `VITE_API_URL` back to `https://gmu-badminton-api.onrender.com` and redeploy the site.

**Staging** can stay on free Render; a slow first load there is fine.

### Other Pack offers worth a look

- **MongoDB Atlas credit ($50)**: only if the free M0 tier runs out of space or you want backups.
- **Sentry** (free student plan): catches crashes real members hit.
- A free domain is not needed; `bentruong.dev` already works.
