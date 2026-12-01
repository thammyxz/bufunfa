-- Etapa 4: orçamento, faturas, gastos fixos e metas

-- Orçamento: limite mensal por categoria de gasto
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  category_id uuid not null references public.categories on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (user_id, category_id)
);

-- Faturas: dia de fechamento e de vencimento do cartão
alter table public.accounts
  add column closing_day int check (closing_day between 1 and 31),
  add column due_day int check (due_day between 1 and 31);

-- Gastos fixos: confirmados ou ignorados (os detectados sozinhos não precisam estar aqui)
create table public.recurring (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  merchant_key text,
  name text not null,
  amount numeric(12, 2),
  day int check (day between 1 and 31),
  category_id uuid references public.categories on delete set null,
  status text not null default 'confirmado' check (status in ('confirmado', 'ignorado')),
  created_at timestamptz not null default now()
);
create unique index recurring_user_key on public.recurring (user_id, merchant_key) where merchant_key is not null;

-- Metas de economia
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  icon text not null default '🎯',
  target numeric(12, 2) not null check (target > 0),
  deadline date,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.goal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  goal_id uuid not null references public.goals on delete cascade,
  amount numeric(12, 2) not null,
  created_at timestamptz not null default now()
);
create index goal_entries_goal on public.goal_entries (goal_id);

alter table public.budgets enable row level security;
alter table public.recurring enable row level security;
alter table public.goals enable row level security;
alter table public.goal_entries enable row level security;

create policy "own" on public.budgets for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own" on public.recurring for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own" on public.goals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own" on public.goal_entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
