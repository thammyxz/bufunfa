-- Etapa 3: Open Finance (Meu Pluggy)

-- Conexões (uma por banco) ---------------------------------------------------
create table public.pluggy_items (
  item_id text primary key,
  user_id uuid not null references auth.users on delete cascade,
  bank text,
  connector_name text,
  status text,
  last_error text,
  consent_expires_at timestamptz,
  last_sync_at timestamptz,
  last_sync_count int,
  created_at timestamptz not null default now()
);
alter table public.pluggy_items enable row level security;
create policy "own read" on public.pluggy_items for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own delete" on public.pluggy_items for delete to authenticated
  using (user_id = (select auth.uid()));

-- Conta/cartão do app ↔ conta na Pluggy
alter table public.accounts add column pluggy_account_id text;
create unique index accounts_pluggy on public.accounts (user_id, pluggy_account_id) where pluggy_account_id is not null;

-- Segredos internos (só o servidor lê: RLS ligada e nenhuma política) -------
create table public.app_secrets (
  name text primary key,
  value text not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

insert into public.app_secrets (name, value) values
  ('pluggy_webhook_key', encode(extensions.gen_random_bytes(24), 'hex')),
  ('cron_key', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (name) do nothing;

-- App de uma pessoa só: a dona é o primeiro login criado.
insert into public.app_secrets (name, value)
select 'owner_user_id', id::text from auth.users order by created_at limit 1
on conflict (name) do nothing;
