-- Gasto dividido: a parte de outra pessoa vira uma linha ligada à compra, com valor negativo
-- (abate o gasto, como um estorno). Quando a pessoa paga, o Pix dela sai dos totais.
alter table public.transactions
  add column if not exists split_of uuid references public.transactions(id) on delete cascade,
  add column if not exists split_with text,
  add column if not exists split_settled_at timestamptz,
  add column if not exists split_settled_tx uuid references public.transactions(id) on delete set null;

create index if not exists transactions_split_of_idx on public.transactions (split_of) where split_of is not null;
