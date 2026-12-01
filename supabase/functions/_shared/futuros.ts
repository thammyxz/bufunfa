// Gastos futuros planejados: quanto falta e quanto guardar por mês até lá.

export interface PlannedItem {
  nome: string
  valor: number
  pago: boolean
}

export interface Planned {
  id: string
  name: string
  icon: string
  /** yyyy-mm-01 */
  month: string
  items: PlannedItem[]
  reserve_id: string | null
  notes: string | null
  done: boolean
}

export interface PlannedSummary {
  total: number
  pago: number
  /** O que ainda vai sair (total menos o que já foi pago) */
  falta: number
  /** Quanto do que falta o cofrinho ligado já cobre */
  cofrinho: number
  /** Falta guardar, descontado o cofrinho */
  guardar: number
  /** Meses para juntar, contando este (mínimo 1) */
  meses: number
  porMes: number
  /** O mês já chegou ou passou */
  chegou: boolean
}

const r2 = (n: number) => Math.round(n * 100) / 100

export function normalizeItems(raw: unknown): PlannedItem[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((i) => ({ nome: String(i?.nome ?? '').trim(), valor: Number(i?.valor) || 0, pago: Boolean(i?.pago) }))
    .filter((i) => i.nome || i.valor)
}

export function summarize(p: Pick<Planned, 'month' | 'items'>, reserveAmount: number | null, today: Date): PlannedSummary {
  const items = normalizeItems(p.items)
  const total = r2(items.reduce((s, i) => s + i.valor, 0))
  const pago = r2(items.filter((i) => i.pago).reduce((s, i) => s + i.valor, 0))
  const falta = r2(Math.max(0, total - pago))
  const cofrinho = r2(Math.min(falta, Math.max(0, reserveAmount ?? 0)))
  const guardar = r2(falta - cofrinho)
  const [y, m] = p.month.slice(0, 7).split('-').map(Number)
  const diff = (y - today.getFullYear()) * 12 + (m - 1 - today.getMonth())
  const meses = Math.max(1, diff)
  return { total, pago, falta, cofrinho, guardar, meses, porMes: r2(Math.ceil((guardar / meses) * 100) / 100), chegou: diff <= 0 }
}

export interface FuturosLine {
  /** O plano mais próximo que ainda pede dinheiro */
  name: string
  month: string
  /** Quanto guardar este mês somando todos os planos ativos */
  porMes: number
  /** O mês do plano já chegou: mostra o que falta pagar */
  chegou: boolean
  falta: number
  outros: number
}

/** A linha do Resumo: o próximo gasto futuro e quanto guardar este mês (nada se não houver plano ativo). */
export function futurosLine(plans: Array<Pick<Planned, 'name' | 'month' | 'items' | 'done' | 'reserve_id'>>, reserveAmount: (id: string | null) => number | null, today: Date): FuturosLine | null {
  const active = plans
    .filter((p) => !p.done)
    .map((p) => ({ p, s: summarize(p, reserveAmount(p.reserve_id), today) }))
    .filter(({ s }) => s.guardar > 0.009)
    .sort((a, b) => a.p.month.localeCompare(b.p.month))
  if (!active.length) return null
  const first = active[0]
  return {
    name: first.p.name,
    month: first.p.month.slice(0, 7),
    porMes: r2(active.filter(({ s }) => !s.chegou).reduce((t, { s }) => t + s.porMes, 0)),
    chegou: first.s.chegou,
    falta: first.s.guardar,
    outros: active.length - 1,
  }
}
