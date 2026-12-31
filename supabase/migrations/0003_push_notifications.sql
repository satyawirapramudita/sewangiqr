-- ============================================================================
-- Migration 0003: Web Push Notifications & In-App Red Dot Indicators
-- 100% Additive & Non-Breaking (safe to apply on production main database)
-- ============================================================================

-- 1. Tabel langganan Web Push (Desktop Browser & Mobile PWA)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index FK untuk lookup cepat saat broadcast / targeted push
create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

-- Row Level Security (RLS): pengguna hanya boleh mengelola subscription miliknya sendiri
alter table public.push_subscriptions enable row level security;

drop policy if exists "Users can view own push subscriptions" on public.push_subscriptions;
create policy "Users can view own push subscriptions"
  on public.push_subscriptions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own push subscriptions" on public.push_subscriptions;
create policy "Users can insert own push subscriptions"
  on public.push_subscriptions
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own push subscriptions" on public.push_subscriptions;
create policy "Users can update own push subscriptions"
  on public.push_subscriptions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own push subscriptions" on public.push_subscriptions;
create policy "Users can delete own push subscriptions"
  on public.push_subscriptions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 2. Kolom penanda terakhir kali pengguna membuka halaman Rapat (untuk Red Dot Rapat)
alter table public.profiles
  add column if not exists last_seen_sessions_at timestamptz;
