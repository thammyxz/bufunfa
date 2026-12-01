-- Monitor de passagens: acompanha o preço de uma viagem (gasto futuro) e guarda o menor preço de cada dia
create table public.flight_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  plan_id uuid not null references public.planned_expenses on delete cascade,
  origin text not null,                 -- código IATA (cidade ou aeroporto), ex.: SAO
  origin_name text not null,
  origin_airports text not null,        -- aeroportos para o Google Flights, ex.: GRU,CGH,VCP
  destination text not null,
  destination_name text not null,
  destination_airports text not null,
  depart_from date not null,            -- ida entre estas datas
  depart_to date not null,
  nights int not null default 5 check (nights between 1 and 60),
  adults int not null default 1 check (adults between 1 and 9),
  target_price numeric(12, 2),          -- avisar se ficar abaixo disso (por pessoa, ida e volta)
  best jsonb,                           -- { price, depart, ret, source, url, airline }
  top jsonb not null default '[]'::jsonb,
  notified_price numeric(12, 2),
  target_hit boolean not null default false,
  active boolean not null default true,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (plan_id)
);
alter table public.flight_watches enable row level security;
create policy "own" on public.flight_watches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.flight_prices (
  watch_id uuid not null references public.flight_watches on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  price numeric(12, 2) not null,
  depart date,
  ret date,
  source text,
  primary key (watch_id, day)
);
alter table public.flight_prices enable row level security;
create policy "own" on public.flight_prices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
