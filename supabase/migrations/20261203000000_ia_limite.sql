-- Limite geral do mês, reserva mínima e saldo das contas (para a IA do "Posso comprar?")

create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  monthly_limit numeric(12, 2) check (monthly_limit > 0),
  reserve_min numeric(12, 2) check (reserve_min >= 0),
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
create policy "own" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Saldo das contas (vem do Open Finance; você também pode informar no "Posso comprar?")
alter table public.accounts
  add column balance numeric(14, 2),
  add column balance_updated_at timestamptz;

-- Lojas que a IA já olhou e não soube categorizar (para não perguntar de novo)
alter table public.merchant_rules add column source text not null default 'voce' check (source in ('voce', 'ia'));
