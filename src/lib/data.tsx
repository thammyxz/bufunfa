import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import type { Account, Budget, Category, Kind, MerchantRule, Method, Transaction, UserSettings } from './types'
import { monthRange, type Month } from './format'
import { buildInstallments } from '../../supabase/functions/_shared/installments'
import { merchantKey } from '../../supabase/functions/_shared/categorize'

interface DataState {
  categories: Category[]
  accounts: Account[]
  rules: MerchantRule[]
  budgets: Budget[]
  settings: UserSettings
  /** Muda sempre que algo é salvo; as telas recarregam quando muda. */
  version: number
  bump: () => void
  reloadRefs: () => Promise<void>
  catById: Map<string, Category>
  accById: Map<string, Account>
}

const Ctx = createContext<DataState | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<Category[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [rules, setRules] = useState<MerchantRule[]>([])
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [settings, setSettings] = useState<UserSettings>({ monthly_limit: null, reserve_min: null })
  const [version, setVersion] = useState(0)

  const reloadRefs = useCallback(async () => {
    const [c, a, r, b, s] = await Promise.all([
      supabase.from('categories').select('*').order('kind').order('position').order('name'),
      supabase.from('accounts').select('*').order('created_at'),
      supabase.from('merchant_rules').select('*'),
      supabase.from('budgets').select('*'),
      supabase.from('user_settings').select('monthly_limit, reserve_min').maybeSingle(),
    ])
    if (c.data && c.data.length === 0) {
      // Primeiro acesso: cria as categorias padrão.
      await supabase.rpc('seed_my_defaults')
      const again = await supabase.from('categories').select('*').order('kind').order('position').order('name')
      if (again.data) setCategories(again.data as Category[])
    } else if (c.data) setCategories(c.data as Category[])
    if (a.data) {
      const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))
      setAccounts(
        (a.data as Account[]).map((x) => ({
          ...x,
          balance: n(x.balance),
          reserved: n(x.reserved),
          credit_limit: n(x.credit_limit),
          available_limit: n(x.available_limit),
          bill_total: n(x.bill_total),
        })),
      )
    }
    if (r.data) setRules(r.data as MerchantRule[])
    if (s.data) setSettings({ monthly_limit: s.data.monthly_limit === null ? null : Number(s.data.monthly_limit), reserve_min: s.data.reserve_min === null ? null : Number(s.data.reserve_min) })
    if (b.data) setBudgets(b.data.map((x) => ({ ...x, amount: Number(x.amount) })) as Budget[])
  }, [])

  const bump = useCallback(() => {
    setVersion((v) => v + 1)
  }, [])

  useEffect(() => {
    void reloadRefs()
  }, [reloadRefs, version])

  // Notificações chegam com o app fechado: recarrega ao voltar para ele.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') bump()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [bump])

  const value = useMemo<DataState>(
    () => ({
      categories,
      accounts,
      rules,
      budgets,
      settings,
      version,
      bump,
      reloadRefs,
      catById: new Map(categories.map((c) => [c.id, c])),
      accById: new Map(accounts.map((a) => [a.id, a])),
    }),
    [categories, accounts, rules, budgets, settings, version, bump, reloadRefs],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useData(): DataState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useData fora do DataProvider')
  return v
}

const TX_COLUMNS = '*'

/** Lançamentos do período. Os marcados como "não contar" ficam de fora, a não ser que withIgnored. */
export async function fetchRange(from: string, to: string, withIgnored = false): Promise<Transaction[]> {
  let q = supabase.from('transactions').select(TX_COLUMNS).gte('occurred_at', from).lt('occurred_at', to)
  if (!withIgnored) q = q.eq('ignored', false)
  const { data, error } = await q.order('occurred_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(normalizeTx)
}

export function fetchMonth(m: Month, withIgnored = false): Promise<Transaction[]> {
  const { from, to } = monthRange(m)
  return fetchRange(from, to, withIgnored)
}

export async function fetchUncategorized(): Promise<Transaction[]> {
  const { data, error } = await supabase
    .from('transactions')
    .select(TX_COLUMNS)
    .is('category_id', null)
    .eq('ignored', false)
    .order('occurred_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return (data ?? []).map(normalizeTx)
}

export async function fetchToConfirm(): Promise<Transaction[]> {
  const { data, error } = await supabase
    .from('transactions')
    .select(TX_COLUMNS)
    .eq('status', 'a_confirmar')
    .eq('ignored', false)
    .order('occurred_at', { ascending: true })
    .limit(500)
  if (error) throw error
  return (data ?? []).map(normalizeTx)
}

function normalizeTx(row: Record<string, unknown>): Transaction {
  return { ...(row as unknown as Transaction), amount: Number(row.amount) }
}

export interface TxForm {
  kind: Kind
  amount: number
  description: string
  categoryId: string | null
  accountId: string | null
  method: Method | null
  occurredAt: string
  notes: string
  isRefund: boolean
  installments: { count: number; amountIs: 'total' | 'parcela' } | null
}

export async function createTransactions(f: TxForm): Promise<void> {
  const key = f.description.trim() ? merchantKey(f.description) : null
  const base = {
    kind: f.kind,
    description: f.description.trim() || (f.kind === 'income' ? 'Ganho' : 'Gasto'),
    merchant_raw: null,
    merchant_key: key,
    category_id: f.categoryId,
    account_id: f.accountId,
    method: f.method,
    source: 'manual',
    status: 'confirmado',
    notes: f.notes.trim() || null,
  }
  let rows: Record<string, unknown>[]
  if (f.installments && f.installments.count > 1 && f.kind === 'expense' && !f.isRefund) {
    const group = crypto.randomUUID()
    rows = buildInstallments(f.amount, f.installments.count, new Date(f.occurredAt), f.installments.amountIs).map((p) => ({
      ...base,
      amount: p.amount,
      occurred_at: p.date.toISOString(),
      installment_number: p.number,
      installment_total: p.total,
      installment_group: group,
    }))
  } else {
    rows = [{ ...base, amount: f.isRefund ? -Math.abs(f.amount) : Math.abs(f.amount), occurred_at: f.occurredAt }]
  }
  const { error } = await supabase.from('transactions').insert(rows)
  if (error) throw error
}

export async function updateTransaction(id: string, patch: Partial<Transaction>): Promise<void> {
  const { error } = await supabase.from('transactions').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteTransaction(t: Transaction, allInstallments: boolean): Promise<void> {
  const q = supabase.from('transactions').delete()
  const { error } = allInstallments && t.installment_group ? await q.eq('installment_group', t.installment_group) : await q.eq('id', t.id)
  if (error) throw error
}

/**
 * Aprende a loja: daqui pra frente ela entra com esse nome e essa categoria.
 * Também aplica o nome a todos os lançamentos dela e a categoria aos que estão sem categoria.
 */
export async function learnMerchant(key: string, opts: { categoryId?: string | null; displayName?: string | null }): Promise<void> {
  const existing = await supabase.from('merchant_rules').select('*').eq('merchant_key', key).maybeSingle()
  const next = {
    source: 'voce',
    merchant_key: key,
    category_id: opts.categoryId !== undefined ? opts.categoryId : (existing.data?.category_id ?? null),
    display_name: opts.displayName !== undefined ? opts.displayName : (existing.data?.display_name ?? null),
  }
  const up = await supabase.from('merchant_rules').upsert(next, { onConflict: 'user_id,merchant_key' })
  if (up.error) throw up.error
  if (opts.categoryId) {
    const r = await supabase.from('transactions').update({ category_id: opts.categoryId }).eq('merchant_key', key).is('category_id', null)
    if (r.error) throw r.error
  }
  if (opts.displayName) {
    const r = await supabase.from('transactions').update({ description: opts.displayName }).eq('merchant_key', key)
    if (r.error) throw r.error
  }
}
