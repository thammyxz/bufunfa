// Cálculos do Planejar: gastos fixos, faturas, orçamento e metas. Sem acesso a rede.

import type { Account, Transaction } from './types.ts'

export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function addMonthKey(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number)
  return monthKey(new Date(y, m - 1 + delta, 1))
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

// ---------------------------------------------------------------- Fixos

export interface RecurringItem {
  key: string
  merchantKey: string | null
  name: string
  amount: number
  day: number
  categoryId: string | null
  /** Gasto ou ganho fixo (ex.: salário) */
  kind: 'expense' | 'income'
  /** Conta ou cartão onde costuma cair */
  accountId: string | null
  paidThisMonth: boolean
  paidAmount: number | null
  source: 'detectado' | 'confirmado' | 'manual'
  recurringId: string | null
}

export interface RecurringRow {
  id: string
  merchant_key: string | null
  name: string
  amount: number | null
  day: number | null
  category_id: string | null
  status: 'confirmado' | 'ignorado'
  kind?: 'expense' | 'income'
  account_id?: string | null
}

/**
 * Detecta gastos e ganhos que se repetem: aparecem em pelo menos 2 dos 3 meses anteriores,
 * no máximo ~1 vez por mês, com valor parecido (variação até 30%). Parcelas e "não contar" ficam de fora.
 */
export function detectRecurring(txs: Transaction[], today: Date): Map<string, Omit<RecurringItem, 'paidThisMonth' | 'paidAmount' | 'source' | 'recurringId'>> {
  const current = monthKey(today)
  const prev = [addMonthKey(current, -1), addMonthKey(current, -2), addMonthKey(current, -3)]
  const groups = new Map<string, Transaction[]>()
  for (const t of txs) {
    if (t.amount <= 0 || t.installment_total || !t.merchant_key || t.ignored) continue
    const g = `${t.kind}:${t.merchant_key}`
    const arr = groups.get(g)
    if (arr) arr.push(t)
    else groups.set(g, [t])
  }
  const out = new Map<string, Omit<RecurringItem, 'paidThisMonth' | 'paidAmount' | 'source' | 'recurringId'>>()
  for (const [, list] of groups) {
    const key = list[0].merchant_key!
    const inPrev = list.filter((t) => prev.includes(monthKey(new Date(t.occurred_at))))
    const months = new Set(inPrev.map((t) => monthKey(new Date(t.occurred_at))))
    if (months.size < 2) continue
    if (inPrev.length / months.size > 1.5) continue // muitas vezes por mês: é consumo, não conta fixa
    const amounts = inPrev.map((t) => t.amount)
    if (Math.max(...amounts) / Math.min(...amounts) > 1.3) continue
    const latest = [...list].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0]
    const accCount = new Map<string, number>()
    for (const t of inPrev) if (t.account_id) accCount.set(t.account_id, (accCount.get(t.account_id) ?? 0) + 1)
    const accountId = [...accCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    out.set(`${latest.kind}:${key}`, {
      key,
      merchantKey: key,
      kind: latest.kind,
      accountId,
      name: latest.description,
      amount: Math.round(median(amounts) * 100) / 100,
      day: Math.round(median(inPrev.map((t) => new Date(t.occurred_at).getDate()))),
      categoryId: latest.category_id,
    })
  }
  return out
}

export function buildRecurringList(txs: Transaction[], rows: RecurringRow[], today: Date, keyOf: (name: string) => string): RecurringItem[] {
  const current = monthKey(today)
  const detected = detectRecurring(txs, today)
  const ignored = new Set(rows.filter((r) => r.status === 'ignorado' && r.merchant_key).map((r) => r.merchant_key!))
  const items: RecurringItem[] = []

  const thisMonth = txs.filter((t) => monthKey(new Date(t.occurred_at)) === current && !t.ignored)
  const paidFor = (merchantKey: string | null, name: string, kind: 'expense' | 'income' = 'expense') => {
    const k = merchantKey ?? keyOf(name)
    const hit = thisMonth.find((t) => t.kind === kind && (t.merchant_key === k || keyOf(t.description) === k))
    return hit ? hit.amount : null
  }

  const confirmedKeys = new Set<string>()
  for (const r of rows) {
    if (r.status !== 'confirmado') continue
    const kind = r.kind ?? 'expense'
    const det = r.merchant_key ? detected.get(`${kind}:${r.merchant_key}`) : undefined
    if (r.merchant_key) confirmedKeys.add(r.merchant_key)
    const paid = paidFor(r.merchant_key, r.name, kind)
    items.push({
      key: r.id,
      merchantKey: r.merchant_key,
      name: r.name,
      amount: r.amount ?? det?.amount ?? 0,
      day: r.day ?? det?.day ?? 1,
      categoryId: r.category_id ?? det?.categoryId ?? null,
      kind,
      accountId: r.account_id ?? det?.accountId ?? null,
      paidThisMonth: paid !== null,
      paidAmount: paid,
      source: r.merchant_key ? 'confirmado' : 'manual',
      recurringId: r.id,
    })
  }
  for (const d of detected.values()) {
    const key = d.merchantKey!
    if (ignored.has(key) || confirmedKeys.has(key)) continue
    const paid = paidFor(key, d.name, d.kind)
    items.push({ ...d, paidThisMonth: paid !== null, paidAmount: paid, source: 'detectado', recurringId: null })
  }
  return items.sort((a, b) => a.day - b.day)
}

// ---------------------------------------------------------------- Faturas

export interface InvoiceInfo {
  /** Mês de vencimento, yyyy-mm */
  dueMonth: string
  closing: Date
  due: Date
}

function clampDay(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate()
  return new Date(year, month, Math.min(day, last))
}

/**
 * Em qual fatura cai uma compra. Compra até o dia do fechamento entra na fatura que fecha naquele mês;
 * depois dele, na do mês seguinte. Sem dias configurados: fecha no último dia do mês e vence no dia 10 do seguinte.
 */
export function invoiceFor(date: Date, closingDay: number | null, dueDay: number | null): InvoiceInfo {
  const C = closingDay ?? 31
  const D = dueDay ?? 10
  const closesThisMonth = clampDay(date.getFullYear(), date.getMonth(), C)
  const sameDayOrBefore = date.getDate() <= closesThisMonth.getDate()
  const closing = sameDayOrBefore ? closesThisMonth : clampDay(date.getFullYear(), date.getMonth() + 1, C)
  const dueMonthOffset = D > C ? 0 : 1
  const due = clampDay(closing.getFullYear(), closing.getMonth() + dueMonthOffset, D)
  return { dueMonth: monthKey(due), closing, due }
}

export interface InvoiceGroup {
  id: string
  name: string
  configured: boolean
  closingDay: number | null
  dueDay: number | null
  invoices: Array<{ dueMonth: string; due: Date; closing: Date; total: number; count: number; installments: number }>
  /** Limite do cartão (do banco) */
  creditLimit: number | null
  availableLimit: number | null
  /** Última fatura fechada (do banco) */
  lastBill: { total: number; due: Date; paid: boolean | null } | null
  /** Fatura que já fechou e ainda não venceu, somada pelos lançamentos */
  pending: { due: Date; closing: Date; total: number } | null
}

function localDate(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Agrupa os cartões por banco (cartões virtuais do mesmo banco caem na mesma fatura). */
export function buildInvoices(accounts: Account[], txs: Transaction[], today: Date, months = 6): InvoiceGroup[] {
  const credit = accounts.filter((a) => a.type === 'credito')
  const groups = new Map<string, Account[]>()
  for (const a of credit) {
    const k = a.bank === 'outro' ? a.id : a.bank
    groups.set(k, [...(groups.get(k) ?? []), a])
  }
  const result: InvoiceGroup[] = []
  for (const [id, accs] of groups) {
    const ids = new Set(accs.map((a) => a.id))
    const ref = accs.find((a) => a.closing_day) ?? accs[0]
    const closingDay = ref.closing_day ?? null
    const dueDay = ref.due_day ?? null
    const firstOpen = invoiceFor(today, closingDay, dueDay)
    const buckets = new Map<string, { due: Date; closing: Date; total: number; count: number; installments: number }>()
    for (let i = 0; i < months; i++) {
      const probe = new Date(firstOpen.closing.getFullYear(), firstOpen.closing.getMonth() + i, Math.min(firstOpen.closing.getDate(), 28))
      const inv = invoiceFor(probe, closingDay, dueDay)
      buckets.set(inv.dueMonth, { due: inv.due, closing: inv.closing, total: 0, count: 0, installments: 0 })
    }
    const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const prevInv = invoiceFor(new Date(firstOpen.closing.getFullYear(), firstOpen.closing.getMonth() - 1, Math.min(firstOpen.closing.getDate(), 28)), closingDay, dueDay)
    let pending: InvoiceGroup['pending'] = null
    if (prevInv.due >= startToday && prevInv.dueMonth !== firstOpen.dueMonth) {
      let total = 0
      for (const t of txs) {
        if (!t.account_id || !ids.has(t.account_id) || t.kind !== 'expense' || t.ignored) continue
        if (invoiceFor(new Date(t.occurred_at), closingDay, dueDay).dueMonth === prevInv.dueMonth) total += t.amount
      }
      pending = { due: prevInv.due, closing: prevInv.closing, total: Math.round(total * 100) / 100 }
    }
    for (const t of txs) {
      if (t.ignored) continue
      if (!t.account_id || !ids.has(t.account_id) || t.kind !== 'expense') continue
      const inv = invoiceFor(new Date(t.occurred_at), closingDay, dueDay)
      const b = buckets.get(inv.dueMonth)
      if (!b) continue
      b.total += t.amount
      b.count++
      if (t.installment_total) b.installments += t.amount
    }
    const name = accs[0].bank === 'outro' ? accs[0].name : ({ inter: 'Inter', nubank: 'Nubank', mercadopago: 'Mercado Pago' } as Record<string, string>)[accs[0].bank]
    const withLimit = accs.find((a) => a.credit_limit !== null && a.credit_limit !== undefined)
    const withBill = accs.filter((a) => a.bill_due).sort((a, b) => (b.bill_due ?? '').localeCompare(a.bill_due ?? ''))[0]
    result.push({
      id,
      name,
      creditLimit: withLimit?.credit_limit ?? null,
      availableLimit: withLimit?.available_limit ?? null,
      lastBill: withBill ? { total: Number(withBill.bill_total ?? 0), due: localDate(withBill.bill_due!), paid: withBill.bill_paid ?? null } : null,
      pending,
      configured: Boolean(closingDay && dueDay),
      closingDay,
      dueDay,
      invoices: [...buckets.entries()].map(([dueMonth, b]) => ({ dueMonth, ...b, total: Math.round(b.total * 100) / 100 })),
    })
  }
  return result
}

// ---------------------------------------------------------------- Orçamento

export type BudgetLevel = 'ok' | 'atencao' | 'estourou'

export function budgetLevel(spent: number, limit: number): BudgetLevel {
  if (spent > limit) return 'estourou'
  if (spent >= limit * 0.8) return 'atencao'
  return 'ok'
}

/** Quanto ainda dá para gastar por dia até o fim do mês. */
export function perDayLeft(spent: number, limit: number, today: Date): number {
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  const daysLeft = last - today.getDate() + 1
  return Math.max(0, (limit - spent) / daysLeft)
}

// ---------------------------------------------------------------- Metas

/** Quanto guardar por mês para chegar na meta até o prazo (contando o mês atual). */
export function monthlyNeeded(target: number, saved: number, deadline: string | null, today: Date): number | null {
  if (!deadline) return null
  const [y, m] = deadline.split('-').map(Number)
  const months = (y - today.getFullYear()) * 12 + (m - 1 - today.getMonth()) + 1
  const left = Math.max(0, target - saved)
  if (left === 0) return 0
  if (months <= 0) return left
  return Math.ceil((left / months) * 100) / 100
}

// ---------------------------------------------------------------- Evolução

export interface MonthTotals {
  month: string
  income: number
  expense: number
}

export function monthlyTotals(txs: Transaction[], endMonth: string, count: number, categoryId?: string | null): MonthTotals[] {
  const keys = Array.from({ length: count }, (_, i) => addMonthKey(endMonth, i - count + 1))
  const map = new Map(keys.map((k) => [k, { month: k, income: 0, expense: 0 }]))
  for (const t of txs) {
    const b = map.get(monthKey(new Date(t.occurred_at)))
    if (!b) continue
    if (categoryId !== undefined && categoryId !== null && t.category_id !== categoryId) continue
    if (t.kind === 'income') b.income += t.amount
    else b.expense += t.amount
  }
  return keys.map((k) => map.get(k)!)
}

// ---------------------------------------------------------------- Assinaturas

export interface Subscription {
  key: string
  name: string
  categoryId: string | null
  /** Quanto custou no último mês em que cobrou */
  monthly: number
  day: number
  lastAmount: number
  /** Mais de uma cobrança no mesmo mês */
  charges: number
  increased: boolean
  isNew: boolean
  monthLabelKey: string
}

/**
 * Radar de assinaturas: lançamentos das categorias de assinatura nos últimos 3 meses,
 * agrupados por loja. Marca cobrança repetida no mês, aumento de preço e assinatura nova.
 */
export function buildSubscriptions(txs: Transaction[], today: Date, categoryIds: Set<string>): { items: Subscription[]; monthly: number; yearly: number; iof: number } {
  const current = monthKey(today)
  const window = [addMonthKey(current, -2), addMonthKey(current, -1), current]
  const groups = new Map<string, Transaction[]>()
  let iofCur = 0
  let iofPrev = 0
  for (const t of txs) {
    if (t.kind !== 'expense' || t.ignored || t.amount <= 0) continue
    const mk = monthKey(new Date(t.occurred_at))
    if (!window.includes(mk)) continue
    if (/\biof\b/i.test(t.description) && (mk === current || mk === window[1])) {
      if (mk === current) iofCur += t.amount
      else iofPrev += t.amount
      continue
    }
    if (!t.category_id || !categoryIds.has(t.category_id) || t.installment_total) continue
    const key = t.merchant_key || t.description.toUpperCase()
    const arr = groups.get(key)
    if (arr) arr.push(t)
    else groups.set(key, [t])
  }
  const items: Subscription[] = []
  for (const [key, list] of groups) {
    const byMonth = new Map<string, Transaction[]>()
    for (const t of list) {
      const mk = monthKey(new Date(t.occurred_at))
      byMonth.set(mk, [...(byMonth.get(mk) ?? []), t])
    }
    const latestMonth = [...byMonth.keys()].sort().at(-1)!
    if (latestMonth < window[1]) continue // parou de cobrar
    const latest = byMonth.get(latestMonth)!.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
    const last = latest[latest.length - 1]
    const before = [...byMonth.entries()].filter(([m]) => m < latestMonth).sort((a, b) => b[0].localeCompare(a[0]))[0]?.[1]
    const prevAmount = before && before.length === 1 ? before[0].amount : null
    items.push({
      key,
      name: last.description,
      categoryId: last.category_id,
      monthly: Math.round(latest.reduce((s, t) => s + t.amount, 0) * 100) / 100,
      day: new Date(last.occurred_at).getDate(),
      lastAmount: last.amount,
      charges: latest.length,
      increased: latest.length === 1 && prevAmount !== null && last.amount > prevAmount * 1.05,
      isNew: !before,
      monthLabelKey: latestMonth,
    })
  }
  items.sort((a, b) => b.monthly - a.monthly)
  const monthly = Math.round(items.reduce((s, i) => s + i.monthly, 0) * 100) / 100
  const iof = iofCur > 0 ? iofCur : iofPrev
  return { items, monthly, yearly: Math.round(monthly * 12), iof: Math.round(iof * 100) / 100 }
}

// ---------------------------------------------------------------- Parcelas em andamento

export interface InstallmentPlan {
  key: string
  name: string
  accountId: string | null
  categoryId: string | null
  amount: number
  current: number
  total: number
  remaining: number
  remainingAmount: number
  /** Mês da última parcela (yyyy-mm) */
  endMonth: string
}

/** Compras parceladas que ainda têm parcelas por vir. */
export function buildInstallmentPlans(txs: Transaction[], today: Date): InstallmentPlan[] {
  const groups = new Map<string, Transaction[]>()
  for (const t of txs) {
    if (t.kind !== 'expense' || t.ignored || !t.installment_total || !t.installment_number) continue
    const key = t.installment_group ?? `${t.merchant_key ?? t.description}|${t.installment_total}|${Math.round(t.amount)}|${t.account_id ?? ''}`
    const arr = groups.get(key)
    if (arr) arr.push(t)
    else groups.set(key, [t])
  }
  const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1).getTime()
  const out: InstallmentPlan[] = []
  for (const [key, list] of groups) {
    const total = list[0].installment_total!
    const upToNow = list.filter((t) => new Date(t.occurred_at).getTime() < endOfMonth)
    if (!upToNow.length) continue
    const latest = upToNow.sort((a, b) => b.installment_number! - a.installment_number!)[0]
    const d = new Date(latest.occurred_at)
    // Uma parcela por mês: se alguma não chegou do banco, o calendário diz em qual estamos
    const elapsed = Math.max(0, (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth()))
    const current = Math.min(total, latest.installment_number! + elapsed)
    const remaining = total - current
    if (remaining <= 0) continue
    out.push({
      key,
      name: latest.description,
      accountId: latest.account_id,
      categoryId: latest.category_id,
      amount: latest.amount,
      current,
      total,
      remaining,
      remainingAmount: Math.round(latest.amount * remaining * 100) / 100,
      endMonth: monthKey(new Date(today.getFullYear(), today.getMonth() + remaining, 1)),
    })
  }
  return out.sort((a, b) => a.endMonth.localeCompare(b.endMonth) || b.amount - a.amount)
}
