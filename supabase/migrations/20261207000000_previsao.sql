-- Previsão do mês: fixos também podem ser ganhos (ex.: salário) e lembram em qual conta caem
alter table public.recurring
  add column kind text not null default 'expense' check (kind in ('expense', 'income')),
  add column account_id uuid references public.accounts on delete set null;
