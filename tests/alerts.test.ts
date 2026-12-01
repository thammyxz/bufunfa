import { describe, expect, it } from 'vitest'
import { buildAlerts } from '../supabase/functions/_shared/alerts.ts'
import { merchantKey } from '../supabase/functions/_shared/categorize.ts'
import type { Account, Transaction } from '../supabase/functions/_shared/types.ts'

let n = 0
function tx(p: Partial<Transaction> & { amount: number; occurred_at: string }): Transaction {
  return {
    id: `t${n++}`, kind: 'expense', description: 'X', merchant_raw: null, merchant_key: null, category_id: null, account_id: null,
    method: null, source: 'openfinance', status: 'confirmado', installment_number: null, installment_total: null, installment_group: null, notes: null, ...p,
  }
}
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 12).toISOString()
const norm = (s: string) => s.replace(/ /g, ' ')

const conta: Account = { id: 'mp', name: 'Mercado Pago conta', bank: 'mercadopago', type: 'conta', last4: null, archived: false, balance: 480, reserved: 5200, balance_updated_at: '2026-12-13T12:00:00Z' }
const inter: Account = { id: 'inter', name: 'Inter crédito', bank: 'inter', type: 'credito', last4: '3030', archived: false, closing_day: 8, due_day: 15 }

const hist = [
  tx({ amount: 345, occurred_at: d(2026, 11, 18), account_id: 'inter', description: 'Ingresso' }),
  tx({ amount: 303.18, occurred_at: d(2026, 11, 26), account_id: 'inter', description: 'Shein' }),
  tx({ amount: 22.45, occurred_at: d(2026, 12, 2), account_id: 'inter', description: 'HBO Max', merchant_key: 'HBO', category_id: 'assin' }),
  tx({ amount: 14.9, occurred_at: d(2026, 12, 3), account_id: 'inter', description: 'HBO Max', merchant_key: 'HBO', category_id: 'assin' }),
]

describe('avisos do dia', () => {
  it('na véspera da fatura: avisa o valor e quanto passar do cofrinho', () => {
    const alerts = buildAlerts({ today: new Date(2026, 11, 14), accounts: [conta, inter], txs: hist, recurringRows: [], subscriptionCategoryIds: new Set(['assin']), monthlyLimit: null, keyOf: merchantKey })
    const f = alerts.find((a) => a.type === 'fatura')!
    expect(f.title).toBe('Fatura Inter')
    // 648,18 das compras de novembro + 37,35 do HBO em dezembro (antes de fechar dia 8)
    expect(norm(f.body)).toContain('vence amanhã: R$ 685,53')
    expect(norm(f.body)).toContain('Passe R$ 250,00 do cofrinho')
    expect(f.key).toBe('fatura:Fatura Inter:2026-12-15')
    // A conta fica negativa no dia 15 (dentro de 7 dias)
    expect(alerts.some((a) => a.type === 'previsao' && a.key === 'previsao:2026-12-15')).toBe(true)
    // HBO cobrou duas vezes em dezembro
    expect(alerts.find((a) => a.type === 'cobranca')?.title).toBe('HBO Max cobrou 2 vezes')
  })

  it('domingo tem resumo da semana; avisos desligados não aparecem', () => {
    const sunday = new Date(2026, 11, 6)
    const alerts = buildAlerts({ today: sunday, accounts: [conta, inter], txs: hist, recurringRows: [], subscriptionCategoryIds: new Set(['assin']), monthlyLimit: 30, keyOf: merchantKey, enabled: { cobranca: false } })
    expect(norm(alerts.find((a) => a.type === 'semana')!.body)).toMatch(/^R\$ 37,35 em gastos/)
    expect(alerts.some((a) => a.type === 'cobranca')).toBe(false)
    expect(alerts.find((a) => a.type === 'limite')?.key).toBe('limite100:2026-12')
  })
})
