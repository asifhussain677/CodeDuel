-- =============================================================================
-- Phase 3.5: Security & Integrity Hardening Migration
-- Run this in the Supabase SQL Editor on existing databases.
-- =============================================================================

-- 1. Move LeetCode bio verification tokens into a private table so public
--    profile reads never expose active verification codes.
create table if not exists public.leetcode_verifications (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  leetcode_username text not null,
  code text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.leetcode_verifications enable row level security;

grant select on public.leetcode_verifications to authenticated;

drop policy if exists "Users can view their own verification token" on public.leetcode_verifications;
create policy "Users can view their own verification token"
  on public.leetcode_verifications for select
  to authenticated
  using (auth.uid() = user_id);

-- 2. Update guard_profile_updates before dropping profiles.verification_code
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

alter table public.profiles drop column if exists verification_code;

-- 3. Add format CHECK constraints on leetcode_username and avatar_url
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_leetcode_username_format'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_leetcode_username_format check (
        leetcode_username is null
        or (
          char_length(leetcode_username) between 1 and 40
          and leetcode_username ~ '^[a-zA-Z0-9_-]+$'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_avatar_url_format'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_avatar_url_format check (
        avatar_url is null
        or (
          char_length(avatar_url) <= 500
          and avatar_url ~ '^https?://'
        )
      );
  end if;
end $$;

-- 4. Restrict client updates on challenges strictly to the status column
revoke update on public.challenges from authenticated;
grant update (status) on public.challenges to authenticated;

-- 5. Enforce server-side challenge expiry and prevent duplicate active invites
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

-- 6. Ensure service_role (Express engine) has full schema & table privileges
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
