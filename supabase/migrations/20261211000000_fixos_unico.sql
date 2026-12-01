-- Gastos fixos: regra de "um por loja" que o app consegue usar ao salvar (a anterior era parcial e travava)
drop index if exists public.recurring_user_key;
alter table public.recurring add constraint recurring_user_merchant unique (user_id, merchant_key);
