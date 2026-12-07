<p align="center">
  <img src="assets/logo.jpg" alt="Mason Badminton Connect Logo" width="220" />
</p>

<h1 align="center">Mason Badminton Connect</h1>

<p align="center">
  The club web app for George Mason University badminton players: court times, partners, tournaments, and chat in one place.
</p>

## Live Environments

| Environment | Branch | URL | Purpose |
| :--- | :--- | :--- | :--- |
| **Production** | [`main`](https://github.com/SuperHuyGaming/GMU-Badminton-App/tree/main) | [gmubadmintonschedule.bentruong.dev](https://gmubadmintonschedule.bentruong.dev) | Live site for club members. Updated from `develop`. |
| **Staging** | [`develop`](https://github.com/SuperHuyGaming/GMU-Badminton-App/tree/develop) | [staging.gmubadmintonschedule.bentruong.dev](https://staging.gmubadmintonschedule.bentruong.dev) | Preview branch where pull requests are tested before production. |

## Features

- **Court status:** Check RAC Linn Gym drop-in hours and live court status before heading to the gym.
- **Community:** Post drop-in invites, look for doubles partners, comment, react, and save posts.
- **Friends and chat:** Browse players by level, send friend requests, and message friends in real time over Socket.IO.
- **Tournaments:** Browse upcoming local and regional tournaments with dates, venues, sign-up links, and calendar exports.
- **Google sign-in and account deletion:** Sign up with email or Google, reset passwords, view the privacy policy at `/privacy`, and delete your account from your profile.
- **Admin tools:** Review scraped tournaments before publishing, moderate content, and triage bug reports.

## How it's built

### Tech stack

- **Frontend (`client/`):** React 19, Vite, Material UI, React Router, TanStack Query, Framer Motion, Socket.IO client.
- **Backend (`server/`):** Node.js (CommonJS), Express, Mongoose, Socket.IO, Cloudinary, JWT and Google OAuth (`google-auth-library`), `bcryptjs`, `helmet`, rate limiting.
- **Database and hosting:** MongoDB Atlas, Cloudinary for image uploads, Render for frontend and API hosting, GitHub Actions for CI and scheduled tournament scraping.

### Architecture

```mermaid
flowchart LR
  Browser["Browser (React app on Render)"] --> API["Express API + Socket.IO (Render)"]
  API --> DB["MongoDB Atlas"]
  API --> Images["Cloudinary (images)"]
  API --> Scraper["Tournament scraper"]
```

### Testing

- **Backend (`server/`):** Jest and Supertest unit and integration suites, including transactional tests verifying friend request race conditions.
- **Frontend (`client/`):** Vitest and React Testing Library for components and pages, plus Playwright browser end-to-end tests.
- **API and two-user tests (`test-automation/`):** API checks on every CI run, plus a two-user browser test (two real browsers against an in-memory MongoDB, the Express API, and Vite) running on pull requests to `develop`.
- **Linting and build:** ESLint (`--max-warnings 0`) on both `server/` and `client/`, and Vite production build verification in GitHub Actions.

## Running locally

### Prerequisites

- Node.js 20+ and npm
- MongoDB (local instance or MongoDB Atlas connection string)

### 1. Clone the repository

```bash
git clone https://github.com/SuperHuyGaming/GMU-Badminton-App.git
cd GMU-Badminton-App
```

### 2. Start the API server

```bash
cd server
npm install
npm run dev
```

Configure `server/.env` with `MONGO_URI`, `JWT_SECRET`, and any optional keys (Google OAuth, Cloudinary) needed for the features you are testing.

### 3. Start the web client

```bash
cd client
npm install --legacy-peer-deps
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### Running checks

```bash
# Backend
cd server && npx eslint . --max-warnings 0 && npm test

# Frontend
cd client && npm run lint && npm test && npm run build
```

## Maintainer

Built by [Huy Truong](https://github.com/SuperHuyGaming) at George Mason University.
