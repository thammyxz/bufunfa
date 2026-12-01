-- Cores das categorias no tema "Cédula": as cores das notas de real.
-- Troca só as cores que ainda são as padrão (as que você escolheu ficam como estão).
update public.categories set color = case color
    when '#f97316' then '#e0735f'
    when '#22c55e' then '#6fbf8e'
    when '#3b82f6' then '#5d9bd5'
    when '#a855f7' then '#a57fc0'
    when '#ec4899' then '#d77fa6'
    when '#14b8a6' then '#5fa8a0'
    when '#ef4444' then '#e58c8c'
    when '#eab308' then '#e8a23e'
    when '#f472b6' then '#e39bc0'
    when '#6366f1' then '#8a8fd6'
    when '#0ea5e9' then '#6fb3d9'
    when '#a3794f' then '#c89a4e'
    when '#64748b' then '#7f95a6'
    when '#8a8f98' then '#a89a8a'
    else color end
where color in ('#f97316', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#ef4444', '#eab308', '#f472b6', '#6366f1', '#0ea5e9', '#a3794f', '#64748b', '#8a8f98');

alter table public.categories alter column color set default '#a89a8a';

create or replace function public.seed_defaults(uid uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.categories (user_id, name, kind, icon, color, position) values
    (uid, 'Alimentação', 'expense', '🍽️', '#e0735f', 1),
    (uid, 'Mercado',     'expense', '🛒', '#6fbf8e', 2),
    (uid, 'Transporte',  'expense', '🚗', '#5d9bd5', 3),
    (uid, 'Assinaturas', 'expense', '📺', '#a57fc0', 4),
    (uid, 'Compras',     'expense', '🛍️', '#d77fa6', 5),
    (uid, 'Casa',        'expense', '🏠', '#5fa8a0', 6),
    (uid, 'Saúde',       'expense', '💊', '#e58c8c', 7),
    (uid, 'Lazer',       'expense', '🎮', '#e8a23e', 8),
    (uid, 'Beleza',      'expense', '💅', '#e39bc0', 9),
    (uid, 'Educação',    'expense', '📚', '#8a8fd6', 10),
    (uid, 'Viagem',      'expense', '✈️', '#6fb3d9', 11),
    (uid, 'Pets',        'expense', '🐾', '#c89a4e', 12),
    (uid, 'Transferências', 'expense', '↗️', '#7f95a6', 13),
    (uid, 'Outros',      'expense', '📦', '#a89a8a', 14),
    (uid, 'Salário',     'income',  '💼', '#6fbf8e', 1),
    (uid, 'Freelance',   'income',  '🧾', '#5fa8a0', 2),
    (uid, 'Pix e transferências', 'income', '↙️', '#5d9bd5', 3),
    (uid, 'Rendimentos', 'income',  '📈', '#e8a23e', 4),
    (uid, 'Reembolsos',  'income',  '↩️', '#a57fc0', 5),
    (uid, 'Outros ganhos', 'income', '✨', '#a89a8a', 6)
  on conflict (user_id, kind, name) do nothing;
$$;
revoke all on function public.seed_defaults(uuid) from public, anon, authenticated;
