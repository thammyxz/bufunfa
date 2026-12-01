-- Monitor de hospedagem: ligado à viagem (gasto futuro), procura nas datas da passagem mais barata
create table public.hotel_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  plan_id uuid not null references public.planned_expenses on delete cascade,
  place text not null,                  -- onde procurar, ex.: "Salvador" ou "Barra, Salvador"
  min_rating numeric(2, 1) not null default 4 check (min_rating between 3 and 5),
  max_per_night numeric(12, 2),         -- teto por noite (opcional)
  check_in date,                        -- datas da última busca (vêm da passagem)
  check_out date,
  best jsonb,                           -- { name, rating, reviews, total, perNight, url }
  top jsonb not null default '[]'::jsonb,
  notified_price numeric(12, 2),
  active boolean not null default true,
  last_checked_at timestamptz,
  last_error text,
  note text,                            -- aviso no cartão (ex.: acabaram as buscas do mês)
  created_at timestamptz not null default now(),
  unique (plan_id)
);
alter table public.hotel_watches enable row level security;
create policy "own" on public.hotel_watches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.hotel_prices (
  watch_id uuid not null references public.hotel_watches on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  price numeric(12, 2) not null,
  primary key (watch_id, day)
);
alter table public.hotel_prices enable row level security;
create policy "own" on public.hotel_prices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Passagens: o mesmo aviso no cartão quando as buscas do mês acabam
alter table public.flight_watches add column note text;
