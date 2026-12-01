// Gasto dividido: a caixa no lançamento e a lista "A receber".
import { useEffect, useMemo, useState } from 'react'
import { Icon, Sheet, Spinner, useToast } from './ui'
import { useData } from '../lib/data'
import { amountToInput, money, parseAmount } from '../lib/format'
import type { Transaction } from '../lib/types'
import { createSplit, pastNames, pendingSplits, recentIncomes, removeSplit, settleSplits, splitsOf } from '../lib/dividir'

const DM = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })

/** No editor de um gasto: dividir com alguém, ou ver/desfazer a divisão. */
export function DividirBox({ tx }: { tx: Transaction }) {
  const { bump, version } = useData()
  const toast = useToast()
  const [splits, setSplits] = useState<Transaction[] | null>(null)
  const [open, setOpen] = useState(false)
  const [who, setWho] = useState('')
  const [names, setNames] = useState<string[]>([])
  const [mode, setMode] = useState<'metade' | 'valor'>('metade')
  const [valueStr, setValueStr] = useState('')
  const [busy, setBusy] = useState(false)
  const half = Math.round((tx.amount / 2) * 100) / 100

  useEffect(() => {
    splitsOf(tx.id).then(setSplits).catch(() => setSplits([]))
  }, [tx.id, version])

  useEffect(() => {
    if (open) pastNames().then(setNames).catch(() => {})
  }, [open])

  const value = mode === 'metade' ? half : (parseAmount(valueStr) ?? 0)
  const already = (splits ?? []).reduce((s, x) => s + Math.abs(x.amount), 0)
  const valid = who.trim().length > 0 && value > 0 && value + already <= tx.amount + 0.001

  async function save() {
    if (!valid) return
    setBusy(true)
    try {
      await createSplit(tx, who, value)
      toast(`${who.trim()} te deve ${money(value)}`)
      setOpen(false)
      setWho('')
      setValueStr('')
      bump()
    } catch (e) {
      toast(`Não consegui dividir: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  async function undo(s: Transaction) {
    if (!window.confirm(`Desfazer a divisão com ${s.split_with}? O gasto volta a contar inteiro.`)) return
    setBusy(true)
    try {
      await removeSplit(s)
      bump()
    } finally {
      setBusy(false)
    }
  }

  if (tx.kind !== 'expense' || tx.amount <= 0 || tx.split_of) return null

  return (
    <div className="split-box">
      {(splits ?? []).map((s) => (
        <div key={s.id} className="split-row">
          <span className="split-ico" aria-hidden="true">
            <Icon name="users" size={18} />
          </span>
          <span className="grow">
            <b>
              {s.split_with} {s.split_settled_at ? 'pagou' : 'te deve'} <span className="num">{money(Math.abs(s.amount))}</span>
            </b>
            <span className="sub">{s.split_settled_at ? `recebido em ${DM.format(new Date(s.split_settled_at))}` : `sua parte: ${money(tx.amount - already)}`}</span>
          </span>
          <button type="button" className="btn small" onClick={() => undo(s)} disabled={busy}>
            Desfazer
          </button>
        </div>
      ))}

      {!open ? (
        <button type="button" className="split-open" onClick={() => setOpen(true)}>
          <Icon name="users" size={18} />
          {splits?.length ? 'Dividir com mais alguém' : 'Dividir com alguém'}
          <span className="sub">só a sua parte conta nos seus gastos</span>
        </button>
      ) : (
        <div className="split-form">
          <label className="field" style={{ marginTop: 0 }}>
            <span className="label">Com quem</span>
            <input className="input" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Ex.: Ana" autoFocus />
          </label>
          {names.length > 0 && (
            <div className="chips" style={{ marginTop: 8 }}>
              {names.map((n) => (
                <button key={n} type="button" className="chip" aria-pressed={who === n} onClick={() => setWho(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}
          <div className="segmented" style={{ marginTop: 12 }}>
            <button type="button" aria-pressed={mode === 'metade'} onClick={() => setMode('metade')}>
              Metade ({money(half)})
            </button>
            <button type="button" aria-pressed={mode === 'valor'} onClick={() => setMode('valor')}>
              Outro valor
            </button>
          </div>
          {mode === 'valor' && (
            <label className="field">
              <span className="label">Parte da outra pessoa</span>
              <input className="input" inputMode="decimal" placeholder={amountToInput(half)} value={valueStr} onChange={(e) => setValueStr(e.target.value.replace(/[^\d.,]/g, ''))} />
            </label>
          )}
          {value + already > tx.amount + 0.001 && <p className="small" style={{ color: 'var(--danger)', margin: '8px 2px 0' }}>A parte dos outros passa do valor da compra.</p>}
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button type="button" className="btn small" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="button" className="btn small primary" onClick={save} disabled={!valid || busy}>
              Dividir
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Quem te deve, agrupado por pessoa, com "Recebi". */
export function AReceber({ onClose }: { onClose: () => void }) {
  const { bump, version } = useData()
  const toast = useToast()
  const [splits, setSplits] = useState<Transaction[] | null>(null)
  const [paying, setPaying] = useState<{ who: string; items: Transaction[]; total: number } | null>(null)
  const [incomes, setIncomes] = useState<Transaction[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    pendingSplits().then(setSplits).catch(() => setSplits([]))
  }, [version])

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>()
    for (const s of splits ?? []) map.set(s.split_with ?? '', [...(map.get(s.split_with ?? '') ?? []), s])
    return [...map.entries()].map(([who, items]) => ({ who, items, total: items.reduce((t, s) => t + Math.abs(s.amount), 0) })).sort((a, b) => b.total - a.total)
  }, [splits])

  async function startPay(g: { who: string; items: Transaction[]; total: number }) {
    setPaying(g)
    setIncomes(null)
    recentIncomes()
      .then((list) => {
        // Os de valor parecido primeiro; salário e ganhos grandes só se não houver outro
        const near = list.filter((t) => t.amount <= g.total * 2 + 50)
        setIncomes((near.length ? near : list).sort((a, b) => Math.abs(a.amount - g.total) - Math.abs(b.amount - g.total)))
      })
      .catch(() => setIncomes([]))
  }

  async function settle(pix: Transaction | null) {
    if (!paying) return
    setBusy(true)
    try {
      await settleSplits(paying.items, pix)
      toast(`${paying.who} pagou ${money(paying.total)}`)
      setPaying(null)
      bump()
    } catch (e) {
      toast(`Não consegui marcar: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  if (paying) {
    return (
      <Sheet title={`${paying.who} pagou`} onClose={() => setPaying(null)}>
        <p style={{ margin: '0 2px 12px' }}>
          Qual destes foi o pagamento de <b className="num">{money(paying.total)}</b>? Ele sai dos seus ganhos, porque é só o dinheiro voltando.
        </p>
        {!incomes ? (
          <Spinner />
        ) : (
          <div className="list">
            {incomes.map((t) => (
              <button key={t.id} type="button" className="set-row" onClick={() => settle(t)} disabled={busy}>
                <span className="grow">
                  {t.description}
                  <div className="sub">
                    {DM.format(new Date(t.occurred_at))}
                    {Math.abs(t.amount - paying.total) < 0.01 && <span className="badge ok" style={{ marginLeft: 6 }}>valor bate</span>}
                  </div>
                </span>
                <span className="num" style={{ fontWeight: 800, color: 'var(--income)' }}>
                  +{money(t.amount)}
                </span>
              </button>
            ))}
            {incomes.length === 0 && <div className="empty small">Nenhum ganho nos últimos 60 dias.</div>}
          </div>
        )}
        <button type="button" className="btn" style={{ marginTop: 14, width: '100%' }} onClick={() => settle(null)} disabled={busy}>
          Recebi de outro jeito
        </button>
      </Sheet>
    )
  }

  return (
    <Sheet title="A receber" onClose={onClose}>
      {!splits ? (
        <Spinner />
      ) : groups.length === 0 ? (
        <div className="empty">
          <Icon name="check" size={28} />
          Ninguém te deve nada.
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.who} className="card owe-card">
            <div className="owe-head">
              <span className="split-ico" aria-hidden="true">
                {g.who.slice(0, 1).toUpperCase()}
              </span>
              <span className="grow">
                <b>{g.who}</b>
                <span className="sub">
                  {g.items.length} {g.items.length === 1 ? 'compra' : 'compras'}
                </span>
              </span>
              <b className="num owe-total">{money(g.total)}</b>
            </div>
            <div className="owe-items">
              {g.items.map((s) => (
                <div key={s.id}>
                  <span>
                    {s.notes || 'Compra'} · {DM.format(new Date(s.occurred_at))}
                  </span>
                  <span className="num">{money(Math.abs(s.amount))}</span>
                </div>
              ))}
            </div>
            <button type="button" className="btn primary small" style={{ width: '100%', marginTop: 12 }} onClick={() => startPay(g)}>
              <Icon name="check" size={16} /> Recebi
            </button>
          </div>
        ))
      )}
      <p className="small muted" style={{ margin: '14px 4px 0' }}>
        Para dividir uma compra, abra o lançamento e toque em “Dividir com alguém”.
      </p>
    </Sheet>
  )
}
