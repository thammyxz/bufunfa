import { describe, expect, it } from 'vitest'
import { buildForecast } from '../src/lib/forecast'
import { budgetLevel, buildInstallmentPlans, buildInvoices, buildSubscriptions, buildRecurringList, detectRecurring, invoiceFor, monthlyNeeded, monthlyTotals, perDayLeft } from '../src/lib/plan'
import { merchantKey } from '../supabase/functions/_shared/categorize'
import type { Account, Transaction } from '../src/lib/types'

let n = 0
function tx(p: Partial<Transaction> & { amount: number; occurred_at: string }): Transaction {
  return {
    id: `t${n++}`, kind: 'expense', description: 'X', merchant_raw: null, merchant_key: null, category_id: null, account_id: null,
    method: null, source: 'manual', status: 'confirmado', installment_number: null, installment_total: null, installment_group: null, notes: null, ...p,
  }
}
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 12).toISOString()
const today = new Date(2026, 11, 15) // 15/dez/2026

describe('gastos fixos', () => {
  const history = [
    // Netflix: todo mês, mesmo valor
    tx({ amount: 39.9, occurred_at: d(2026, 9, 5), merchant_key: 'NETFLIX', description: 'Netflix' }),
    tx({ amount: 39.9, occurred_at: d(2026, 10, 5), merchant_key: 'NETFLIX', description: 'Netflix' }),
    tx({ amount: 39.9, occurred_at: d(2026, 11, 6), merchant_key: 'NETFLIX', description: 'Netflix' }),
    // Mercado: várias vezes por mês, valores muito diferentes
    ...[3, 10, 20].flatMap((day) => [9, 10, 11].map((m) => tx({ amount: 50 + day * m, occurred_at: d(2026, m, day), merchant_key: 'SUPERMERCADO' }))),
    // Academia: 2 dos 3 meses
    tx({ amount: 120, occurred_at: d(2026, 10, 10), merchant_key: 'SMARTFIT', description: 'Smart Fit' }),
    tx({ amount: 120, occurred_at: d(2026, 11, 10), merchant_key: 'SMARTFIT', description: 'Smart Fit' }),
    tx({ amount: 120, occurred_at: d(2026, 12, 9), merchant_key: 'SMARTFIT', description: 'Smart Fit' }),
    // Parcela não é fixo
    tx({ amount: 200, occurred_at: d(2026, 10, 1), merchant_key: 'LOJA', installment_total: 3, installment_number: 1 }),
    tx({ amount: 200, occurred_at: d(2026, 11, 1), merchant_key: 'LOJA', installment_total: 3, installment_number: 2 }),
  ]

  it('detecta assinaturas e ignora consumo e parcelas', () => {
    const r = detectRecurring(history, today)
    expect([...r.keys()].sort()).toEqual(['expense:NETFLIX', 'expense:SMARTFIT'])
    expect(r.get('expense:NETFLIX')).toMatchObject({ amount: 39.9, day: 5, name: 'Netflix', kind: 'expense' })
  })

  it('mostra se já caiu este mês, respeita ignorados e inclui os manuais', () => {
    const list = buildRecurringList(
      history,
      [
        { id: 'r1', merchant_key: 'NETFLIX', name: 'Netflix', amount: null, day: null, category_id: null, status: 'ignorado' },
        { id: 'r2', merchant_key: null, name: 'Aluguel', amount: 1800, day: 5, category_id: null, status: 'confirmado' },
      ],
      today,
      merchantKey,
    )
    expect(list.map((i) => [i.name, i.paidThisMonth, i.source])).toEqual([
      ['Aluguel', false, 'manual'],
      ['Smart Fit', true, 'detectado'],
    ])
  })
})

describe('faturas', () => {
  it('compra até o fechamento cai na fatura do mês; depois, na seguinte', () => {
    // Nubank: fecha dia 3, vence dia 10
    expect(invoiceFor(new Date(2026, 10, 2), 3, 10).dueMonth).toBe('2026-11')
    expect(invoiceFor(new Date(2026, 10, 5), 3, 10).dueMonth).toBe('2026-12')
    // Inter: fecha dia 28, vence dia 5 do mês seguinte
    expect(invoiceFor(new Date(2026, 10, 20), 28, 5).dueMonth).toBe('2026-12')
    expect(invoiceFor(new Date(2026, 10, 29), 28, 5).dueMonth).toBe('2027-01')
    // Sem configurar: mês do calendário, vence dia 10 do seguinte
    expect(invoiceFor(new Date(2026, 10, 30), null, null).dueMonth).toBe('2026-12')
  })

  it('soma compras e parcelas futuras por fatura, juntando cartões do mesmo banco', () => {
    const accounts: Account[] = [
      { id: 'a1', name: 'Nubank •7171', bank: 'nubank', type: 'credito', last4: '7171', archived: false, closing_day: 3, due_day: 10 },
      { id: 'a2', name: 'Nubank virtual •1111', bank: 'nubank', type: 'credito', last4: '1111', archived: false },
    ]
    const txs = [
      tx({ amount: 100, occurred_at: d(2026, 12, 10), account_id: 'a1' }),
      tx({ amount: 50, occurred_at: d(2026, 12, 20), account_id: 'a2' }),
      tx({ amount: 200, occurred_at: d(2027, 1, 10), account_id: 'a1', installment_total: 3, installment_number: 2 }),
    ]
    const [g] = buildInvoices(accounts, txs, today, 3)
    expect(g.name).toBe('Nubank')
    expect(g.configured).toBe(true)
    expect(g.invoices.map((i) => [i.dueMonth, i.total, i.installments])).toEqual([
      ['2027-01', 150, 0],
      ['2027-02', 200, 200],
      ['2027-03', 0, 0],
    ])
  })
})

describe('orçamento e metas', () => {
  it('níveis do orçamento', () => {
    expect(budgetLevel(500, 1000)).toBe('ok')
    expect(budgetLevel(800, 1000)).toBe('atencao')
    expect(budgetLevel(1001, 1000)).toBe('estourou')
  })

  it('quanto dá para gastar por dia', () => {
    // 15/dez: faltam 17 dias contando hoje
    expect(perDayLeft(660, 1000, today)).toBe(20)
  })

  it('quanto guardar por mês até o prazo', () => {
    expect(monthlyNeeded(5000, 1000, '2027-06-30', today)).toBe(571.43) // dez a jun = 7 meses
    expect(monthlyNeeded(5000, 5000, '2027-06-30', today)).toBe(0)
    expect(monthlyNeeded(5000, 0, null, today)).toBeNull()
  })

  it('totais por mês', () => {
    const txs = [tx({ amount: 10, occurred_at: d(2026, 11, 1) }), tx({ amount: 100, kind: 'income', occurred_at: d(2026, 12, 1) })]
    expect(monthlyTotals(txs, '2026-12', 2)).toEqual([
      { month: '2026-11', income: 0, expense: 10 },
      { month: '2026-12', income: 100, expense: 0 },
    ])
  })
})

describe('ganhos fixos e previsão do mês', () => {
  const conta: Account = { id: 'mp', user_id: 'u', name: 'Mercado Pago conta', bank: 'mercadopago', type: 'conta', last4: null, archived: false, created_at: '' }
  const cartao: Account = { id: 'inter-c', user_id: 'u', name: 'Inter crédito', bank: 'inter', type: 'credito', last4: '3030', archived: false, created_at: '', closing_day: 8, due_day: 15 }
  const hoje = new Date(2026, 11, 1) // 1/dez/2026
  const hist = [
    // Salário do MEI, todo dia 27 na conta
    tx({ kind: 'income', amount: 3400, occurred_at: d(2026, 10, 27), merchant_key: 'MEI', description: 'Salário (MEI)', account_id: 'mp' }),
    tx({ kind: 'income', amount: 3400, occurred_at: d(2026, 11, 27), merchant_key: 'MEI', description: 'Salário (MEI)', account_id: 'mp' }),
    // Unimed, boleto na conta
    tx({ amount: 612.4, occurred_at: d(2026, 10, 27), merchant_key: 'UNIMED', description: 'Unimed', account_id: 'mp' }),
    tx({ amount: 612.4, occurred_at: d(2026, 11, 27), merchant_key: 'UNIMED', description: 'Unimed', account_id: 'mp' }),
    // Spotify no cartão: já está na fatura, não entra de novo
    tx({ amount: 12.9, occurred_at: d(2026, 10, 6), merchant_key: 'SPOTIFY', description: 'Spotify', account_id: 'inter-c' }),
    tx({ amount: 12.9, occurred_at: d(2026, 11, 6), merchant_key: 'SPOTIFY', description: 'Spotify', account_id: 'inter-c' }),
    // Compras no cartão depois do fechamento de 8/11: fatura que vence 15/12
    tx({ amount: 345, occurred_at: d(2026, 11, 18), account_id: 'inter-c' }),
    tx({ amount: 303.18, occurred_at: d(2026, 11, 26), account_id: 'inter-c' }),
  ]

  it('detecta o salário como ganho fixo e lembra a conta', () => {
    const r = detectRecurring(hist, hoje)
    expect(r.get('income:MEI')).toMatchObject({ kind: 'income', amount: 3400, day: 27, accountId: 'mp' })
    expect(r.get('expense:UNIMED')).toMatchObject({ kind: 'expense', accountId: 'mp' })
  })

  it('prevê a conta negativa e quanto tirar do cofrinho', () => {
    const recurring = buildRecurringList(hist, [], hoje, merchantKey)
    const invoices = buildInvoices([conta, cartao], hist, hoje, 2)
    const f = buildForecast({ today: hoje, free: 480, invoices, recurring, accounts: [conta, cartao], txs: hist })
    const labels = f.events.map((e) => [e.date.getDate(), e.label, e.amount])
    // Fatura do Inter (648,18 + estimativa até fechar dia 8), Unimed e salário no dia 27; Spotify não entra
    expect(labels.find((l) => l[1] === 'Fatura Inter')?.[0]).toBe(15)
    expect(labels.some((l) => l[1] === 'Spotify')).toBe(false)
    expect(labels.filter((l) => l[0] === 27).map((l) => l[1]).sort()).toEqual(['Salário (MEI)', 'Unimed'])
    expect(f.firstNegative?.getDate()).toBe(15)
    expect(f.move).toBeGreaterThanOrEqual(150)
    expect(f.moveBy?.getDate()).toBe(14)
    // Depois do salário a conta volta a ficar positiva
    expect(f.end).toBeGreaterThan(0)
  })
})

describe('assinaturas e parcelas', () => {
  const hoje = new Date(2026, 10, 30) // 30/nov/2026
  const sub = new Set(['assin'])
  const s = (amount: number, day: number, m: number, key: string, name: string) =>
    tx({ amount, occurred_at: d(2026, m, day), merchant_key: key, description: name, category_id: 'assin', account_id: 'nu' })
  const hist = [
    s(97.94, 28, 10, 'CLAUDE', 'Claude'),
    s(97.94, 28, 11, 'CLAUDE', 'Claude'),
    s(12.9, 6, 10, 'SPOTIFY', 'Spotify'),
    s(14.9, 6, 11, 'SPOTIFY', 'Spotify'), // ficou mais cara
    s(22.45, 28, 11, 'HBO', 'HBO Max'),
    s(14.9, 29, 11, 'HBO', 'HBO Max'), // duas cobranças no mês, e é nova
    s(30, 5, 9, 'ANTIGA', 'Parou de cobrar'),
    tx({ amount: 20.02, occurred_at: d(2026, 11, 29), description: 'IOF de compra internacional', account_id: 'nu' }),
  ]

  it('radar: total por mês, cobrança repetida, aumento e nova', () => {
    const r = buildSubscriptions(hist, hoje, sub)
    const hbo = r.items.find((i) => i.key === 'HBO')!
    expect(hbo).toMatchObject({ monthly: 37.35, charges: 2, isNew: true })
    expect(r.items.find((i) => i.key === 'SPOTIFY')).toMatchObject({ increased: true, monthly: 14.9 })
    expect(r.items.some((i) => i.key === 'ANTIGA')).toBe(false)
    expect(r.monthly).toBeCloseTo(97.94 + 14.9 + 37.35, 2)
    expect(r.iof).toBe(20.02)
  })

  it('parcelas: quanto falta e quando termina', () => {
    const p = buildInstallmentPlans(
      [
        tx({ amount: 300, occurred_at: d(2026, 9, 10), description: 'Notebook', merchant_key: 'NOTE', installment_number: 3, installment_total: 10 }),
        tx({ amount: 300, occurred_at: d(2026, 10, 10), description: 'Notebook', merchant_key: 'NOTE', installment_number: 4, installment_total: 10 }),
        tx({ amount: 300, occurred_at: d(2026, 11, 10), description: 'Notebook', merchant_key: 'NOTE', installment_number: 5, installment_total: 10 }),
        tx({ amount: 50, occurred_at: d(2026, 11, 3), description: 'Acabou', merchant_key: 'FIM', installment_number: 3, installment_total: 3 }),
      ],
      hoje,
    )
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ current: 5, total: 10, remaining: 5, remainingAmount: 1500, endMonth: '2027-04' })
  })

  it('parcelas: uma parcela que não chegou não trava a contagem', () => {
    const p = buildInstallmentPlans(
      [
        // 2/3 em outubro e a 3/3 não veio: em novembro já é a última, sai da lista
        tx({ amount: 120, occurred_at: d(2026, 10, 16), description: 'Loja', merchant_key: 'LOJA', installment_number: 2, installment_total: 3 }),
        // 2/5 em outubro: em novembro é a 3/5, faltam 2
        tx({ amount: 80, occurred_at: d(2026, 10, 10), description: 'Tenis', merchant_key: 'TENIS', installment_number: 2, installment_total: 5 }),
      ],
      hoje,
    )
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ name: 'Tenis', current: 3, remaining: 2, remainingAmount: 160, endMonth: '2027-01' })
  })
})
