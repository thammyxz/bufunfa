// Planilha com os lançamentos (CSV que abre no Excel e no Google Planilhas).
import { supabase } from './supabase'
import type { Account, Category, Transaction } from './types'
import { buildCsv } from './csv'

export type Periodo = 'tudo' | 'ano' | 'mes'

/** Busca em páginas de 1000 (o banco devolve no máximo isso por vez). */
async function fetchAll(from: string | null, to: string | null): Promise<Transaction[]> {
  const out: Transaction[] = []
  for (let page = 0; page < 50; page++) {
    let q = supabase.from('transactions').select('*').order('occurred_at', { ascending: true }).order('id').range(page * 1000, page * 1000 + 999)
    if (from) q = q.gte('occurred_at', from)
    if (to) q = q.lt('occurred_at', to)
    const { data, error } = await q
    if (error) throw error
    out.push(...((data ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount) })))
    if (!data || data.length < 1000) break
  }
  return out
}

export async function exportar(periodo: Periodo, catById: Map<string, Category>, accounts: Account[]): Promise<{ count: number }> {
  const now = new Date()
  const from = periodo === 'mes' ? new Date(now.getFullYear(), now.getMonth(), 1) : periodo === 'ano' ? new Date(now.getFullYear(), 0, 1) : null
  const to = periodo === 'mes' ? new Date(now.getFullYear(), now.getMonth() + 1, 1) : periodo === 'ano' ? new Date(now.getFullYear() + 1, 0, 1) : null
  const txs = await fetchAll(from?.toISOString() ?? null, to?.toISOString() ?? null)
  const csv = buildCsv(txs, catById, new Map(accounts.map((a) => [a.id, a])))
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const suffix = periodo === 'mes' ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` : periodo === 'ano' ? String(now.getFullYear()) : `tudo-${stamp}`
  const name = `bufunfa-${suffix}.csv`
  const file = new File([csv], name, { type: 'text/csv;charset=utf-8' })

  // No iPhone, a folha de compartilhar deixa salvar em Arquivos, mandar por e-mail etc.
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return { count: txs.length }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return { count: txs.length }
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return { count: txs.length }
}
