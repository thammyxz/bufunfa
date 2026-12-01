-- Saldos reais e faturas vindos do Open Finance
alter table public.accounts
  add column reserved numeric(14, 2),        -- guardado em cofrinhos/caixinhas (contas)
  add column credit_limit numeric(14, 2),    -- limite total (cartões)
  add column available_limit numeric(14, 2), -- limite livre (cartões)
  add column bill_total numeric(14, 2),      -- última fatura fechada
  add column bill_due date,
  add column bill_closing date,
  add column bill_paid boolean;
