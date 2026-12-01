import type { Bank, Kind, AccountType, Method } from '../../supabase/functions/_shared/types.ts'
export type { Kind, Bank, AccountType, Method, Account, Transaction } from '../../supabase/functions/_shared/types.ts'

export interface Category {
  id: string
  name: string
  kind: Kind
  icon: string
  color: string
  position: number
}


export interface UserSettings {
  monthly_limit: number | null
  reserve_min: number | null
}

export interface Budget {
  id: string
  category_id: string
  amount: number
}

export interface Goal {
  id: string
  name: string
  icon: string
  target: number
  deadline: string | null
  archived: boolean
  created_at: string
  reserve_id?: string | null
}

export interface MerchantRule {
  id: string
  merchant_key: string
  display_name: string | null
  category_id: string | null
}

export interface NotificationRow {
  id: string
  app: string | null
  title: string | null
  body: string
  received_at: string
  status: 'lido' | 'ignorado' | 'nao_reconhecido' | 'duplicado' | 'resolvido'
  reason: string | null
  rule: string | null
  transaction_id: string | null
}

/** Cor de cada banco (para reconhecer de relance) */
export const BANK_COLOR: Record<Bank, string> = {
  inter: '#ff8f3f',
  nubank: '#b07de6',
  mercadopago: '#4fc3f7',
  outro: '#a89a8a',
}

export const BANK_LABEL: Record<Bank, string> = {
  inter: 'Inter',
  nubank: 'Nubank',
  mercadopago: 'Mercado Pago',
  outro: 'Outro',
}

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  credito: 'Crédito',
  debito: 'Débito',
  conta: 'Conta',
  dinheiro: 'Dinheiro',
}

export const METHOD_LABEL: Record<Method, string> = {
  credito: 'Crédito',
  debito: 'Débito',
  pix: 'Pix',
  transferencia: 'Transferência',
  boleto: 'Boleto',
  dinheiro: 'Dinheiro',
  outro: 'Outro',
}
