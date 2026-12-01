// Quais avisos mandar hoje. Código puro (sem rede), para testar e usar na função "avisos".

import type { Account, Transaction } from './types.ts'
import { buildInvoices, buildRecurringList, buildSubscriptions, monthKey, type RecurringRow } from './plan.ts'
import { buildForecast } from './forecast.ts'

export type AlertType = 'fatura' | 'previsao' | 'cobranca' | 'semana' | 'limite' | 'retro'

export const ALERT_LABEL: Record<AlertType, string> = {
  fatura: 'Fatura vencendo',
  previsao: 'Conta que vai ficar negativa',
  cobranca: 'Cobrança repetida ou mais cara',
  semana: 'Resumo da semana (domingo)',
  limite: 'Limite do mês',
  retro: 'Retrospectiva do mês (dia 1)',
}

export interface Alert {
  type: AlertType
  /** Chave única: o mesmo aviso não é mandado duas vezes */
  key: string
  title: string
  body: string
  url: string
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const money = (n: number) => BRL.format(n)
const DM = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const DAY = 86_400_000

export function buildAlerts(opts: {
  today: Date
  accounts: Account[]
  txs: Transaction[]
  recurringRows: RecurringRow[]
  subscriptionCategoryIds: Set<string>
  monthlyLimit: number | null
  keyOf: (name: string) => string
  enabled?: Partial<Record<AlertType, boolean>>
}): Alert[] {
  const on = (t: AlertType) => opts.enabled?.[t] !== false
  const today = new Date(opts.today.getFullYear(), opts.today.getMonth(), opts.today.getDate())
  const tomorrow = new Date(today.getTime() + DAY)
  const accounts = opts.accounts.filter((a) => !a.archived)
  const txs = opts.txs.filter((t) => !t.ignored)
  const alerts: Alert[] = []

  const contas = accounts.filter((a) => a.type === 'conta' && a.balance_updated_at)
  const free = contas.reduce((s, a) => s + (a.balance ?? 0), 0)
  const invoices = buildInvoices(accounts, txs, today, 2)
  const recurring = buildRecurringList(txs, opts.recurringRows, today, opts.keyOf)
  const forecast = buildForecast({ today, free, invoices, recurring, accounts, txs })

  // Fatura que vence hoje ou amanhã
  if (on('fatura')) {
    for (const e of forecast.events) {
      if (e.kind !== 'fatura') continue
      const d = new Date(e.date.getFullYear(), e.date.getMonth(), e.date.getDate())
      if (d.getTime() !== today.getTime() && d.getTime() !== tomorrow.getTime()) continue
      const when = d.getTime() === today.getTime() ? 'hoje' : 'amanhã'
      const value = -e.amount
      let body = `A fatura vence ${when}: ${money(value)}.`
      if (contas.length && free < value) body += ` Livre na conta: ${money(free)}. Passe ${money(Math.ceil((value - free) / 50) * 50)} do cofrinho.`
      alerts.push({ type: 'fatura', key: `fatura:${e.label}:${iso(d)}`, title: e.label, body, url: '/#planejar/faturas' })
    }
  }

  // Conta livre vai ficar negativa nos próximos 7 dias
  if (on('previsao') && contas.length && forecast.firstNegative && forecast.move) {
    const neg = forecast.firstNegative
    if (neg.getTime() - today.getTime() <= 7 * DAY) {
      const at = forecast.points.find((p) => p.date.getTime() === neg.getTime())?.balance ?? forecast.min.balance
      const by = forecast.moveBy && forecast.moveBy.getTime() > today.getTime() ? `até o dia ${DM(forecast.moveBy)}` : 'hoje'
      alerts.push({
        type: 'previsao',
        key: `previsao:${iso(neg)}`,
        title: 'Vai faltar dinheiro na conta',
        body: `No dia ${DM(neg)} a conta livre fica em ${money(at)}. Passe uns ${money(forecast.move)} do cofrinho ${by}.`,
        url: '/#resumo',
      })
    }
  }

  // Assinatura cobrada duas vezes ou mais cara este mês
  if (on('cobranca')) {
    const current = monthKey(today)
    for (const s of buildSubscriptions(txs, today, opts.subscriptionCategoryIds).items) {
      if (s.monthLabelKey !== current) continue
      if (s.charges > 1)
        alerts.push({
          type: 'cobranca',
          key: `cobranca:${s.key}:${current}:${s.charges}`,
          title: `${s.name} cobrou ${s.charges} vezes`,
          body: `Foram ${money(s.monthly)} este mês. Vale ver se não ficaram dois planos ativos.`,
          url: '/#planejar/fixos',
        })
      else if (s.increased)
        alerts.push({
          type: 'cobranca',
          key: `aumento:${s.key}:${current}`,
          title: `${s.name} ficou mais cara`,
          body: `A cobrança deste mês foi de ${money(s.lastAmount)}.`,
          url: '/#planejar/fixos',
        })
    }
  }

  // Resumo da semana, aos domingos
  if (on('semana') && today.getDay() === 0) {
    const spent = (from: number, to: number) =>
      txs
        .filter((t) => t.kind === 'expense')
        .filter((t) => {
          const at = Date.parse(t.occurred_at)
          return at >= from && at < to
        })
        .reduce((s, t) => s + t.amount, 0)
    const end = today.getTime()
    const week = spent(end - 7 * DAY, end)
    const before = spent(end - 14 * DAY, end - 7 * DAY)
    let cmp = ''
    if (before > 0) {
      const pct = Math.round(((week - before) / before) * 100)
      cmp = pct === 0 ? ', igual à anterior' : `, ${Math.abs(pct)}% ${pct < 0 ? 'a menos' : 'a mais'} que a anterior`
    }
    alerts.push({ type: 'semana', key: `semana:${iso(today)}`, title: 'Sua semana', body: `${money(week)} em gastos${cmp}.`, url: '/#resumo' })
  }

  // Limite do mês: 80% e 100%
  if (on('limite') && opts.monthlyLimit) {
    const current = monthKey(today)
    const spent = txs.filter((t) => t.kind === 'expense' && monthKey(new Date(t.occurred_at)) === current).reduce((s, t) => s + t.amount, 0)
    const lim = opts.monthlyLimit
    if (spent > lim)
      alerts.push({ type: 'limite', key: `limite100:${current}`, title: 'Passou do limite do mês', body: `Já foram ${money(spent)} de ${money(lim)}.`, url: '/#planejar/orcamento' })
    else if (spent >= lim * 0.8)
      alerts.push({
        type: 'limite',
        key: `limite80:${current}`,
        title: `${Math.round((spent / lim) * 100)}% do limite do mês`,
        body: `Ainda dá para gastar ${money(lim - spent)} até o fim do mês.`,
        url: '/#planejar/orcamento',
      })
  }

  return alerts
}
