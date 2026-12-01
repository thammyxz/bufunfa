-- Monitor de preço de produto: acompanha uma compra planejada (gasto futuro) no Google Shopping e na Kabum!
create table public.product_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  plan_id uuid not null references public.planned_expenses on delete cascade,
  query text not null,                  -- o que procurar, ex.: "playstation 5 slim"
  ref_title text not null,              -- o anúncio escolhido na primeira busca
  ref_price numeric(12, 2) not null,
  stores text[] not null default '{}',  -- só estas lojas (vazio: todas)
  target_price numeric(12, 2),
  best jsonb,                           -- { title, store, price, url, source, pix }
  top jsonb not null default '[]'::jsonb,
  notified_price numeric(12, 2),
  target_hit boolean not null default false,
  active boolean not null default true,
  last_checked_at timestamptz,
  last_error text,
  note text,
  created_at timestamptz not null default now(),
  unique (plan_id)
);
alter table public.product_watches enable row level security;
create policy "own" on public.product_watches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.product_prices (
  watch_id uuid not null references public.product_watches on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  price numeric(12, 2) not null,
  primary key (watch_id, day)
);
alter table public.product_prices enable row level security;
create policy "own" on public.product_prices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
