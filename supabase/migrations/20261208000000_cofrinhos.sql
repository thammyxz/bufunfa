-- Cofrinhos (reservas) que vêm do banco, e metas ligadas a eles
create table public.reserves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  account_id uuid references public.accounts on delete cascade,
  external_id text not null,
  name text not null,
  amount numeric(14, 2) not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, external_id)
);
alter table public.reserves enable row level security;
create policy "own" on public.reserves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.goals add column reserve_id uuid references public.reserves on delete set null;
