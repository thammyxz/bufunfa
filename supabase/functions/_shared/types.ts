// Tipos usados pelo app e pelas funções do servidor.

export type Kind = 'expense' | 'income'
export type Bank = 'inter' | 'nubank' | 'mercadopago' | 'outro'
export type AccountType = 'credito' | 'debito' | 'conta' | 'dinheiro'
export type Method = 'credito' | 'debito' | 'pix' | 'transferencia' | 'boleto' | 'dinheiro' | 'outro'

export interface Account {
  id: string
  name: string
  bank: Bank
  type: AccountType
  last4: string | null
  archived: boolean
  closing_day?: number | null
  due_day?: number | null
  balance?: number | null
  balance_updated_at?: string | null
  reserved?: number | null
  credit_limit?: number | null
  available_limit?: number | null
  bill_total?: number | null
  bill_due?: string | null
  bill_closing?: string | null
  bill_paid?: boolean | null
}

export interface Transaction {
  id: string
  kind: Kind
  amount: number
  description: string
  merchant_raw: string | null
  merchant_key: string | null
  category_id: string | null
  account_id: string | null
  occurred_at: string
  method: Method | null
  source: 'manual' | 'notificacao' | 'openfinance'
  status: 'confirmado' | 'a_confirmar'
  installment_number: number | null
  installment_total: number | null
  installment_group: string | null
  notes: string | null
  ignored?: boolean
  /** Parte de outra pessoa numa compra dividida: aponta para a compra (valor negativo, abate o gasto) */
  split_of?: string | null
  /** Quem deve essa parte */
  split_with?: string | null
  /** Quando a pessoa pagou */
  split_settled_at?: string | null
  /** O Pix que pagou (fica fora dos totais) */
  split_settled_tx?: string | null
}
