// Monta a planilha (CSV com ponto e vírgula, do jeito que o Excel em português abre).
import type { Account, Category, Transaction } from './types'
import { BANK_LABEL, METHOD_LABEL } from './types'

/** Célula do CSV: entre aspas quando tem ponto e vírgula, aspas ou quebra de linha. */
function cell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Valor no jeito brasileiro (1234,56), sem "R$", para a planilha somar. */
function num(n: number): string {
  return n.toFixed(2).replace('.', ',')
}

function date(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

export function buildCsv(txs: Transaction[], catById: Map<string, Category>, accById: Map<string, Account>): string {
  const head = ['Data', 'Descrição', 'Categoria', 'Tipo', 'Valor', 'Forma', 'Conta ou cartão', 'Banco', 'Parcela', 'Situação', 'Conta nos totais', 'Observação', 'Texto do banco']
  const rows = txs.map((t) => {
    const acc = t.account_id ? accById.get(t.account_id) : undefined
    const signed = t.kind === 'income' ? t.amount : -t.amount
    return [
      date(t.occurred_at),
      t.description,
      t.category_id ? (catById.get(t.category_id)?.name ?? '') : 'A categorizar',
      t.kind === 'income' ? 'Ganho' : t.amount < 0 ? 'Estorno' : 'Gasto',
      num(signed),
      t.method ? METHOD_LABEL[t.method] : '',
      acc?.name ?? '',
      acc ? BANK_LABEL[acc.bank] : '',
      t.installment_total ? `${t.installment_number}/${t.installment_total}` : '',
      t.status === 'a_confirmar' ? 'A confirmar' : 'Confirmado',
      t.ignored ? 'Não' : 'Sim',
      t.notes ?? '',
      t.merchant_raw ?? '',
    ]
  })
  // BOM no começo: o Excel reconhece os acentos
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
}
