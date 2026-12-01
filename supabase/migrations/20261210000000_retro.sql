-- Retrospectiva do mês (gerada uma vez por mês)
create table public.retros (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  stats jsonb not null,
  ai jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, month)
);
alter table public.retros enable row level security;
create policy "own" on public.retros for select to authenticated using (user_id = (select auth.uid()));
