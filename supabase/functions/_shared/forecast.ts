// Previsão do saldo livre nos próximos dias: faturas, fixos e ganhos fixos. Sem acesso a rede.

import type { Account, Transaction } from './types.ts'
import type { InvoiceGroup, RecurringItem } from './plan.ts'

export interface ForecastEvent {
  date: Date
  label: string
  /** Positivo entra, negativo sai */
  amount: number
  kind: 'fatura' | 'fixo' | 'ganho'
  /** Parte estimada (compras que ainda devem entrar na fatura até ela fechar) */
  estimated: number
}

export interface Forecast {
  start: number
  events: ForecastEvent[]
  points: Array<{ date: Date; balance: number }>
  min: { date: Date; balance: number }
  end: number
  /** Primeiro dia em que a conta livre fica negativa */
  firstNegative: Date | null
  /** Quanto passar do cofrinho (arredondado para cima, de 50 em 50) e até quando */
  move: number | null
  moveBy: Date | null
}

const DAY = 86_400_000
const r2 = (n: number) => Math.round(n * 100) / 100

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function clampDay(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(day, last))
}

/** Média diária de compras no cartão (sem parcelas) nos últimos 60 dias. */
export function cardDailyAverage(accountIds: Set<string>, txs: Transaction[], today: Date): number {
  const from = startOfDay(today).getTime() - 60 * DAY
  let sum = 0
  for (const t of txs) {
    if (t.kind !== 'expense' || t.ignored || t.installment_total || !t.account_id || !accountIds.has(t.account_id)) continue
    const at = new Date(t.occurred_at).getTime()
    if (at >= from && at < startOfDay(today).getTime()) sum += t.amount
  }
  return Math.max(0, sum / 60)
}

export function buildForecast(opts: {
  today: Date
  free: number
  invoices: InvoiceGroup[]
  recurring: RecurringItem[]
  accounts: Account[]
  txs: Transaction[]
  days?: number
}): Forecast {
  const today = startOfDay(opts.today)
  const end = new Date(today.getTime() + (opts.days ?? 30) * DAY)
  const inRange = (d: Date) => d >= today && d <= end
  const creditIds = new Set(opts.accounts.filter((a) => a.type === 'credito').map((a) => a.id))
  const events: ForecastEvent[] = []

  // Faturas
  for (const g of opts.invoices) {
    const groupIds = new Set(opts.accounts.filter((a) => a.type === 'credito' && (a.bank === g.id || a.id === g.id)).map((a) => a.id))
    // Já fechou e ainda não venceu: vale o valor do banco; sem ele, a soma dos lançamentos
    const openDue = g.invoices[0]?.due
    const bankBill =
      g.lastBill && inRange(g.lastBill.due) && g.lastBill.paid !== true && g.lastBill.total > 0.009 && (!openDue || Math.abs(g.lastBill.due.getTime() - openDue.getTime()) > 4 * DAY)
        ? g.lastBill
        : null
    if (bankBill) {
      events.push({ date: bankBill.due, label: `Fatura ${g.name}`, amount: -r2(bankBill.total), kind: 'fatura', estimated: 0 })
    } else if (g.pending && inRange(g.pending.due)) {
      const paidAtBank = g.lastBill && g.lastBill.paid === true && Math.abs(g.lastBill.due.getTime() - g.pending.due.getTime()) < 4 * DAY
      if (!paidAtBank && g.pending.total > 0.009) events.push({ date: g.pending.due, label: `Fatura ${g.name}`, amount: -r2(g.pending.total), kind: 'fatura', estimated: 0 })
    }
    // Abertas que vencem no período; a primeira ainda recebe compras até fechar
    g.invoices.forEach((inv, i) => {
      if (!inRange(inv.due)) return
      let estimated = 0
      if (i === 0 && inv.closing > today) {
        const daysLeft = Math.round((inv.closing.getTime() - today.getTime()) / DAY)
        estimated = r2(cardDailyAverage(groupIds, opts.txs, opts.today) * daysLeft)
      }
      const total = r2(inv.total + estimated)
      if (total > 0.009) events.push({ date: inv.due, label: `Fatura ${g.name}`, amount: -total, kind: 'fatura', estimated })
    })
  }

  // Fixos e ganhos fixos (os pagos no cartão já estão na fatura)
  for (const r of opts.recurring) {
    if (r.accountId && creditIds.has(r.accountId)) continue
    if (!(r.amount > 0)) continue
    for (let off = 0; off <= 1; off++) {
      const date = clampDay(today.getFullYear(), today.getMonth() + off, r.day)
      if (!inRange(date)) continue
      if (off === 0 && r.paidThisMonth) continue
      events.push({ date, label: r.name, amount: r.kind === 'income' ? r.amount : -r.amount, kind: r.kind === 'income' ? 'ganho' : 'fixo', estimated: 0 })
    }
  }

  events.sort((a, b) => a.date.getTime() - b.date.getTime() || b.amount - a.amount)

  // Saldo dia a dia (no mesmo dia, entradas e saídas se somam)
  const points: Forecast['points'] = []
  let balance = opts.free
  let min = { date: today, balance }
  let firstNegative: Date | null = balance < 0 ? today : null
  for (let t = today.getTime(); t <= end.getTime(); t += DAY) {
    const day = new Date(t)
    for (const e of events) if (startOfDay(e.date).getTime() === t) balance += e.amount
    balance = r2(balance)
    points.push({ date: day, balance })
    if (balance < min.balance) min = { date: day, balance }
    if (balance < 0 && !firstNegative) firstNegative = day
  }

  const move = min.balance < 0 ? Math.ceil(-min.balance / 50) * 50 : null
  const moveBy = firstNegative ? new Date(Math.max(today.getTime(), firstNegative.getTime() - DAY)) : null
  return { start: opts.free, events, points, min, end: balance, firstNegative, move, moveBy }
}
