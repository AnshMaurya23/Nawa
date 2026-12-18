# Nawa — Discover · Connect · Share

A community music discovery platform: Express API + vanilla JS single-page frontend, ready to deploy.

## Features
| Feature | Where |
|---|---|
| Discover Music: feed of community-shared songs | `#discover`, `GET /api/songs` |
| Search & Explore: text search + genre chips | `#search` |
| Join a Community: likes and comments | `POST /api/songs/:id/like`, `/comments` |
| Create Collections: personal playlists | `#collections`, `/api/collections` |
| Seamless Playback: YouTube / Spotify embeds in a persistent bottom player (keeps playing as you navigate) | `public/app.js` `play()` |
| Personalised Feed: ranked by your liked/saved genres + popularity + recency | `#feed`, `GET /api/feed` |

## Run locally
```bash
npm install
npm start          # http://localhost:3000
npm test           # 23-check end-to-end smoke test
```

## Deploy

### Option A: Render (easiest)
1. Push this folder to a GitHub repo.
2. Render dashboard → **New → Blueprint** → select the repo. `render.yaml` sets everything up (build, start, health check, generated `JWT_SECRET`, 1 GB persistent disk).
3. Free plan works for demos, but has no disk, so data resets on redeploy. Remove the `disk` block and set `plan: free` for that.

### Option B: Docker (any VPS, Fly.io, Railway, Cloud Run)
```bash
docker compose up -d --build        # http://localhost:3000
# or
docker build -t nawa . && docker run -p 3000:3000 -e JWT_SECRET=$(openssl rand -hex 32) -v nawa-data:/data nawa
```

### Option C: Any Node host (Railway, Heroku, VPS)
Build: `npm ci --omit=dev`, Start: `node server.js`. Set env vars below.

## Environment variables
| Var | Purpose |
|---|---|
| `PORT` | Set automatically by most hosts (default 3000) |
| `JWT_SECRET` | **Required in production.** Long random string |
| `DATA_DIR` | Where `db.json` lives. Point at a persistent volume |
| `NODE_ENV` | `production` |

## Project layout
```
server.js      REST API, auth (bcrypt + JWT), rate limiting, static hosting
db.js          JSON-file datastore with atomic writes
links.js       YouTube/Spotify URL -> embed parser (only these two hosts allowed)
seed.js        16 demo songs for first boot
public/        index.html, styles.css, app.js (no build step)
scripts/       smoke-test.js
Dockerfile · docker-compose.yml · render.yaml · .github/workflows/ci.yml
```

## Notes and next steps
- Seeded demo songs have no playable link (they're placeholders); songs shared by users with a YouTube/Spotify link play in the player.
- The JSON datastore suits a single instance. To scale horizontally, replace `db.js` with Postgres/Mongo (the API surface in `server.js` stays the same).
- Ideas: Spotify OAuth import, follow users, playlist sharing links, image uploads for covers, email verification.
