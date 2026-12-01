// Calendário do mês: escolher o mês na mão e ver, dia a dia, o que saiu e o que vai vencer.
import { useEffect, useMemo, useState } from 'react'
import { CatIcon, Icon, Sheet, type IconName } from './ui'
import { fetchMonth, fetchRange, useData } from '../lib/data'
import { currentMonth, dayKey, dayLabel, money, sameMonth, type Month } from '../lib/format'
import { buildInvoices, buildRecurringList, type RecurringRow } from '../lib/plan'
import { supabase } from '../lib/supabase'
import { merchantKey } from '../../supabase/functions/_shared/categorize'
import type { Transaction } from '../lib/types'
import { fetchPlanned } from './Futuros'
import { summarize, type Planned } from '../../supabase/functions/_shared/futuros'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

interface Due {
  name: string
  amount: number
  kind: 'fatura' | 'fixo' | 'ganho'
}

const DUE_ICON: Record<Due['kind'], IconName> = { fatura: 'card', fixo: 'repeat', ganho: 'wallet' }

/** Valor curto para caber no quadradinho do dia: 74, 1,2 mil */
function compact(n: number): string {
  const v = Math.abs(n)
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace('.', ',').replace(',0', '')} mil`
  return String(Math.round(v))
}

function keyOf(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function Calendario({ value, onChange, onClose }: { value: Month; onChange: (m: Month) => void; onClose: () => void }) {
  const { accounts, catById, version } = useData()
  const [view, setView] = useState<Month>(value)
  const [year, setYear] = useState(value.year)
  const [txs, setTxs] = useState<Transaction[] | null>(null)
  const [rangeTxs, setRangeTxs] = useState<Transaction[] | null>(null)
  const [recRows, setRecRows] = useState<RecurringRow[] | null>(null)
  const [planned, setPlanned] = useState<Planned[]>([])
  const [picked, setPicked] = useState<string | null>(() => {
    const m = import.meta.env.VITE_DEMO === '1' ? /\/cal-(\d+)/.exec(location.hash) : null
    return m ? keyOf(value.year, value.month, Number(m[1])) : null
  })
  const today = new Date()
  const todayKey = dayKey(today.toISOString())
  const now = currentMonth()

  useEffect(() => {
    let alive = true
    setTxs(null)
    fetchMonth(view)
      .then((t) => alive && setTxs(t))
      .catch(() => alive && setTxs([]))
    return () => {
      alive = false
    }
  }, [view, version])

  useEffect(() => {
    fetchPlanned()
      .then(setPlanned)
      .catch(() => {})
  }, [version])

  // Para o que ainda vai vencer: faturas e contas fixas
  useEffect(() => {
    const n = new Date()
    fetchRange(new Date(n.getFullYear(), n.getMonth() - 3, 1).toISOString(), new Date(n.getFullYear(), n.getMonth() + 7, 1).toISOString())
      .then(setRangeTxs)
      .catch(() => setRangeTxs([]))
    supabase
      .from('recurring')
      .select('*')
      .then(({ data }) => setRecRows(((data ?? []) as RecurringRow[]).map((r) => ({ ...r, amount: r.amount === null ? null : Number(r.amount) }))))
  }, [version])

  function pick(m: Month) {
    setView(m)
    setYear(m.year)
    setPicked(null)
    onChange(m)
  }

  // Gastos e ganhos de cada dia
  const byDay = useMemo(() => {
    const map = new Map<string, { out: number; in: number; items: Transaction[] }>()
    for (const t of txs ?? []) {
      const k = dayKey(t.occurred_at)
      const cur = map.get(k) ?? { out: 0, in: 0, items: [] }
      cur.items.push(t)
      if (!t.ignored) {
        if (t.kind === 'expense') cur.out += t.amount
        else cur.in += t.amount
      }
      map.set(k, cur)
    }
    return map
  }, [txs])

  // O que vence em cada dia (só de hoje em diante)
  const dues = useMemo(() => {
    const map = new Map<string, Due[]>()
    if (!rangeTxs || !recRows) return map
    const add = (k: string, d: Due) => {
      if (k < todayKey) return
      map.set(k, [...(map.get(k) ?? []), d])
    }
    const active = accounts.filter((a) => !a.archived)
    for (const g of buildInvoices(active, rangeTxs, today, 7)) {
      if (g.pending) add(dayKey(g.pending.due.toISOString()), { name: `Fatura ${g.name}`, amount: g.pending.total, kind: 'fatura' })
      for (const inv of g.invoices) {
        if (inv.total <= 0) continue
        add(dayKey(inv.due.toISOString()), { name: `Fatura ${g.name}`, amount: inv.total, kind: 'fatura' })
      }
    }
    const isFuture = view.year > now.year || (view.year === now.year && view.month > now.month)
    if (sameMonth(view, now) || isFuture) {
      const last = new Date(view.year, view.month + 1, 0).getDate()
      for (const r of buildRecurringList(rangeTxs, recRows, today, merchantKey)) {
        if (sameMonth(view, now) && r.paidThisMonth) continue
        // Gasto no cartão entra na fatura; aqui só o que sai da conta (ou ganho)
        const acc = r.accountId ? accounts.find((a) => a.id === r.accountId) : null
        if (r.kind === 'expense' && acc?.type === 'credito') continue
        add(keyOf(view.year, view.month, Math.min(r.day, last)), { name: r.name, amount: r.amount, kind: r.kind === 'income' ? 'ganho' : 'fixo' })
      }
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeTxs, recRows, accounts, view, todayKey])

  const maxOut = useMemo(() => Math.max(1, ...[...byDay.values()].map((d) => d.out)), [byDay])
  const first = new Date(view.year, view.month, 1).getDay()
  const days = new Date(view.year, view.month + 1, 0).getDate()
  const cells: Array<number | null> = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  const monthOut = [...byDay.values()].reduce((s, d) => s + d.out, 0)

  const sel = picked ? { key: picked, day: byDay.get(picked), dues: dues.get(picked) ?? [] } : null

  return (
    <Sheet title="Calendário" onClose={onClose} action={{ label: 'Pronto', onClick: onClose }}>
      <div className="cal-year">
        <button type="button" className="round-btn" aria-label="Ano anterior" onClick={() => setYear(year - 1)}>
          <Icon name="left" size={18} />
        </button>
        <b className="num">{year}</b>
        <button type="button" className="round-btn" aria-label="Próximo ano" onClick={() => setYear(year + 1)}>
          <Icon name="right" size={18} />
        </button>
      </div>
      <div className="cal-months" role="group" aria-label="Escolher o mês">
        {SHORT.map((label, m) => {
          const isView = view.year === year && view.month === m
          const isNow = now.year === year && now.month === m
          return (
            <button key={label} type="button" aria-pressed={isView} className={isNow ? 'now' : undefined} onClick={() => pick({ year, month: m })}>
              {label}
            </button>
          )
        })}
      </div>

      <div className="cal-head">
        <span>Gasto no mês</span>
        <b className="num">{txs ? money(monthOut) : '…'}</b>
      </div>
      {planned
        .filter((p) => !p.done && p.month.slice(0, 7) === keyOf(view.year, view.month, 1).slice(0, 7))
        .map((p) => {
          const s = summarize(p, null, today)
          return (
            <div key={p.id} className="cal-plan">
              <span aria-hidden="true">{p.icon}</span>
              <span className="grow">
                <b>{p.name}</b>
                <span className="small muted">gasto planejado para este mês</span>
              </span>
              <b className="num">{money(s.falta > 0 ? s.falta : s.total)}</b>
            </div>
          )
        })}

      <div className="cal-grid" role="grid" aria-label="Dias do mês">
        {WEEK.map((w, i) => (
          <span key={i} className="cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <span key={`v${i}`} />
          const k = keyOf(view.year, view.month, d)
          const info = byDay.get(k)
          const due = dues.get(k) ?? []
          const heat = info && info.out > 0 ? Math.round(12 + (info.out / maxOut) * 48) : 0
          return (
            <button
              key={k}
              type="button"
              className={`cal-day${k === todayKey ? ' today' : ''}${k > todayKey ? ' future' : ''}`}
              aria-pressed={picked === k}
              aria-label={`Dia ${d}${info && info.out > 0 ? `, gasto ${money(info.out)}` : ''}${due.length ? `, ${due.length} a vencer` : ''}`}
              style={heat ? { ['--heat' as string]: `${heat}%` } : undefined}
              onClick={() => setPicked(picked === k ? null : k)}
            >
              <span className="d">{d}</span>
              {info && info.out > 0 ? <span className="v num">{compact(info.out)}</span> : null}
              {due.length > 0 && (
                <span className="dues">
                  {due.slice(0, 3).map((x, j) => (
                    <i key={j} className={x.kind} />
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="cal-legend" aria-hidden="true">
        <span>
          <i className="heat" /> mais gasto
        </span>
        <span>
          <i className="fatura" /> fatura
        </span>
        <span>
          <i className="fixo" /> conta fixa
        </span>
        <span>
          <i className="ganho" /> ganho
        </span>
      </div>

      {sel && (
        <div className="cal-detail">
          <h4>{dayLabel(sel.key)}</h4>
          {!sel.day && sel.dues.length === 0 && <p className="small muted">Nada neste dia.</p>}
          <div className="list">
            {sel.dues.map((x, j) => (
              <div key={`d${j}`} className="set-row">
                <span className={`due-tile ${x.kind}`} aria-hidden="true">
                  <Icon name={DUE_ICON[x.kind]} size={18} />
                </span>
                <span className="grow">
                  {x.name}
                  <div className="sub">{x.kind === 'fatura' ? 'vence' : x.kind === 'ganho' ? 'deve cair' : 'conta fixa'}</div>
                </span>
                <span className={`num ${x.kind === 'ganho' ? 'in' : ''}`} style={{ fontWeight: 800 }}>
                  {x.kind === 'ganho' ? '+' : '−'}
                  {money(x.amount)}
                </span>
              </div>
            ))}
            {sel.day?.items.map((t) => (
              <div key={t.id} className="set-row" style={{ opacity: t.ignored ? 0.55 : 1 }}>
                <CatIcon cat={t.category_id ? catById.get(t.category_id) : null} size={34} />
                <span className="grow">
                  {t.description}
                  {t.installment_total ? <div className="sub">parcela {t.installment_number}/{t.installment_total}</div> : null}
                </span>
                <span className={`num ${t.kind === 'income' ? 'in' : ''}`} style={{ fontWeight: 800 }}>
                  {t.kind === 'income' ? '+' : '−'}
                  {money(Math.abs(t.amount))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {!sel && <p className="small muted cal-tip">Toque num dia para ver o que saiu e o que vence.</p>}
    </Sheet>
  )
}
