-- Gastos futuros planejados (ex.: viagem em março): itens com valor e "já paguei", ligados ou não a um cofrinho
create table public.planned_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  icon text not null default '✈️',
  month date not null, -- primeiro dia do mês em que o gasto acontece
  items jsonb not null default '[]'::jsonb, -- [{ "nome": "Passagem", "valor": 1200, "pago": false }]
  reserve_id uuid references public.reserves on delete set null,
  notes text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.planned_expenses enable row level security;
create policy "own" on public.planned_expenses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create index planned_expenses_user_month_idx on public.planned_expenses (user_id, month);
