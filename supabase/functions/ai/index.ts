// IA do app (login da dona):
//  { action: 'categorize-pending' }  → categoriza com IA tudo que está sem categoria
//  { action: 'plan-purchase', item, price, installmentTotal?, maxInstallments?, available? } → "Posso comprar?"

import { createClient } from 'npm:@supabase/supabase-js@2'
import { aiKey, categorizePending, claudeJSON, ESTIMATE_SCHEMA, ESTIMATE_SYSTEM, MODEL_SMART, PLAN_SCHEMA, PLAN_SYSTEM } from '../_shared/ai.ts'
import { summarize } from '../_shared/futuros.ts'
import { getOrCreateRetro, prevMonthKey } from '../_shared/retro.ts'
import { ask, type AskMessage } from '../_shared/ask.ts'

// Datas no horário de Brasília (UTC−3)
const toBrt = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString()

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY: string = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
function reply(status: number, data: unknown) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } })
}

const r2 = (n: number) => Math.round(n * 100) / 100
function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Resume a situação financeira para a IA, com números já calculados. */
async function financialContext(userId: string, availableOverride: number | null) {
  const now = new Date()
  const from = new Date(now.getFullYear(), now.getMonth() - 3, 1)
  const to = new Date(now.getFullYear(), now.getMonth() + 13, 1)
  const [{ data: txs }, { data: accounts }, { data: settings }, { data: recurring }, { data: goals }, { data: entries }, { data: planned }, { data: reserves }] = await Promise.all([
    db.from('transactions').select('kind, amount, occurred_at, installment_total, account_id').eq('user_id', userId).eq('ignored', false).gte('occurred_at', from.toISOString()).lt('occurred_at', to.toISOString()),
    db.from('accounts').select('id, name, bank, type, balance, balance_updated_at, archived, credit_limit, available_limit, closing_day, due_day').eq('user_id', userId),
    db.from('user_settings').select('monthly_limit, reserve_min').eq('user_id', userId).maybeSingle(),
    db.from('recurring').select('name, amount, status').eq('user_id', userId).eq('status', 'confirmado'),
    db.from('goals').select('id, name, target, deadline').eq('user_id', userId).eq('archived', false),
    db.from('goal_entries').select('goal_id, amount').eq('user_id', userId),
    db.from('planned_expenses').select('name, month, items, reserve_id').eq('user_id', userId).eq('done', false).order('month'),
    db.from('reserves').select('id, name, amount').eq('user_id', userId),
  ])

  const current = monthKey(now)
  const past = [1, 2, 3].map((i) => monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)))
  const perMonth = new Map<string, { income: number; expense: number; installments: number }>()
  for (const t of txs ?? []) {
    const k = monthKey(new Date(t.occurred_at))
    const b = perMonth.get(k) ?? { income: 0, expense: 0, installments: 0 }
    const v = Number(t.amount)
    if (t.kind === 'income') b.income += v
    else {
      b.expense += v
      if (t.installment_total) b.installments += v
    }
    perMonth.set(k, b)
  }
  const pastData = past.map((k) => perMonth.get(k)).filter((b): b is { income: number; expense: number; installments: number } => Boolean(b && (b.income || b.expense)))
  const avg = (f: (b: { income: number; expense: number; installments: number }) => number) => (pastData.length ? pastData.reduce((s, b) => s + f(b), 0) / pastData.length : 0)
  const avgIncome = avg((b) => b.income)
  const avgExpenseNoInstallments = avg((b) => b.expense - b.installments)

  const nextMonths = Array.from({ length: 12 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() + i, 1)))
  const committed = nextMonths.map((k) => ({ mes: k, parcelas_ja_comprometidas: r2(perMonth.get(k)?.installments ?? 0) }))

  const bankBalances = (accounts ?? []).filter((a) => a.type === 'conta' && !a.archived && a.balance !== null)
  const balanceFromBanks = bankBalances.reduce((s, a) => s + Number(a.balance), 0)
  const saved = new Map<string, number>()
  for (const e of entries ?? []) saved.set(e.goal_id, (saved.get(e.goal_id) ?? 0) + Number(e.amount))
  const cur = perMonth.get(current) ?? { income: 0, expense: 0, installments: 0 }

  // Cartões: limite livre (um por banco, porque os cartões do mesmo banco dividem o limite) e dias da fatura
  const BANK: Record<string, string> = { inter: 'Inter', nubank: 'Nubank', mercadopago: 'Mercado Pago' }
  const cards = new Map<string, { cartao: string; limite_total: number | null; limite_disponivel: number | null; fecha_dia: number | null; vence_dia: number | null }>()
  for (const a of accounts ?? []) {
    if (a.type !== 'credito' || a.archived) continue
    const k = a.bank === 'outro' ? a.id : a.bank
    const prev = cards.get(k)
    const lim = a.credit_limit === null || a.credit_limit === undefined ? null : Number(a.credit_limit)
    if (prev && prev.limite_total !== null) continue
    cards.set(k, {
      cartao: BANK[a.bank] ?? a.name,
      limite_total: lim,
      limite_disponivel: a.available_limit === null || a.available_limit === undefined ? null : Number(a.available_limit),
      fecha_dia: a.closing_day ?? prev?.fecha_dia ?? null,
      vence_dia: a.due_day ?? prev?.vence_dia ?? null,
    })
  }

  return {
    hoje: now.toISOString().slice(0, 10),
    dinheiro_disponivel_agora: availableOverride ?? (bankBalances.length ? r2(balanceFromBanks) : null),
    origem_do_saldo: availableOverride !== null ? 'informado agora pela pessoa' : bankBalances.length ? 'saldo das contas pelo Open Finance' : 'desconhecido',
    reserva_minima_desejada: settings?.reserve_min !== null && settings?.reserve_min !== undefined ? Number(settings.reserve_min) : null,
    limite_de_gastos_por_mes: settings?.monthly_limit ? Number(settings.monthly_limit) : null,
    media_3_meses: {
      meses_com_dados: pastData.length,
      ganhos: r2(avgIncome),
      gastos_sem_parcelas: r2(avgExpenseNoInstallments),
      sobra_media_antes_das_parcelas: r2(avgIncome - avgExpenseNoInstallments),
    },
    mes_atual: { ganhos_ate_agora: r2(cur.income), gastos_ate_agora: r2(cur.expense) },
    gastos_fixos_confirmados: (recurring ?? []).map((r) => ({ nome: r.name, valor: Number(r.amount ?? 0) })),
    parcelas_futuras_por_mes: committed,
    cartoes_de_credito: [...cards.values()],
    gastos_futuros_planejados: (planned ?? []).map((p) => {
      const res = (reserves ?? []).find((r) => r.id === p.reserve_id)
      const s = summarize(p, res ? Number(res.amount) : null, now)
      return { nome: p.name, mes: String(p.month).slice(0, 7), total: s.total, ja_pago: s.pago, ainda_vai_sair: s.falta, cofrinho_ligado: res ? { nome: res.name, cobre: s.cofrinho } : null, guardar_por_mes_ate_la: s.porMes }
    }),
    metas: (goals ?? []).map((g) => ({ nome: g.name, alvo: Number(g.target), guardado: r2(saved.get(g.id) ?? 0), prazo: g.deadline })),
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { ok: false, message: 'Use POST' })

  // Manutenção (chave do agendador): age como a dona do app, para conferir a IA sem o celular
  let user: { id: string } | null = null
  const cronKey = req.headers.get('x-cron-key')
  if (cronKey !== null) {
    const { data: rows } = await db.from('app_secrets').select('name, value').in('name', ['cron_key', 'owner_user_id'])
    const s = Object.fromEntries((rows ?? []).map((r) => [r.name, r.value]))
    if (!s.cron_key || cronKey.length !== s.cron_key.length || cronKey !== s.cron_key) return reply(401, { ok: false })
    user = { id: s.owner_user_id }
  } else {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: auth } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } }
    user = auth?.user ?? null
  }
  if (!user) return reply(401, { ok: false, message: 'Entre no app de novo' })
  if (!aiKey()) return reply(400, { ok: false, message: 'A IA ainda não foi configurada.' })

  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch {
    /* vazio */
  }

  try {
    if (body.action === 'retro') {
      const now = new Date(toBrt(new Date().toISOString()))
      const current = monthKey(new Date(now.getUTCFullYear(), now.getUTCMonth(), 1))
      const bm = body.month
      const month: string = typeof bm === 'string' && /^\d{4}-\d{2}$/.test(bm) ? bm : prevMonthKey(current)
      const r = await getOrCreateRetro(db, user.id, month, toBrt, body.force === true)
      return reply(200, { ok: true, month, ...r })
    }

    if (body.action === 'ask') {
      const msgs = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m: AskMessage) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .slice(-12) as AskMessage[]
      if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return reply(400, { ok: false, message: 'Escreva uma pergunta.' })
      const r = await ask(db, user.id, msgs, toBrt)
      return reply(200, { ok: true, ...r })
    }

    if (body.action === 'categorize-pending') {
      const r = await categorizePending(db, user.id)
      return reply(200, { ok: true, ...r })
    }

    if (body.action === 'plan-purchase') {
      const item = String(body.item ?? '').slice(0, 200).trim() || 'uma compra'
      const price = Number(body.price)
      if (!(price > 0)) return reply(400, { ok: false, message: 'Diga quanto custa.' })
      const installmentTotal = Number(body.installmentTotal) > 0 ? Number(body.installmentTotal) : null
      const maxInstallments = Number(body.maxInstallments) > 0 ? Math.min(48, Math.round(Number(body.maxInstallments))) : null
      const available = body.available !== undefined && body.available !== null && body.available !== '' && Number(body.available) >= 0 ? Number(body.available) : null
      const reserve = body.reserve !== undefined && body.reserve !== null && body.reserve !== '' && Number(body.reserve) >= 0 ? Number(body.reserve) : null
      if (reserve !== null) {
        await db.from('user_settings').upsert({ user_id: user.id, reserve_min: reserve, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      }

      const context = await financialContext(user.id, available)
      if (reserve !== null) context.reserva_minima_desejada = reserve
      const question = {
        compra: item,
        preco_a_vista: price,
        preco_total_parcelado: installmentTotal ?? price,
        parcelas_maximas_oferecidas: maxInstallments ?? 'não informado: você escolhe quantas vezes (até 12x sem juros)',
        a_pessoa_quer_que_voce_escolha_as_parcelas: maxInstallments === null,
        juros_no_parcelado: installmentTotal && installmentTotal > price ? 'sim, o parcelado sai mais caro que à vista' : 'não',
        situacao: context,
      }
      const plan = await claudeJSON<Record<string, unknown>>({
        model: MODEL_SMART,
        system: PLAN_SYSTEM,
        user: JSON.stringify(question),
        schema: PLAN_SCHEMA,
        maxTokens: 6000,
      })
      return reply(200, { ok: true, plan, context: { disponivel: context.dinheiro_disponivel_agora, origem: context.origem_do_saldo, meses: context.media_3_meses.meses_com_dados } })
    }

    // Estimar um gasto futuro (ex.: viagem): valores médios de cada item
    if (body.action === 'estimate-plan') {
      const name = String(body.name ?? '').slice(0, 200).trim()
      const details = String(body.details ?? '').slice(0, 1000).trim()
      const month = String(body.month ?? '').slice(0, 7)
      const items = (Array.isArray(body.items) ? body.items : []).map((i) => String(i).slice(0, 80)).filter(Boolean).slice(0, 12)
      if (!name && !details) return reply(400, { ok: false, message: 'Diga o que é (ex.: viagem para Salvador, 5 dias).' })
      const est = await claudeJSON<Record<string, unknown>>({
        model: MODEL_SMART,
        system: ESTIMATE_SYSTEM,
        user: JSON.stringify({ gasto: name, detalhes: details || null, mes: month || null, itens_que_a_pessoa_listou: items }),
        schema: ESTIMATE_SCHEMA,
        maxTokens: 3000,
      })
      return reply(200, { ok: true, estimate: est })
    }

    return reply(400, { ok: false, message: 'Ação desconhecida' })
  } catch (e) {
    return reply(500, { ok: false, message: e instanceof Error ? e.message : String(e) })
  }
})
