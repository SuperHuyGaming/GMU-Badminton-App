<p align="center">
  <img src="assets/logo.jpg" alt="Mason Badminton Connect logo" width="200" />
</p>

<h1 align="center">Mason Badminton Connect</h1>

<p align="center">The club app for George Mason University badminton players.</p>

## Links

- **Live site:** [gmubadmintonschedule.bentruong.dev](https://gmubadmintonschedule.bentruong.dev) (from `main`)
- **Staging:** [staging.gmubadmintonschedule.bentruong.dev](https://staging.gmubadmintonschedule.bentruong.dev) (from `develop`)

## What it does

- **Home:** who's playing today, how busy the gym is, court hours and the latest posts.
- **Community:** posts, comments, reactions and saved posts.
- **Players and friends:** find people at your level, add friends, invite friends with a link or QR code.
- **Messages:** real-time chat.
- **Tournaments:** upcoming tournaments, found automatically each week.
- **Admin:** user feedback, moderation and tournament approvals.

Works like a phone app on mobile, and can be installed to the home screen.

## Built with

React + Vite + Material UI (`client/`), Node + Express + Socket.IO (`server/`), MongoDB Atlas.
The live API runs on Heroku; the website and staging run on Render.

## Run it locally

You need Node.js 20+ and a MongoDB connection string.

```bash
# API: needs server/.env with MONGO_URI and JWT_SECRET
cd server && npm install && npm run dev

# Website: opens on http://localhost:5173
cd client && npm install --legacy-peer-deps && npm run dev
```

## Checks

```bash
cd server && npx eslint . --max-warnings 0 && npm test
cd client && npm run lint && npm test && npm run build
```

Pull requests go to `develop`. A two-browser test (`test-automation/two-bots/`) runs on each one.

## Maintainer

Built by [Huy Truong](https://github.com/SuperHuyGaming) at George Mason University.
