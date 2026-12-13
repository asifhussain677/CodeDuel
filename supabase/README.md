# Phase 1: Supabase Setup Guide

Follow these steps in your [Supabase Dashboard](https://supabase.com/dashboard) before moving to Phase 2.

## 1. Create Project & Configure Authentication
1. Create a new Supabase project.
2. Go to **Authentication -> Providers -> Email**:
   - Ensure **Email** provider is enabled.
   - For faster local development in Phase 2, you can temporarily toggle **Confirm email** off (remember to turn it back on for production).
3. *(Optional)* Under **Authentication -> URL Configuration**, once Next.js runs locally, add `http://localhost:3000/**` to **Redirect URLs**.
4. *(Optional)* If you want profile avatars uploaded directly rather than pasted as URLs, create a public Storage bucket named `avatars` under **Storage**.

## 2. Run the SQL Scripts
Open **SQL Editor -> New Query** in the Supabase Dashboard and run the scripts in order:
1. Run [`01_schema.sql`](./01_schema.sql) — creates tables, indexes, and triggers (`handle_new_user`, `guard_profile_updates`, `set_updated_at`).
2. Run [`02_rls.sql`](./02_rls.sql) — enables Row Level Security, adds all access policies, and registers `challenges`, `matches`, and `match_solves` for Realtime.

## 3. Verify in Dashboard
- **Table Editor:** Confirm all 7 tables exist in `public`:
  `profiles`, `challenges`, `matches`, `match_solves`, `blogs`, `blog_likes`, `blog_comments`.
- **Database -> Publications -> `supabase_realtime`:** Confirm `challenges`, `matches`, and `match_solves` are toggled on.

## 4. Collect Your Keys (for Phase 2 & Phase 4)
From **Project Settings -> API**, copy:
- **Project URL** (`NEXT_PUBLIC_SUPABASE_URL` & `SUPABASE_URL`)
- **`anon` / `public` key** (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
- **`service_role` key** (`SUPABASE_SERVICE_ROLE_KEY` — **never** expose this in Next.js client code; only used by the Phase 4 Express backend)
