// Gasto dividido com alguém: a parte da outra pessoa abate o seu gasto, e o app lembra quem te deve.
import { supabase } from './supabase'
import type { Transaction } from './types'

const num = (t: Transaction): Transaction => ({ ...t, amount: Number(t.amount) })

/** Partes já divididas desta compra */
export async function splitsOf(txId: string): Promise<Transaction[]> {
  const { data, error } = await supabase.from('transactions').select('*').eq('split_of', txId)
  if (error) throw error
  return ((data ?? []) as Transaction[]).map(num)
}

/** Quem ainda te deve (partes não recebidas) */
export async function pendingSplits(): Promise<Transaction[]> {
  const { data, error } = await supabase.from('transactions').select('*').not('split_of', 'is', null).is('split_settled_at', null).order('occurred_at', { ascending: true })
  if (error) throw error
  return ((data ?? []) as Transaction[]).map(num)
}

/** Nomes já usados, do mais recente para o mais antigo */
export async function pastNames(): Promise<string[]> {
  const { data } = await supabase.from('transactions').select('split_with, occurred_at').not('split_with', 'is', null).order('occurred_at', { ascending: false }).limit(200)
  return [...new Set(((data ?? []) as Array<{ split_with: string }>).map((r) => r.split_with.trim()).filter(Boolean))].slice(0, 8)
}

export async function createSplit(tx: Transaction, who: string, amount: number): Promise<void> {
  const name = who.trim()
  const { error } = await supabase.from('transactions').insert({
    kind: 'expense',
    amount: -Math.round(amount * 100) / 100,
    description: `Parte de ${name}`,
    category_id: tx.category_id,
    account_id: null, // não mexe na fatura nem no saldo da conta: só abate o gasto
    occurred_at: tx.occurred_at,
    method: null,
    source: 'manual',
    status: 'confirmado',
    notes: tx.description,
    split_of: tx.id,
    split_with: name,
  })
  if (error) throw error
}

export async function removeSplit(split: Transaction): Promise<void> {
  // Se já tinha recebido, o Pix volta a contar
  if (split.split_settled_tx) await supabase.from('transactions').update({ ignored: false }).eq('id', split.split_settled_tx)
  const { error } = await supabase.from('transactions').delete().eq('id', split.id)
  if (error) throw error
}

/** Ganhos dos últimos 60 dias que ainda contam (para escolher qual Pix foi o pagamento) */
export async function recentIncomes(): Promise<Transaction[]> {
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString()
  const { data, error } = await supabase.from('transactions').select('*').eq('kind', 'income').eq('ignored', false).gte('occurred_at', since).order('occurred_at', { ascending: false }).limit(40)
  if (error) throw error
  return ((data ?? []) as Transaction[]).map(num)
}

/** Marca as partes como recebidas. Com um Pix escolhido, ele sai dos totais (não é ganho, é devolução). */
export async function settleSplits(splits: Transaction[], pix: Transaction | null): Promise<void> {
  const now = new Date().toISOString()
  const ids = splits.map((s) => s.id)
  const { error } = await supabase.from('transactions').update({ split_settled_at: now, split_settled_tx: pix?.id ?? null }).in('id', ids)
  if (error) throw error
  if (pix) {
    const who = splits[0]?.split_with ?? ''
    const what = splits.map((s) => s.notes).filter(Boolean).join(', ')
    const note = `Devolução de ${who}${what ? ` (${what})` : ''}`
    await supabase
      .from('transactions')
      .update({ ignored: true, notes: pix.notes ? `${pix.notes}\n${note}` : note })
      .eq('id', pix.id)
  }
}
