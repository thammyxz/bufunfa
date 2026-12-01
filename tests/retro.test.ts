import { describe, expect, it } from 'vitest'
import { prevMonthKey, retroStats } from '../supabase/functions/_shared/retro.ts'
import type { Transaction } from '../supabase/functions/_shared/types.ts'

let n = 0
function tx(p: Partial<Transaction> & { amount: number; occurred_at: string }): Transaction {
  return {
    id: `t${n++}`, kind: 'expense', description: 'X', merchant_raw: null, merchant_key: null, category_id: null, account_id: null,
    method: null, source: 'openfinance', status: 'confirmado', installment_number: null, installment_total: null, installment_group: null, notes: null, ...p,
  }
}
const d = (m: number, day: number) => new Date(2026, m - 1, day, 12).toISOString()
const cats = [
  { id: 'sau', name: 'Saúde', kind: 'expense' },
  { id: 'tra', name: 'Transporte', kind: 'expense' },
  { id: 'sal', name: 'Salário', kind: 'income' },
]

describe('retrospectiva', () => {
  it('soma o mês, compara com o anterior e conta dias sem gastos', () => {
    const txs = [
      tx({ kind: 'income', amount: 3400, occurred_at: d(11, 27), category_id: 'sal', description: 'Salário (MEI)' }),
      tx({ amount: 612.4, occurred_at: d(11, 27), category_id: 'sau', description: 'Unimed' }),
      tx({ amount: 26.93, occurred_at: d(11, 8), category_id: 'tra', description: 'Uber', merchant_key: 'UBER' }),
      tx({ amount: 32.95, occurred_at: d(11, 8), category_id: 'tra', description: 'Uber', merchant_key: 'UBER' }),
      tx({ amount: 5000, occurred_at: d(11, 5), description: 'Repasse', ignored: true }),
      tx({ amount: 1000, occurred_at: d(10, 10), category_id: 'sau' }),
    ]
    const s = retroStats(txs, '2026-11', cats)
    expect(s).toMatchObject({ label: 'novembro de 2026', income: 3400, expense: 672.28, saved: 2727.72, prevExpense: 1000, days: 30, noSpendDays: 28 })
    expect(s.categories[0]).toMatchObject({ name: 'Saúde', amount: 612.4, pct: 91 })
    expect(s.biggest).toMatchObject({ description: 'Unimed', amount: 612.4, day: 27 })
    expect(s.merchants.find((m) => m.name === 'Uber')).toMatchObject({ count: 2, total: 59.88 })
    expect(prevMonthKey('2027-01')).toBe('2026-12')
  })
})
