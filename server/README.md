# CodeDuel Polling & Match Engine (`server/`)

Express.js + TypeScript microservice handling:
- LeetCode bio-token ownership verification (`/api/verify/init`, `/api/verify/confirm`)
- Free LeetCode problem catalog caching (`paidOnly === false`)
- Match creation & atomic challenge acceptance (`/api/challenges/:id/accept`)
- Background polling of `recentAcSubmissionList` + timeout enforcement + Elo updates
- Match status, manual poll, and forfeit endpoints (`/api/matches/:id`, `/api/matches/:id/poll`, `/api/matches/:id/forfeit`)

## Local Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from **Supabase Dashboard -> Project Settings -> API**.
   > Never place `SUPABASE_SERVICE_ROLE_KEY` inside `web/.env.local`.
3. Install dependencies and start in watch mode:
   ```bash
   npm install
   npm run dev
   ```
4. Check health:
   ```bash
   curl http://localhost:4000/api/health
   ```
