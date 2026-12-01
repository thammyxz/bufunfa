-- "Não contar": lançamento que fica no extrato mas sai dos totais (ex.: dinheiro só repassado).
alter table public.transactions add column ignored boolean not null default false;
