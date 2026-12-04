-- HireKit database schema
-- Run once in the Supabase SQL editor (or `supabase db push`).
-- Safe to re-run: uses IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE.

create extension if not exists pgcrypto;

-- ─── Enums ────────────────────────────────────────────────────────────────────
do $$ begin
  create type public.plan_type as enum ('free', 'monthly', 'five_pack');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.kit_status as enum ('processing', 'completed', 'failed');
exception when duplicate_object then null; end $$;

-- ─── Tables ───────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  country_code text,                    -- used to choose Paystack vs Lemon Squeezy
  cv_file_path text,
  cv_file_name text,
  cv_data jsonb,
  cv_parsed_at timestamptz,
  plan public.plan_type not null default 'free',
  kit_credits integer not null default 1 check (kit_credits >= 0),
  subscription_status text,             -- active | canceled | expired | null
  subscription_expires_at timestamptz,
  paystack_customer_code text,
  lemon_squeezy_customer_id text,
  signup_event_sent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.kits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Untitled kit',
  job_url text,
  job_description text,
  source text not null default 'paste' check (source in ('url', 'paste')),
  tone text not null default 'formal' check (tone in ('formal', 'friendly', 'confident')),
  status public.kit_status not null default 'processing',
  cv_snapshot jsonb,
  result jsonb,
  match_score integer check (match_score between 0 and 100),
  missing_skills text[] not null default '{}',
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists kits_user_created_idx on public.kits (user_id, created_at desc);

-- Beta feedback submitted from the in-app feedback button.
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  email text,
  message text not null check (char_length(message) between 1 and 4000),
  mood text check (mood in ('love', 'ok', 'bug')),
  page text,
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_idx on public.feedback (created_at desc);

-- Server-only: webhook idempotency ledger.
create table if not exists public.webhook_events (
  id text primary key,                  -- provider + event id
  provider text not null check (provider in ('paystack', 'lemon_squeezy')),
  event_type text,
  payload jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

-- Server-only: per-user rate-limit ledger.
create table if not exists public.rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  kind text not null,                   -- e.g. 'kit_generation', 'cv_parse'
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_lookup_idx
  on public.rate_limit_events (user_id, kind, created_at desc);

-- ─── Triggers ─────────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists kits_set_updated_at on public.kits;
create trigger kits_set_updated_at before update on public.kits
  for each row execute function public.set_updated_at();

-- Create a profile row for every new auth user (Google and email both).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Row Level Security ───────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.kits enable row level security;
alter table public.feedback enable row level security;
alter table public.webhook_events enable row level security;
alter table public.rate_limit_events enable row level security;

-- webhook_events and rate_limit_events intentionally have NO policies:
-- only the service role (used in server routes) can touch them.

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Column-level guard: users may edit profile/CV fields but never billing fields.
revoke update on public.profiles from public, anon, authenticated;
grant update (
  full_name, avatar_url, country_code,
  cv_file_path, cv_file_name, cv_data, cv_parsed_at,
  signup_event_sent, updated_at
) on public.profiles to authenticated;
grant all on public.profiles to service_role;
grant select, insert on public.profiles to authenticated;

drop policy if exists "kits_select_own" on public.kits;
create policy "kits_select_own" on public.kits
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "kits_insert_own" on public.kits;
create policy "kits_insert_own" on public.kits
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "kits_update_own" on public.kits;
create policy "kits_update_own" on public.kits
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "kits_delete_own" on public.kits;
create policy "kits_delete_own" on public.kits
  for delete to authenticated using (auth.uid() = user_id);

-- Users may submit feedback; only the service role (the API route) can read it.
drop policy if exists "feedback_insert_own" on public.feedback;
create policy "feedback_insert_own" on public.feedback
  for insert to authenticated with check (auth.uid() = user_id);

-- Table privileges (RLS policies alone are not enough if grants are missing).
grant select, insert, update, delete on public.kits to authenticated;
grant all on public.kits to service_role;
grant insert on public.feedback to authenticated;
grant all on public.feedback to service_role;
grant all on public.rate_limit_events to service_role;
grant all on public.webhook_events to service_role;

-- ─── Rate limiting helper ─────────────────────────────────────────────────────
-- Atomically records an event and returns false when the rolling window is full.
create or replace function public.check_rate_limit(
  p_user_id uuid,
  p_kind text,
  p_limit integer,
  p_window_seconds integer
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'rate limit: unauthorized';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user_id::text || ':' || p_kind));

  delete from public.rate_limit_events
  where user_id = p_user_id
    and kind = p_kind
    and created_at < now() - make_interval(secs => p_window_seconds);

  select count(*) into v_count
  from public.rate_limit_events
  where user_id = p_user_id and kind = p_kind;

  if v_count >= p_limit then
    return false;
  end if;

  insert into public.rate_limit_events (user_id, kind) values (p_user_id, p_kind);
  return true;
end $$;

revoke all on function public.check_rate_limit(uuid, text, integer, integer) from public;
grant execute on function public.check_rate_limit(uuid, text, integer, integer) to authenticated;
