-- =============================================================================
-- Phase 1: Row Level Security (RLS) Policies & Realtime Publication
-- Run this second in the Supabase SQL Editor (after 01_schema.sql).
-- =============================================================================

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.leetcode_verifications enable row level security;
alter table public.challenges enable row level security;
alter table public.matches enable row level security;
alter table public.match_solves enable row level security;
alter table public.blogs enable row level security;
alter table public.blog_likes enable row level security;
alter table public.blog_comments enable row level security;

-- Grant base schema & table privileges (RLS policies still enforce row access)
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

grant select on public.profiles to anon, authenticated;
grant update on public.profiles to authenticated;

grant select on public.leetcode_verifications to authenticated;

grant select, insert on public.challenges to authenticated;
grant update (status) on public.challenges to authenticated;
grant select on public.matches to anon, authenticated;
grant select on public.match_solves to anon, authenticated;

grant select on public.blogs to anon, authenticated;
grant insert, update, delete on public.blogs to authenticated;

grant select on public.blog_likes to anon, authenticated;
grant insert, delete on public.blog_likes to authenticated;

grant select on public.blog_comments to anon, authenticated;
grant insert, update, delete on public.blog_comments to authenticated;

-- -----------------------------------------------------------------------------
-- 1. PROFILES & VERIFICATIONS RLS
-- Everyone can view profiles (search, leaderboards, match history).
-- Users can only edit their own profile (server-only columns are protected by
-- trg_guard_profile_updates in 01_schema.sql).
-- Verification tokens are visible only to their owner.
-- -----------------------------------------------------------------------------
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can view their own verification token" on public.leetcode_verifications;
create policy "Users can view their own verification token"
  on public.leetcode_verifications for select
  to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 2. CHALLENGES RLS
-- Only the challenger and opponent can view a challenge.
-- Only verified users can send/receive challenges.
-- Challenger can cancel pending challenges; opponent can decline pending ones.
-- Accepting a challenge is handled by the Express backend (service_role) so it
-- atomically selects 3 LeetCode problems and creates the match.
-- -----------------------------------------------------------------------------
drop policy if exists "Participants can view their challenges" on public.challenges;
create policy "Participants can view their challenges"
  on public.challenges for select
  to authenticated
  using (auth.uid() = challenger_id or auth.uid() = opponent_id);

drop policy if exists "Verified users can send challenges to verified opponents" on public.challenges;
create policy "Verified users can send challenges to verified opponents"
  on public.challenges for insert
  to authenticated
  with check (
    auth.uid() = challenger_id
    and status = 'pending'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.leetcode_verified = true
    )
    and exists (
      select 1 from public.profiles p
      where p.id = opponent_id and p.leetcode_verified = true
    )
  );

drop policy if exists "Challenger can cancel pending challenge" on public.challenges;
create policy "Challenger can cancel pending challenge"
  on public.challenges for update
  to authenticated
  using (auth.uid() = challenger_id and status = 'pending')
  with check (auth.uid() = challenger_id and status = 'cancelled');

drop policy if exists "Opponent can decline pending challenge" on public.challenges;
create policy "Opponent can decline pending challenge"
  on public.challenges for update
  to authenticated
  using (auth.uid() = opponent_id and status = 'pending')
  with check (auth.uid() = opponent_id and status = 'declined');

-- -----------------------------------------------------------------------------
-- 3. MATCHES & MATCH SOLVES RLS
-- Publicly readable for live duel rooms and profile match history.
-- No client insert/update/delete policies: only Express (service_role) writes.
-- -----------------------------------------------------------------------------
drop policy if exists "Matches are viewable by everyone" on public.matches;
create policy "Matches are viewable by everyone"
  on public.matches for select
  using (true);

drop policy if exists "Match solves are viewable by everyone" on public.match_solves;
create policy "Match solves are viewable by everyone"
  on public.match_solves for select
  using (true);

-- -----------------------------------------------------------------------------
-- 4. BLOGS, LIKES & COMMENTS RLS
-- Publicly readable; authenticated users manage only their own content.
-- -----------------------------------------------------------------------------
drop policy if exists "Blogs are viewable by everyone" on public.blogs;
create policy "Blogs are viewable by everyone"
  on public.blogs for select
  using (true);

drop policy if exists "Users can create their own blogs" on public.blogs;
create policy "Users can create their own blogs"
  on public.blogs for insert
  to authenticated
  with check (auth.uid() = author_id);

drop policy if exists "Users can update their own blogs" on public.blogs;
create policy "Users can update their own blogs"
  on public.blogs for update
  to authenticated
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

drop policy if exists "Users can delete their own blogs" on public.blogs;
create policy "Users can delete their own blogs"
  on public.blogs for delete
  to authenticated
  using (auth.uid() = author_id);

-- Likes
drop policy if exists "Blog likes are viewable by everyone" on public.blog_likes;
create policy "Blog likes are viewable by everyone"
  on public.blog_likes for select
  using (true);

drop policy if exists "Users can like blogs as themselves" on public.blog_likes;
create policy "Users can like blogs as themselves"
  on public.blog_likes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own likes" on public.blog_likes;
create policy "Users can remove their own likes"
  on public.blog_likes for delete
  to authenticated
  using (auth.uid() = user_id);

-- Comments
drop policy if exists "Blog comments are viewable by everyone" on public.blog_comments;
create policy "Blog comments are viewable by everyone"
  on public.blog_comments for select
  using (true);

drop policy if exists "Users can create their own comments" on public.blog_comments;
create policy "Users can create their own comments"
  on public.blog_comments for insert
  to authenticated
  with check (auth.uid() = author_id);

drop policy if exists "Users can update their own comments" on public.blog_comments;
create policy "Users can update their own comments"
  on public.blog_comments for update
  to authenticated
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

drop policy if exists "Users can delete their own comments" on public.blog_comments;
create policy "Users can delete their own comments"
  on public.blog_comments for delete
  to authenticated
  using (auth.uid() = author_id);

-- -----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME PUBLICATION
-- Stream live challenge invites, match completion, and problem solves.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'challenges'
  ) then
    alter publication supabase_realtime add table public.challenges;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'matches'
  ) then
    alter publication supabase_realtime add table public.matches;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'match_solves'
  ) then
    alter publication supabase_realtime add table public.match_solves;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. BACKFILL PROFILES FOR ANY EXISTING AUTH USERS
-- Safe no-op if all auth.users already have matching profile rows.
-- -----------------------------------------------------------------------------
insert into public.profiles (id, username, avatar_url)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'username'), ''),
    'user_' || substr(replace(u.id::text, '-', ''), 1, 8)
  ),
  u.raw_user_meta_data->>'avatar_url'
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
)
on conflict do nothing;
