-- =============================================================================
-- Phase 1: Data Layer Schema
-- Run this first in the Supabase SQL Editor.
-- =============================================================================

-- Extensions
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. PROFILES
-- Linked 1:1 with auth.users. Stores public profile, Elo rating, and LeetCode
-- handle verification state.
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  avatar_url text,
  bio text not null default '',
  leetcode_username text,
  leetcode_verified boolean not null default false,
  rating integer not null default 1200 check (rating >= 100),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_username_format check (
    char_length(username) between 3 and 24
    and username ~ '^[a-zA-Z0-9_]+$'
  ),
  constraint profiles_bio_length check (char_length(bio) <= 500),
  constraint profiles_leetcode_username_format check (
    leetcode_username is null
    or (
      char_length(leetcode_username) between 1 and 40
      and leetcode_username ~ '^[a-zA-Z0-9_-]+$'
    )
  ),
  constraint profiles_avatar_url_format check (
    avatar_url is null
    or (
      char_length(avatar_url) <= 500
      and avatar_url ~ '^https?://'
    )
  )
);

-- Case-insensitive unique platform username
create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

-- Partial unique index: only verified LeetCode handles are reserved exclusively.
-- Prevents an unverified user from squatting on someone else's LeetCode handle.
create unique index if not exists profiles_verified_leetcode_lower_idx
  on public.profiles (lower(leetcode_username))
  where leetcode_verified = true and leetcode_username is not null;

-- Fast prefix/substring search by username
create index if not exists profiles_username_trgm_fallback_idx
  on public.profiles (lower(username) text_pattern_ops);

-- -----------------------------------------------------------------------------
-- 1b. LEETCODE VERIFICATIONS (Private server-managed bio tokens)
-- -----------------------------------------------------------------------------
create table if not exists public.leetcode_verifications (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  leetcode_username text not null,
  code text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. CHALLENGES (Duel Invites)
-- Stores direct 1v1 duel requests with per-slot difficulties and expiration.
-- -----------------------------------------------------------------------------
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.profiles(id) on delete cascade,
  opponent_id uuid not null references public.profiles(id) on delete cascade,
  difficulties text[] not null,
  duration_minutes integer not null check (duration_minutes between 5 and 180),
  status text not null default 'pending' check (
    status in ('pending', 'accepted', 'declined', 'cancelled', 'expired')
  ),
  expires_at timestamptz not null default (now() + interval '2 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint challenges_no_self_duel check (challenger_id <> opponent_id),
  constraint challenges_three_difficulties check (
    cardinality(difficulties) = 3
    and difficulties <@ array['Easy', 'Medium', 'Hard']::text[]
  )
);

create index if not exists challenges_opponent_status_idx
  on public.challenges (opponent_id, status, created_at desc);

create index if not exists challenges_challenger_status_idx
  on public.challenges (challenger_id, status, created_at desc);

-- -----------------------------------------------------------------------------
-- 3. MATCHES (Active & Historical Duels)
-- Created and finalized exclusively by the Node.js engine (service_role).
-- -----------------------------------------------------------------------------
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid unique references public.challenges(id) on delete set null,
  player1_id uuid not null references public.profiles(id) on delete cascade,
  player2_id uuid not null references public.profiles(id) on delete cascade,
  -- JSON array of 3 problem objects:
  -- [{"slot": 1, "title": "...", "title_slug": "...", "difficulty": "Easy", "points": 100, "url": "..."}]
  problems jsonb not null,
  duration_minutes integer not null check (duration_minutes between 5 and 180),
  status text not null default 'active' check (
    status in ('active', 'completed', 'cancelled')
  ),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  ended_at timestamptz,
  winner_id uuid references public.profiles(id) on delete set null,
  is_draw boolean not null default false,
  end_reason text check (
    end_reason in ('all_solved', 'timeout', 'forfeit', 'cancelled')
  ),
  player1_score integer not null default 0 check (player1_score >= 0),
  player2_score integer not null default 0 check (player2_score >= 0),
  player1_rating_before integer not null,
  player2_rating_before integer not null,
  player1_rating_after integer,
  player2_rating_after integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint matches_distinct_players check (player1_id <> player2_id),
  constraint matches_problems_array check (
    jsonb_typeof(problems) = 'array' and jsonb_array_length(problems) = 3
  )
);

create index if not exists matches_status_ends_at_idx
  on public.matches (status, ends_at);

create index if not exists matches_player1_created_idx
  on public.matches (player1_id, created_at desc);

create index if not exists matches_player2_created_idx
  on public.matches (player2_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 4. MATCH SOLVES (Verified LeetCode Accepted Submissions per Match)
-- Populated exclusively by the Node.js LeetCode polling engine.
-- -----------------------------------------------------------------------------
create table if not exists public.match_solves (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  problem_slug text not null,
  slot integer not null check (slot between 1 and 3),
  points integer not null check (points > 0),
  leetcode_submission_id text not null,
  solved_at timestamptz not null,
  created_at timestamptz not null default now(),

  constraint match_solves_unique_problem_per_player unique (match_id, user_id, problem_slug)
);

create index if not exists match_solves_match_idx
  on public.match_solves (match_id, solved_at asc);

-- -----------------------------------------------------------------------------
-- 5. BLOGS, LIKES & COMMENTS (Community Interview Experiences)
-- -----------------------------------------------------------------------------
create table if not exists public.blogs (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 160),
  content text not null check (char_length(trim(content)) >= 10),
  company text,
  role text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists blogs_created_at_idx
  on public.blogs (created_at desc);

create index if not exists blogs_author_idx
  on public.blogs (author_id, created_at desc);

create table if not exists public.blog_likes (
  blog_id uuid not null references public.blogs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blog_id, user_id)
);

create table if not exists public.blog_comments (
  id uuid primary key default gen_random_uuid(),
  blog_id uuid not null references public.blogs(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists blog_comments_blog_created_idx
  on public.blog_comments (blog_id, created_at asc);

-- -----------------------------------------------------------------------------
-- 6. TRIGGERS & HELPER FUNCTIONS
-- -----------------------------------------------------------------------------

-- Generic updated_at stamper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_challenges_updated_at on public.challenges;
create trigger trg_challenges_updated_at
  before update on public.challenges
  for each row execute function public.set_updated_at();

drop trigger if exists trg_matches_updated_at on public.matches;
create trigger trg_matches_updated_at
  before update on public.matches
  for each row execute function public.set_updated_at();

drop trigger if exists trg_blogs_updated_at on public.blogs;
create trigger trg_blogs_updated_at
  before update on public.blogs
  for each row execute function public.set_updated_at();

drop trigger if exists trg_blog_comments_updated_at on public.blog_comments;
create trigger trg_blog_comments_updated_at
  before update on public.blog_comments
  for each row execute function public.set_updated_at();

-- Protect server-managed fields on profiles from direct client edits,
-- and reset verification whenever leetcode_username is changed.
create or replace function public.guard_profile_updates()
returns trigger
language plpgsql
as $$
begin
  -- Normalize blank leetcode_username to null
  if new.leetcode_username is not null then
    new.leetcode_username := nullif(trim(new.leetcode_username), '');
  end if;

  -- Prevent authenticated browser clients from forging ratings, W/L/D, or verification
  if coalesce(auth.role(), '') = 'authenticated' then
    if new.rating is distinct from old.rating
      or new.wins is distinct from old.wins
      or new.losses is distinct from old.losses
      or new.draws is distinct from old.draws
      or new.leetcode_verified is distinct from old.leetcode_verified then
      raise exception 'Protected profile fields can only be updated by the server';
    end if;
  end if;

  -- Changing LeetCode handle invalidates previous verification
  if new.leetcode_username is distinct from old.leetcode_username then
    new.leetcode_verified := false;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_profile_updates on public.profiles;
create trigger trg_guard_profile_updates
  before update on public.profiles
  for each row execute function public.guard_profile_updates();

-- Enforce server-side challenge expiry and prevent duplicate active invites
create or replace function public.guard_challenge_insert()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    new.expires_at := now() + interval '2 minutes';
  end if;

  if exists (
    select 1
    from public.challenges c
    where c.challenger_id = new.challenger_id
      and c.opponent_id = new.opponent_id
      and c.status = 'pending'
      and c.expires_at > now()
  ) then
    raise exception 'You already have an active pending challenge to this player';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_challenge_insert on public.challenges;
create trigger trg_guard_challenge_insert
  before insert on public.challenges
  for each row execute function public.guard_challenge_insert();

-- Auto-create a profile row whenever a new auth.users record is created
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_username text;
  fallback_username text;
begin
  requested_username := nullif(trim(new.raw_user_meta_data->>'username'), '');
  fallback_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 8);

  insert into public.profiles (id, username, avatar_url)
  values (
    new.id,
    coalesce(requested_username, fallback_username),
    new.raw_user_meta_data->>'avatar_url'
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
