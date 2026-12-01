import { describe, expect, it } from 'vitest'
import { buildCsv } from '../src/lib/csv'
import type { Account, Category, Transaction } from '../src/lib/types'

const cat: Category = { id: 'c1', name: 'Compras', kind: 'expense', icon: '🛍️', color: '#d77fa6', position: 1 }
const acc = { id: 'a1', name: 'Inter crédito •3030', bank: 'inter' } as Account
const base: Transaction = {
  id: 't1',
  kind: 'expense',
  amount: 74.41,
  description: 'Shein',
  merchant_raw: 'SHEIN SHEIN.COM VILA OLIMPIA BRA',
  merchant_key: 'SHEIN',
  category_id: 'c1',
  account_id: 'a1',
  occurred_at: new Date(2026, 10, 26, 12).toISOString(),
  method: 'credito',
  source: 'openfinance',
  status: 'confirmado',
  installment_number: 1,
  installment_total: 3,
  installment_group: null,
  notes: 'presente; "da Ana"',
  ignored: false,
}

describe('planilha', () => {
  it('uma linha por lançamento, valores no jeito brasileiro', () => {
    const csv = buildCsv([base, { ...base, id: 't2', kind: 'income', amount: 1500, description: 'Salário', category_id: null, installment_total: null, notes: null, ignored: true }], new Map([['c1', cat]]), new Map([['a1', acc]]))
    expect(csv.startsWith('\ufeffData;Descrição;Categoria')).toBe(true)
    const lines = csv.trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toBe('26/11/2026;Shein;Compras;Gasto;-74,41;Crédito;Inter crédito •3030;Inter;1/3;Confirmado;Sim;"presente; ""da Ana""";SHEIN SHEIN.COM VILA OLIMPIA BRA')
    expect(lines[2]).toContain(';A categorizar;Ganho;1500,00;')
    expect(lines[2]).toContain(';Não;')
  })
})
