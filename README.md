# CodeDuel

**Timed 1v1 LeetCode duels with automated submission verification, live matchmaking, Elo ratings, and a community discussion board.**

**Live App:** [code-duel-zeta.vercel.app](https://code-duel-zeta.vercel.app)

---

## Features

- **Custom 3-Problem Duels** — Pick any combination of `Easy` / `Medium` / `Hard` across 3 slots (`Q1`–`Q3`) and choose time limits (`15`, `30`, `45`, or `60` minutes), or launch from presets (`Standard`, `Blitz`, `Grinder`, `Boss`).
- **Quick Match (Auto-Matchmaking)** — Join a `Standard` (`E/M/H · 45m`), `Blitz` (`E/E/E · 15m`), or `Grinder` (`M/M/H · 45m`) queue. The engine pairs closest-Elo players and widens the search window (`±200` → `±400` → `Any Elo`) as wait time grows.
- **Direct Challenges & Live Presence** — Search players by handle, see who is online via Supabase Realtime Presence, send 2-minute duel invites, and accept/decline/cancel in real time.
- **LeetCode Bio-Token Verification** — Proves ownership of a LeetCode account with a one-time random token (`duel-verify-...`, 15m TTL) placed in the user's public LeetCode bio. Prevents duplicate verified handles across accounts.
- **Live Duel Room (`/duel/[id]`)** — Server-synced countdown clock, real-time scoreboard updates, manual **Check now** button (`5s` per-match cooldown), conditional forfeit Elo rules, 1-click **Rematch**, **Copy result** share summary, and read-only spectator mode.
- **Player Profiles & Rating Graph (`/profile`, `/profile/[username]`)** — Interactive hover/touch SVG rating history graph with tier bands, Peak Elo, win rate, recent 5-duel form, win streak badge, Head-to-Head (`H2H`) record, direct **Challenge** button, and match history table with `Q1`–`Q3` solve dots.
- **Global Leaderboard (`/leaderboard`)** — Top 100 players ordered by Elo with pinned **Your Rank** banner, tier filter pills, verified-only toggle, live online dots, and direct challenges.
- **Discuss / Interview Experiences (`/blogs`)** — LeetCode Discuss-style feed with company/tag filters, sorting (`Newest`, `Most Voted`, `Most Discussed`), upvotes, owner-scoped comments, and a split Markdown editor sanitized with `rehype-sanitize`.
- **UI & Audio Polish** — Graphite dark/light theme toggle (zero-flash initialization) and muteable Web Audio API sound cues for invites, matches, ACs, 60s warnings, and match outcomes.

---

## Architecture

```mermaid
flowchart LR
  Browser["Browser (Next.js App)"] -->|"SSR / Auth / Realtime"| Web["web/ (Next.js 16 on Vercel)"]
  Browser -->|"JWT Bearer API calls"| Engine["server/ (Express 5 on Render)"]
  Web -->|"Anon key + RLS"| Supabase["Supabase (Postgres + Auth + Realtime)"]
  Engine -->|"Service role + JWKS verify"| Supabase
  Engine -->|"Batched GraphQL polling"| LeetCode["LeetCode GraphQL API"]
```

CodeDuel splits responsibilities cleanly between two services:

- **`web/` (Next.js 16 App Router + Tailwind CSS v4):** Handles SSR, auth sessions (`@supabase/ssr`), Realtime subscriptions (presence, invites, live solves), Profiles, Leaderboard, and Discuss.
- **`server/` (Express 5 + TypeScript):** Handles long-running background LeetCode polling, timeout finalization, Elo settlement, Quick Match queueing, LeetCode bio verification, and atomic match spawning.
- **`supabase/` (PostgreSQL):** Stores profiles, private verification tokens, challenges, matches, solves, blogs, likes, and comments with Row Level Security (RLS) and integrity triggers.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend (`web/`)** | Next.js 16, React 19, TypeScript, Tailwind CSS v4, `@supabase/ssr`, `react-markdown`, `remark-gfm`, `rehype-sanitize`, `lucide-react`, Vitest |
| **Polling Engine (`server/`)** | Node.js `>= 22`, Express 5, TypeScript, `jose` (JWKS `ES256` JWT verification), `zod`, `helmet`, `cors`, `express-rate-limit`, Vitest |
| **Database & Realtime (`supabase/`)** | PostgreSQL, Supabase Auth, Supabase Realtime, RLS policies & PL/pgSQL triggers |
| **Hosting** | Vercel (`web/`), Render (`server/` via `render.yaml`), Supabase |

---

## Match Rules & Rating Ladder

### Scoring & Win Conditions
- **Point values:** `Easy` = **100 pts** · `Medium` = **250 pts** · `Hard` = **500 pts**
- **Early finish:** First player to solve all 3 problems wins immediately (`all_solved`).
- **Time expiry:** Highest weighted score wins; ties are broken by earliest last AC timestamp.
- **0–0 timeout:** Rated as a draw with `0` Elo change.
- **Conditional forfeit:** Forfeiting is **unrated** (`0` Elo delta) only if the opponent has not scored yet and either `0` problems are solved or `≤ 2` minutes have elapsed. Otherwise, standard Elo (`K = 32`) applies.
- **Problem fairness:** Only free LeetCode problems (`paidOnly === false`) are selected, excluding problems solved by either player within the last **48 hours** (combining LeetCode recent ACs and `match_solves`).

### Rating Tiers (`BASE_RATING = 1200`)

| Tier | Elo Range |
| --- | --- |
| `Unrated` | `< 1100` |
| `Rookie` | `1100 – 1299` *(new players start at `1200`)* |
| `Sparrer` | `1300 – 1449` |
| `Challenger` | `1450 – 1599` |
| `Tactician` | `1600 – 1749` |
| `Duelist` | `1750 – 1899` |
| `Vanguard` | `1900 – 2099` |
| `Apex` | `≥ 2100` |

---

## Project Structure

```text
.
├── render.yaml               # Render Blueprint for server/
├── supabase/
│   ├── 01_schema.sql         # Tables, indexes, triggers
│   ├── 02_rls.sql            # RLS policies, Realtime publication
│   ├── 03_hardening.sql      # Private verification tokens, constraints, guards
│   └── README.md
├── server/
│   ├── src/
│   │   ├── app.ts            # Express app, Helmet, CORS, rate limiters, routes
│   │   ├── config.ts         # Zod-validated env config & CORS origin parser
│   │   ├── index.ts          # Startup, catalog warm-up, match recovery, SIGTERM
│   │   ├── middleware/       # Local JWKS ES256 JWT auth middleware
│   │   ├── routes/           # verify, challenges, matches, matchmaking
│   │   └── services/         # leetcode, matchManager, matchSpawner, matchmaking, elo
│   ├── tsconfig.build.json   # Production build excluding *.test.ts
│   └── .env.example
└── web/
    ├── src/
    │   ├── app/              # App Router pages (/, /dashboard, /duel/[id], /leaderboard, /profile, /blogs, auth)
    │   ├── components/       # UI, RealtimeArenaProvider, RatingGraph, DuelRoomClient, Discuss editor
    │   ├── lib/              # Supabase clients, engineFetch, rating, scoring, blogs, sound, url
    │   └── types/
    ├── next.config.ts        # Security headers & CSP
    └── .env.example
```

---

## Polling Engine API

All routes except `GET /api/health` require a valid Supabase JWT in `Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service status & active duel capacity *(minimal payload in production)* |
| `POST` | `/api/verify/init` | Validate LeetCode handle and generate a 15m bio verification token |
| `POST` | `/api/verify/confirm` | Confirm token in LeetCode bio and mark profile verified |
| `POST` | `/api/challenges/:id/accept` | Atomically claim a challenge, select 3 problems, and spawn a match |
| `GET` | `/api/matches/:id` | Fetch live match state, solves, and synced `serverNow` |
| `POST` | `/api/matches/:id/poll` | Force-refresh batched AC check (`5s` per-match cooldown) |
| `POST` | `/api/matches/:id/forfeit` | Finalize match by forfeit after a final fresh AC check |
| `POST` | `/api/matchmaking/join` | Join Quick Match queue (`standard`, `blitz`, or `grinder`) |
| `GET` | `/api/matchmaking/status` | Poll queue state, wait time, and consume-once matched duel ID |
| `POST` | `/api/matchmaking/leave` | Leave Quick Match queue |

---

## Performance & Security Highlights

- **LeetCode GraphQL efficiency:**
  - Batches both players into **1 aliased GraphQL query** (`u0:` / `u1:`) per poll instead of 2 requests.
  - Adaptive polling with jitter: `30s` initial grace → `25s ± 3s` steady state → `10s ± 2s` in the final 2 minutes.
  - 24-hour disk + memory catalog cache (`.cache/leetcode-catalog.json`) with built-in fallback catalog.
  - `5s` per-username response cache, in-flight deduplication, global concurrency pacing (`max 2` concurrent, `200ms` spacing), and shared `429`/`403` exponential backoff.
- **Fault resilience:** `MAX_ACTIVE_DUELS=20` capacity cap, single-flight match polling and finalization locks, idempotent DB upserts, isolated timer `try/catch` blocks, active match recovery on restart (`recoverActiveMatches`), and graceful `SIGINT`/`SIGTERM` shutdown.
- **Security:**
  - Local JWKS (`ES256`) JWT verification on the engine (`iss`, `aud`, `role`, `sub` claims checked).
  - Row Level Security across all 8 Supabase tables; verification tokens live in private `leetcode_verifications`; triggers block client tampering with `rating`, `wins`, `losses`, `draws`, and `leetcode_verified`.
  - Strict CSP (`'unsafe-eval'` disabled in prod), HSTS, `X-Frame-Options: DENY`, `nosniff`, explicit CORS allowlist with trailing-slash normalization, `16kb` JSON body limit (`413` on overflow, `400` on invalid JSON), and 5-tier Express rate limiting.
  - Zero `dangerouslySetInnerHTML` or `rehype-raw`; Markdown is sanitized with `rehype-sanitize` and safe HTTP URL validation.

---

## Local Development Setup

### Prerequisites
- Node.js `>= 22.0.0`
- A [Supabase](https://supabase.com) project

### 1. Database Setup
In the **Supabase SQL Editor**, execute these files in order:
1. [`supabase/01_schema.sql`](./supabase/01_schema.sql)
2. [`supabase/02_rls.sql`](./supabase/02_rls.sql)
3. [`supabase/03_hardening.sql`](./supabase/03_hardening.sql)

See [`supabase/README.md`](./supabase/README.md) for authentication & dashboard checks.

### 2. Polling Engine (`server/`)
```bash
cd server
cp .env.example .env
# Fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
npm install
npm run dev
```
> Never expose `SUPABASE_SERVICE_ROLE_KEY` in `web/.env.local`.

### 3. Frontend (`web/`)
```bash
cd web
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
# and set NEXT_PUBLIC_ENGINE_URL=http://localhost:4000
npm install
npm run dev
```

Open `http://localhost:3000`.

### Testing & Checks
```bash
# Server
npm --prefix server run typecheck
npm --prefix server run build
npm --prefix server test

# Web
npm --prefix web run lint
npm --prefix web test
npm --prefix web run build
```

---

## Deployment

- **Polling Engine (`server/` → Render):** Configured via [`render.yaml`](./render.yaml) (`rootDir: server`, `buildCommand: npm ci --include=dev && npm run build`, `startCommand: npm start`, `healthCheckPath: /api/health`, `TRUST_PROXY=1`, `NODE_ENV=production`). Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `CORS_ORIGIN` (your exact Vercel URL).
- **Frontend (`web/` → Vercel):** Import the repo with **Root Directory** set to `web`, and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_ENGINE_URL` (your Render base URL).
- **Supabase Auth:** Under **Authentication → URL Configuration**, set **Site URL** to your Vercel domain and add `https://<your-domain>/**` to **Redirect URLs**. For production signups and password resets, configure a custom SMTP provider (e.g., Resend) and enable **Confirm email**.
