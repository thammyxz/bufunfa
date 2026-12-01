import { useEffect, useMemo, useState } from 'react'
import { CatIcon, Spinner, useToast } from '../components/ui'
import { fetchToConfirm, fetchUncategorized, learnMerchant, useData } from '../lib/data'
import { money, shortDateTime } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Kind, NotificationRow, Transaction } from '../lib/types'
import type { EditorTarget } from '../components/TxEditor'
import { parseMoney } from '../../supabase/functions/_shared/parser'
import { callFunction } from '../lib/fn'

interface Group {
  key: string
  merchantKey: string | null
  name: string
  raw: string | null
  kind: Kind
  items: Transaction[]
  total: number
}

export function Revisar({ openEditor, onBack }: { openEditor: (t: EditorTarget) => void; onBack: () => void }) {
  const { version, bump, categories } = useData()
  const toast = useToast()
  const [unc, setUnc] = useState<Transaction[] | null>(null)
  const [notifs, setNotifs] = useState<NotificationRow[] | null>(null)
  const [pending, setPending] = useState<Transaction[] | null>(null)
  const [remember, setRemember] = useState(true)
  const [aiBusy, setAiBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([
      fetchUncategorized(),
      supabase.from('notifications').select('*').eq('status', 'nao_reconhecido').order('received_at', { ascending: false }).limit(100),
      fetchToConfirm(),
    ])
      .then(([u, n, p]) => {
        if (!alive) return
        setUnc(u)
        setNotifs((n.data ?? []) as NotificationRow[])
        setPending(p)
      })
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [version])

  const groups = useMemo<Group[]>(() => {
    if (!unc) return []
    const map = new Map<string, Group>()
    for (const t of unc) {
      const k = t.merchant_key ? `${t.kind}:${t.merchant_key}` : `id:${t.id}`
      let g = map.get(k)
      if (!g) {
        g = { key: k, merchantKey: t.merchant_key, name: t.description, raw: t.merchant_raw, kind: t.kind, items: [], total: 0 }
        map.set(k, g)
      }
      g.items.push(t)
      g.total += t.amount
    }
    return [...map.values()]
  }, [unc])

  const pendingGroups = useMemo(() => {
    if (!pending) return []
    const map = new Map<string, Transaction[]>()
    for (const t of pending) {
      const k = t.installment_group ?? t.id
      map.set(k, [...(map.get(k) ?? []), t])
    }
    return [...map.values()]
  }, [pending])

  async function categorizeGroup(g: Group, categoryId: string) {
    try {
      if (g.merchantKey && remember) {
        await learnMerchant(g.merchantKey, { categoryId })
      } else {
        const { error: e } = await supabase
          .from('transactions')
          .update({ category_id: categoryId })
          .in('id', g.items.map((t) => t.id))
        if (e) throw e
      }
      toast(remember && g.merchantKey ? `${g.name}: categoria lembrada` : 'Categorizado')
      bump()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function rename(g: Group) {
    const name = window.prompt('Nome da loja', g.name)?.trim()
    if (!name || name === g.name) return
    try {
      if (g.merchantKey) await learnMerchant(g.merchantKey, { displayName: name })
      else {
        const { error: e } = await supabase.from('transactions').update({ description: name }).in('id', g.items.map((t) => t.id))
        if (e) throw e
      }
      bump()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function runAi() {
    setAiBusy(true)
    setError(null)
    try {
      const r = await callFunction<{ looked: number; categorized: number }>('ai', { action: 'categorize-pending' })
      toast(r.looked === 0 ? 'Nada novo para a IA olhar' : `IA categorizou ${r.categorized} de ${r.looked} lojas`)
      bump()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAiBusy(false)
    }
  }

  async function resolveNotif(id: string) {
    await supabase.from('notifications').update({ status: 'resolvido' }).eq('id', id)
    bump()
  }

  function launchFromNotif(n: NotificationRow) {
    const m = `${n.title ?? ''} ${n.body}`.match(/R\$\s*([\d.]+(?:,\d{1,2})?)/)
    const income = /receb/i.test(`${n.title ?? ''} ${n.body}`)
    openEditor({
      mode: 'new',
      prefill: {
        kind: income ? 'income' : 'expense',
        amount: m ? parseMoney(m[1]) : undefined,
        description: '',
        onSaved: () => void resolveNotif(n.id),
      },
    })
  }

  async function confirmPending(items: Transaction[]) {
    const { error: e } = await supabase.from('transactions').update({ status: 'confirmado' }).in('id', items.map((t) => t.id))
    if (e) return setError(e.message)
    toast('Confirmado')
    bump()
  }

  const loading = !unc || !notifs || !pending
  const nothing = !loading && groups.length === 0 && notifs!.length === 0 && pendingGroups.length === 0

  return (
    <>
      <button type="button" className="small" style={{ color: 'var(--accent-fg)', marginTop: 8 }} onClick={onBack}>
        ‹ Resumo
      </button>
      <div className="screen-title" style={{ marginTop: 4 }}>
        <h1>Revisar</h1>
      </div>
      {error && <div className="error">{error}</div>}
      {loading ? (
        <Spinner />
      ) : nothing ? (
        <div className="empty">
          <span className="big">✨</span>
          Tudo em dia. Nada para revisar.
        </div>
      ) : (
        <>
          {groups.length > 0 && (
            <div className="section" style={{ marginTop: 0 }}>
              <div className="section-head">
                <h2>A categorizar</h2>
                <span className="aside">{unc!.length}</span>
              </div>
              <button type="button" className="btn primary" style={{ marginBottom: 10 }} onClick={runAi} disabled={aiBusy}>
                {aiBusy ? 'A IA está olhando…' : '✨ Categorizar com IA'}
              </button>
              <div className="toggle-row" style={{ marginTop: 0, marginBottom: 10 }}>
                <span>
                  Lembrar para as próximas
                  <span className="sub">A loja passa a entrar sozinha nessa categoria</span>
                </span>
                <input type="checkbox" className="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              </div>
              {groups.map((g) => (
                <div className="review-card" key={g.key}>
                  <div className="head">
                    <div style={{ minWidth: 0 }}>
                      <button type="button" className="name" onClick={() => rename(g)} title="Renomear">
                        {g.name} <span className="muted small">✎</span>
                      </button>
                      {g.raw && g.raw !== g.name && <div className="raw">{g.raw}</div>}
                      <div className="small muted">
                        {g.items.length === 1 ? shortDateTime(g.items[0].occurred_at) : `${g.items.length} lançamentos`}
                      </div>
                    </div>
                    <div className="num" style={{ fontWeight: 650, color: g.kind === 'income' ? 'var(--income)' : undefined }}>
                      {money(g.total)}
                    </div>
                  </div>
                  <div className="chips">
                    {categories
                      .filter((c) => c.kind === g.kind)
                      .map((c) => (
                        <button type="button" key={c.id} className="chip" onClick={() => categorizeGroup(g, c.id)}>
                          <span>{c.icon}</span> {c.name}
                        </button>
                      ))}
                  </div>
                  {g.items.length === 1 && (
                    <button type="button" className="small muted" style={{ marginTop: 10 }} onClick={() => openEditor({ mode: 'edit', tx: g.items[0] })}>
                      Abrir lançamento →
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {notifs!.length > 0 && (
            <div className="section">
              <div className="section-head">
                <h2>Notificações não reconhecidas</h2>
                <span className="aside">{notifs!.length}</span>
              </div>
              {notifs!.map((n) => (
                <div className="review-card" key={n.id}>
                  <div className="small muted">
                    {n.app || 'App desconhecido'} · {shortDateTime(n.received_at)} {n.reason && `· ${n.reason}`}
                  </div>
                  <div className="quote">
                    {n.title && <b>{n.title}</b>}
                    {n.body}
                  </div>
                  <div className="btn-row" style={{ marginTop: 10 }}>
                    <button type="button" className="btn small" onClick={() => launchFromNotif(n)}>
                      Lançar à mão
                    </button>
                    <button type="button" className="btn small muted" onClick={() => resolveNotif(n.id)}>
                      Descartar
                    </button>
                  </div>
                </div>
              ))}
              <div className="note">Me mande o texto dessas notificações para eu ensinar o app a ler esse formato sozinho.</div>
            </div>
          )}

          {pendingGroups.length > 0 && (
            <div className="section">
              <div className="section-head">
                <h2>Parcelas a confirmar</h2>
              </div>
              {pendingGroups.map((items) => {
                const first = items[0]
                const total = items.reduce((s, t) => s + t.amount, 0)
                return (
                  <div className="review-card" key={first.installment_group ?? first.id}>
                    <div className="head">
                      <div className="row">
                        <CatIcon cat={categories.find((c) => c.id === first.category_id)} size={34} />
                        <div>
                          <div className="name">{first.description}</div>
                          <div className="small muted num">
                            {first.installment_total}x de {money(first.amount)} · total {money(total)}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="note" style={{ marginTop: 10 }}>
                      A notificação não disse o valor de cada parcela, então dividi o total. Confira com a fatura.
                    </div>
                    <div className="btn-row" style={{ marginTop: 10 }}>
                      <button type="button" className="btn small" onClick={() => confirmPending(items)}>
                        Está certo
                      </button>
                      <button type="button" className="btn small" onClick={() => openEditor({ mode: 'edit', tx: first })}>
                        Corrigir
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </>
  )
}
