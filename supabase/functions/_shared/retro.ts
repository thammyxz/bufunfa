// Retrospectiva do mês: números calculados aqui; a IA só escreve o título, curiosidades e a dica.

import type { Transaction } from './types.ts'
import { buildSubscriptions, monthKey } from './plan.ts'
import { claudeJSON, MODEL_SMART } from './ai.ts'

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const r2 = (n: number) => Math.round(n * 100) / 100

import type { RetroAi, RetroStats } from './retro-types.ts'
export type { RetroAi, RetroStats } from './retro-types.ts'

export function prevMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return monthKey(new Date(y, m - 2, 1))
}

export function monthName(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${MONTHS[m - 1]} de ${y}`
}

/** Números do mês (yyyy-mm). `txs` deve ter o mês e o anterior, sem os "não contar". */
export function retroStats(txs: Transaction[], key: string, categories: Array<{ id: string; name: string; kind: string }>): RetroStats {
  const prevKey = prevMonthKey(key)
  const inMonth = txs.filter((t) => monthKey(new Date(t.occurred_at)) === key && !t.ignored)
  const prev = txs.filter((t) => monthKey(new Date(t.occurred_at)) === prevKey && !t.ignored)
  const exp = inMonth.filter((t) => t.kind === 'expense')
  const income = r2(inMonth.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0))
  const expense = r2(exp.reduce((s, t) => s + t.amount, 0))
  const catName = new Map(categories.map((c) => [c.id, c.name]))

  const byCat = new Map<string, number>()
  for (const t of exp) byCat.set(t.category_id ? (catName.get(t.category_id) ?? 'Outros') : 'A categorizar', (byCat.get(t.category_id ? (catName.get(t.category_id) ?? 'Outros') : 'A categorizar') ?? 0) + t.amount)
  const cats = [...byCat.entries()]
    .filter(([, v]) => v > 0.004)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, amount]) => ({ name, amount: r2(amount), pct: expense > 0 ? Math.round((amount / expense) * 100) : 0 }))

  const big = [...exp].sort((a, b) => b.amount - a.amount)[0]
  const byMerchant = new Map<string, { name: string; count: number; total: number }>()
  for (const t of exp) {
    if (t.amount <= 0) continue
    const k = t.merchant_key || t.description.toUpperCase()
    const m = byMerchant.get(k) ?? { name: t.description, count: 0, total: 0 }
    m.count++
    m.total = r2(m.total + t.amount)
    byMerchant.set(k, m)
  }
  const merchants = [...byMerchant.values()].sort((a, b) => b.total - a.total).slice(0, 15)

  const [y, m] = key.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  const spendDays = new Set(exp.filter((t) => t.amount > 0).map((t) => new Date(t.occurred_at).getDate()))
  const subIds = new Set(categories.filter((c) => c.kind === 'expense' && /assinatura|streaming/i.test(c.name)).map((c) => c.id))
  const subs = buildSubscriptions(txs, new Date(y, m - 1, days), subIds)

  return {
    month: key,
    label: monthName(key),
    income,
    expense,
    saved: r2(income - expense),
    prevExpense: prev.length ? r2(prev.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amount, 0)) : null,
    prevLabel: monthName(prevKey),
    categories: cats,
    biggest: big ? { description: big.description, amount: r2(big.amount), day: new Date(big.occurred_at).getDate() } : null,
    merchants,
    subscriptions: { monthly: subs.monthly, yearly: subs.yearly },
    noSpendDays: days - spendDays.size,
    days,
  }
}

const RETRO_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['titulo', 'curiosidades', 'dica'],
  properties: {
    titulo: { type: 'string', description: 'Uma frase curta e simpática resumindo o mês (até 60 caracteres)' },
    curiosidades: { type: 'array', items: { type: 'string' }, description: '3 curiosidades curtas sobre os gastos, com números' },
    dica: { type: 'string', description: 'Uma dica prática e concreta para o próximo mês (até 2 frases)' },
  },
}

const RETRO_SYSTEM = `Você escreve a retrospectiva mensal das finanças de uma pessoa no Brasil, como um resumo de "stories". Tom leve, positivo e direto, sem julgamentos.
- Use só os números dados. Valores em reais no formato brasileiro (R$ 1.234,56).
- Curiosidades: junte lojas do mesmo tipo quando fizer sentido (ex.: Uber e 99 = corridas; vários "iFood" = pedidos de delivery) e diga quantas vezes e quanto foi.
- A dica deve ser específica para estes dados (ex.: assinatura cobrada em dobro, categoria que cresceu, quanto daria para guardar).
- Português do Brasil, frases curtas.`

export async function retroText(stats: RetroStats): Promise<RetroAi> {
  return claudeJSON<RetroAi>({ model: MODEL_SMART, system: RETRO_SYSTEM, user: JSON.stringify(stats), schema: RETRO_SCHEMA, maxTokens: 2000 })
}

// deno-lint-ignore no-explicit-any
type Db = any

/** Gera (ou devolve a já gerada) retrospectiva de um mês. `shift` converte as datas para o horário de Brasília. */
export async function getOrCreateRetro(db: Db, userId: string, key: string, shift: (iso: string) => string, force = false) {
  if (!force) {
    const { data } = await db.from('retros').select('stats, ai').eq('user_id', userId).eq('month', key).maybeSingle()
    if (data) return data as { stats: RetroStats; ai: RetroAi | null }
  }
  const [y, m] = key.split('-').map(Number)
  const from = new Date(Date.UTC(y, m - 2, 1, 3)).toISOString()
  const to = new Date(Date.UTC(y, m, 1, 3)).toISOString()
  const [{ data: txs }, { data: cats }] = await Promise.all([
    db.from('transactions').select('*').eq('user_id', userId).eq('ignored', false).gte('occurred_at', from).lt('occurred_at', to).limit(5000),
    db.from('categories').select('id, name, kind').eq('user_id', userId),
  ])
  const list = ((txs ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount), occurred_at: shift(t.occurred_at) }))
  const stats = retroStats(list, key, cats ?? [])
  let ai: RetroAi | null = null
  try {
    if (stats.expense > 0 || stats.income > 0) ai = await retroText(stats)
  } catch (e) {
    console.error('retro ia', e)
  }
  await db.from('retros').upsert({ user_id: userId, month: key, stats, ai, created_at: new Date().toISOString() }, { onConflict: 'user_id,month' })
  return { stats, ai }
}
