-- Avisos no iPhone (Web Push)

-- Cada aparelho que aceitou receber avisos
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
alter table public.push_subscriptions enable row level security;
create policy "own" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- O que já foi avisado (para não repetir)
create table public.alert_log (
  user_id uuid not null references auth.users on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.alert_log enable row level security;
create policy "own" on public.alert_log for select to authenticated using (user_id = (select auth.uid()));

-- Quais avisos ligados (vazio = todos)
alter table public.user_settings add column alerts jsonb not null default '{}'::jsonb;
