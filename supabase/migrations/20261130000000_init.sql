-- Finanças: estrutura inicial
-- Cada linha pertence a um usuário e só ele lê e grava (RLS).

create extension if not exists pgcrypto with schema extensions;

-- Categorias ---------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  kind text not null check (kind in ('expense', 'income')),
  icon text not null default '•',
  color text not null default '#8a8f98',
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, kind, name)
);

-- Contas e cartões ---------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  bank text not null default 'outro' check (bank in ('inter', 'nubank', 'mercadopago', 'outro')),
  type text not null default 'credito' check (type in ('credito', 'debito', 'conta', 'dinheiro')),
  last4 text check (last4 ~ '^\d{4}$'),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index accounts_user_last4 on public.accounts (user_id, bank, last4) where last4 is not null;

-- Lançamentos --------------------------------------------------------------
-- amount: positivo. Estorno = despesa com valor negativo (abate o gasto).
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  amount numeric(12, 2) not null,
  description text not null,
  merchant_raw text,
  merchant_key text,
  category_id uuid references public.categories on delete set null,
  account_id uuid references public.accounts on delete set null,
  occurred_at timestamptz not null default now(),
  method text check (method in ('credito', 'debito', 'pix', 'transferencia', 'boleto', 'dinheiro', 'outro')),
  source text not null default 'manual' check (source in ('manual', 'notificacao', 'openfinance')),
  status text not null default 'confirmado' check (status in ('confirmado', 'a_confirmar')),
  installment_number int,
  installment_total int,
  installment_group uuid,
  external_id text,
  notes text,
  created_at timestamptz not null default now(),
  check ((installment_number is null) = (installment_total is null))
);
create index transactions_user_date on public.transactions (user_id, occurred_at desc);
create index transactions_user_merchant on public.transactions (user_id, merchant_key);
create unique index transactions_user_external on public.transactions (user_id, external_id) where external_id is not null;

-- Regras aprendidas (loja → nome e categoria) ------------------------------
create table public.merchant_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  merchant_key text not null,
  display_name text,
  category_id uuid references public.categories on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, merchant_key)
);

-- Notificações recebidas pelo atalho (o texto original fica guardado) -----
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  app text,
  title text,
  body text not null,
  received_at timestamptz not null default now(),
  status text not null check (status in ('lido', 'ignorado', 'nao_reconhecido', 'duplicado', 'resolvido')),
  reason text,
  rule text,
  transaction_id uuid references public.transactions on delete set null
);
create index notifications_user_date on public.notifications (user_id, received_at desc);

-- Código secreto do atalho (só o hash fica guardado) ----------------------
create table public.ingest_tokens (
  user_id uuid primary key references auth.users on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

-- RLS ----------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.merchant_rules enable row level security;
alter table public.notifications enable row level security;
alter table public.ingest_tokens enable row level security;

create policy "own" on public.categories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own" on public.accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own" on public.transactions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own" on public.merchant_rules for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Notificações: o app lê, marca como resolvida e apaga; quem grava é o servidor.
create policy "own read" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own update" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own delete" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
-- Código do atalho: o app só vê quando foi criado; troca pela função abaixo.
create policy "own read" on public.ingest_tokens for select to authenticated
  using (user_id = (select auth.uid()));

-- Categorias padrão ---------------------------------------------------------
create or replace function public.seed_defaults(uid uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.categories (user_id, name, kind, icon, color, position) values
    (uid, 'Alimentação', 'expense', '🍽️', '#f97316', 1),
    (uid, 'Mercado',     'expense', '🛒', '#22c55e', 2),
    (uid, 'Transporte',  'expense', '🚗', '#3b82f6', 3),
    (uid, 'Assinaturas', 'expense', '📺', '#a855f7', 4),
    (uid, 'Compras',     'expense', '🛍️', '#ec4899', 5),
    (uid, 'Casa',        'expense', '🏠', '#14b8a6', 6),
    (uid, 'Saúde',       'expense', '💊', '#ef4444', 7),
    (uid, 'Lazer',       'expense', '🎮', '#eab308', 8),
    (uid, 'Beleza',      'expense', '💅', '#f472b6', 9),
    (uid, 'Educação',    'expense', '📚', '#6366f1', 10),
    (uid, 'Viagem',      'expense', '✈️', '#0ea5e9', 11),
    (uid, 'Pets',        'expense', '🐾', '#a3794f', 12),
    (uid, 'Transferências', 'expense', '↗️', '#64748b', 13),
    (uid, 'Outros',      'expense', '📦', '#8a8f98', 14),
    (uid, 'Salário',     'income',  '💼', '#22c55e', 1),
    (uid, 'Freelance',   'income',  '🧾', '#14b8a6', 2),
    (uid, 'Pix e transferências', 'income', '↙️', '#3b82f6', 3),
    (uid, 'Rendimentos', 'income',  '📈', '#eab308', 4),
    (uid, 'Reembolsos',  'income',  '↩️', '#a855f7', 5),
    (uid, 'Outros ganhos', 'income', '✨', '#8a8f98', 6)
  on conflict (user_id, kind, name) do nothing;
$$;
revoke all on function public.seed_defaults(uuid) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.seed_defaults(new.id);
  return new;
end;
$$;

do $$
begin
  create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
exception when others then
  raise notice 'trigger em auth.users não criado (%); o app cria as categorias no primeiro acesso', sqlerrm;
end;
$$;

-- Plano B: o app chama isto se entrar sem categorias.
create or replace function public.seed_my_defaults()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  perform public.seed_defaults(auth.uid());
end;
$$;
revoke all on function public.seed_my_defaults() from public, anon;
grant execute on function public.seed_my_defaults() to authenticated;

-- Gera um novo código para o atalho e devolve o código (uma vez só) -------
create or replace function public.rotate_ingest_token()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  uid uuid := auth.uid();
  token text;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.ingest_tokens (user_id, token_hash)
  values (uid, encode(extensions.digest(token, 'sha256'), 'hex'))
  on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now();
  return token;
end;
$$;
revoke all on function public.rotate_ingest_token() from public, anon;
grant execute on function public.rotate_ingest_token() to authenticated;
