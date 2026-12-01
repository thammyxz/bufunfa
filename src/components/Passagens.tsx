// Monitor de passagens no app: o quadro com os preços (no gasto futuro) e os campos para acompanhar.
import { useEffect, useRef, useState } from 'react'
import { Icon, useToast } from './ui'
import { useData } from '../lib/data'
import { callFunction } from '../lib/fn'
import { amountToInput, money, parseAmount } from '../lib/format'
import { supabase } from '../lib/supabase'

export interface Offer {
  depart: string
  ret: string | null
  price: number
  source: 'aviasales' | 'google'
  url: string | null
  airline: string | null
}

export interface FlightWatch {
  id: string
  plan_id: string
  origin: string
  origin_name: string
  origin_airports: string
  destination: string
  destination_name: string
  destination_airports: string
  depart_from: string
  depart_to: string
  nights: number
  adults: number
  target_price: number | null
  best: Offer | null
  top: Offer[]
  active: boolean
  last_checked_at: string | null
  last_error: string | null
  note?: string | null
}

export interface PricePoint {
  watch_id: string
  day: string
  price: number
}

export interface Place {
  code: string
  name: string
  label: string
  airports: string
}

const DM = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const SOURCE = { google: 'Google Flights', aviasales: 'Aviasales' }

export async function fetchWatches(): Promise<{ watches: FlightWatch[]; prices: PricePoint[] }> {
  const [w, p] = await Promise.all([supabase.from('flight_watches').select('*'), supabase.from('flight_prices').select('watch_id, day, price').order('day')])
  return {
    watches: ((w.data ?? []) as FlightWatch[]).map((x) => ({ ...x, target_price: x.target_price === null ? null : Number(x.target_price), top: Array.isArray(x.top) ? x.top : [] })),
    prices: ((p.data ?? []) as PricePoint[]).map((x) => ({ ...x, price: Number(x.price) })),
  }
}

export function Sparkline({ points }: { points: PricePoint[] }) {
  if (points.length < 2) return null
  const W = 280
  const H = 54
  const vals = points.map((p) => p.price)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const x = (i: number) => 4 + (i / (points.length - 1)) * (W - 8)
  const y = (v: number) => 8 + (hi === lo ? 0.5 : (hi - v) / (hi - lo)) * (H - 22)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.price).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="voo-spark" role="img" aria-label={`Preço nos últimos ${points.length} dias: de ${money(lo)} a ${money(hi)}`}>
      <path d={d} fill="none" stroke="var(--accent-fg)" strokeWidth={2} strokeLinejoin="round" />
      <circle cx={x(points.length - 1)} cy={y(last.price)} r={3.5} fill="var(--accent-fg)" stroke="var(--surface)" strokeWidth={1.5} />
      <text x={4} y={H - 2} fontSize={10} fill="var(--faint)">
        {DM(points[0].day)}
      </text>
      <text x={W - 4} y={H - 2} fontSize={10} fill="var(--faint)" textAnchor="end">
        hoje · menor {money(lo)}
      </text>
    </svg>
  )
}

/** O quadro dentro do cartão do gasto futuro. */
export function VooBox({ w, history }: { w: FlightWatch; history: PricePoint[] }) {
  const { bump } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  async function now() {
    setBusy(true)
    try {
      const r = await callFunction<{ best: Offer | null; error: string | null }>('avisos', { action: 'flights-check', watchId: w.id })
      toast(r.best ? `Menor preço agora: ${money(r.best.price)}` : (r.error ?? 'Nenhum preço encontrado ainda'))
      bump()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const b = w.best
  const checked = w.last_checked_at ? new Date(w.last_checked_at) : null
  return (
    <div className="voo">
      <div className="voo-head">
        <Icon name="plane" size={16} />
        <b>
          {w.origin_name} → {w.destination_name}
        </b>
        <span className="muted">
          ida entre {DM(w.depart_from)} e {DM(w.depart_to)} · {w.nights} {w.nights === 1 ? 'noite' : 'noites'}
          {w.adults > 1 ? ` · ${w.adults} pessoas` : ''}
        </span>
      </div>
      {b ? (
        <>
          <div className="voo-best">
            <span>
              <b className="num">{money(b.price)}</b>
              <span className="muted"> {w.adults > 1 ? 'por pessoa, ' : ''}ida e volta</span>
            </span>
            {b.url && (
              <a href={b.url} target="_blank" rel="noreferrer">
                ver no {SOURCE[b.source]}
              </a>
            )}
          </div>
          <div className="voo-dates">
            Ida <b>{DM(b.depart)}</b>
            {b.ret && (
              <>
                , volta <b>{DM(b.ret)}</b>
              </>
            )}
            {b.airline ? ` · ${b.airline}` : ''}
          </div>
          <Sparkline points={history} />
          {w.top.length > 1 && (
            <div className="voo-days">
              {w.top.slice(1, 4).map((o) => (
                <span key={o.depart}>
                  {DM(o.depart)} <b className="num">{money(o.price)}</b>
                </span>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="small muted" style={{ margin: '6px 0' }}>
          {w.last_error ?? (checked ? 'Nenhum preço encontrado ainda.' : 'Procurando os primeiros preços…')}
        </p>
      )}
      {w.note && <p className="voo-note">{w.note}</p>}
      <div className="voo-foot">
        <span className="small muted">
          {w.target_price ? `aviso abaixo de ${money(w.target_price)} · ` : ''}
          {checked ? `atualizado ${checked.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${checked.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'busca todo dia às 9h'}
        </span>
        <button type="button" className="btn small" onClick={now} disabled={busy}>
          {busy ? 'Procurando…' : 'Procurar agora'}
        </button>
      </div>
    </div>
  )
}

/** Campo de cidade/aeroporto com sugestões. */
function PlaceInput({ label, value, onChange }: { label: string; value: Place | null; onChange: (p: Place | null) => void }) {
  const [text, setText] = useState(value?.label ?? '')
  const [list, setList] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => setText(value?.label ?? ''), [value])

  function type(t: string) {
    setText(t)
    onChange(null)
    window.clearTimeout(timer.current)
    if (t.trim().length < 2) return setList([])
    timer.current = window.setTimeout(() => {
      callFunction<{ places: Place[] }>('avisos', { action: 'flights-places', term: t })
        .then((r) => {
          setList(r.places)
          setOpen(true)
        })
        .catch(() => setList([]))
    }, 300)
  }

  return (
    <label className="field place-field">
      <span className="label">{label}</span>
      <input className="input" value={text} onChange={(e) => type(e.target.value)} onFocus={() => list.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder="Cidade ou aeroporto" autoComplete="off" />
      {open && list.length > 0 && (
        <span className="place-list" role="listbox">
          {list.map((p) => (
            <button
              key={`${p.code}-${p.label}`}
              type="button"
              role="option"
              aria-selected={value?.code === p.code}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(p)
                setText(p.label)
                setOpen(false)
              }}
            >
              <b>{p.code}</b> {p.label}
            </button>
          ))}
        </span>
      )}
    </label>
  )
}

export interface WatchDraft {
  enabled: boolean
  origin: Place | null
  destination: Place | null
  from: string
  to: string
  nights: string
  adults: string
  target: string
}

export function draftFrom(w: FlightWatch | null, month: string): WatchDraft {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return {
    enabled: Boolean(w?.active),
    origin: w ? { code: w.origin, name: w.origin_name, label: w.origin_name, airports: w.origin_airports } : null,
    destination: w ? { code: w.destination, name: w.destination_name, label: w.destination_name, airports: w.destination_airports } : null,
    from: w?.depart_from ?? `${month}-01`,
    to: w?.depart_to ?? `${month}-${String(last).padStart(2, '0')}`,
    nights: String(w?.nights ?? 5),
    adults: String(w?.adults ?? 1),
    target: w?.target_price ? amountToInput(w.target_price) : '',
  }
}

/** Os campos "Acompanhar passagem" no editor do gasto futuro. */
export function WatchFields({ d, set }: { d: WatchDraft; set: (p: Partial<WatchDraft>) => void }) {
  return (
    <div className="voo-fields">
      <div className="toggle-row" style={{ marginTop: 0 }}>
        <span>
          <span className="row" style={{ gap: 6 }}>
            <Icon name="plane" size={16} /> Acompanhar passagem
          </span>
          <span className="sub">Todo dia o app procura os dias mais baratos e avisa quando baixar</span>
        </span>
        <input type="checkbox" className="switch" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
      </div>
      {d.enabled && (
        <>
          <div className="btn-row">
            <PlaceInput label="Saindo de" value={d.origin} onChange={(p) => set({ origin: p })} />
            <PlaceInput label="Para" value={d.destination} onChange={(p) => set({ destination: p })} />
          </div>
          <div className="btn-row">
            <label className="field">
              <span className="label">Ida a partir de</span>
              <input className="input" type="date" value={d.from} onChange={(e) => set({ from: e.target.value })} />
            </label>
            <label className="field">
              <span className="label">até</span>
              <input className="input" type="date" value={d.to} onChange={(e) => set({ to: e.target.value })} />
            </label>
          </div>
          <div className="btn-row">
            <label className="field">
              <span className="label">Noites lá</span>
              <input className="input num" inputMode="numeric" maxLength={2} value={d.nights} onChange={(e) => set({ nights: e.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="field">
              <span className="label">Pessoas</span>
              <input className="input num" inputMode="numeric" maxLength={1} value={d.adults} onChange={(e) => set({ adults: e.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="field">
              <span className="label">Avisar abaixo de</span>
              <input className="input num" inputMode="decimal" value={d.target} onChange={(e) => set({ target: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="opcional" />
            </label>
          </div>
          <span className="small muted" style={{ display: 'block', margin: '6px 2px 0' }}>
            Preço por pessoa, ida e volta. O app só acompanha: a compra é no site da companhia.
          </span>
        </>
      )}
    </div>
  )
}

/** Grava o monitor junto com o gasto futuro e já faz a primeira busca. */
export async function saveWatch(planId: string, d: WatchDraft, existing: FlightWatch | null, onChecked?: () => void): Promise<string | null> {
  if (!d.enabled) {
    if (existing) await supabase.from('flight_watches').delete().eq('id', existing.id)
    return null
  }
  if (!d.origin || !d.destination) return 'Escolha de onde sai e para onde vai, tocando numa das sugestões.'
  if (!d.from || !d.to || d.from > d.to) return 'Confira as datas da ida.'
  const nights = Math.min(60, Math.max(1, Number(d.nights) || 5))
  const adults = Math.min(9, Math.max(1, Number(d.adults) || 1))
  const row = {
    plan_id: planId,
    origin: d.origin.code,
    origin_name: d.origin.name,
    origin_airports: d.origin.airports,
    destination: d.destination.code,
    destination_name: d.destination.name,
    destination_airports: d.destination.airports,
    depart_from: d.from,
    depart_to: d.to,
    nights,
    adults,
    target_price: d.target.trim() ? parseAmount(d.target) : null,
    active: true,
  }
  const changed =
    !existing ||
    existing.origin !== row.origin ||
    existing.destination !== row.destination ||
    existing.depart_from !== row.depart_from ||
    existing.depart_to !== row.depart_to ||
    existing.nights !== row.nights
  const reset = changed ? { best: null, top: [], notified_price: null, target_hit: false, last_error: null, last_checked_at: null } : {}
  const targetReset = existing && existing.target_price !== row.target_price ? { target_hit: false } : {}
  const { data, error } = await supabase
    .from('flight_watches')
    .upsert({ ...row, ...reset, ...targetReset }, { onConflict: 'plan_id' })
    .select('id')
    .single()
  if (error) return error.message
  if (changed && data) {
    if (existing) await supabase.from('flight_prices').delete().eq('watch_id', data.id)
    // Primeira busca em segundo plano (o resultado aparece quando terminar)
    callFunction('avisos', { action: 'flights-check', watchId: data.id })
      .catch(() => {})
      .finally(() => onChecked?.())
  } else onChecked?.()
  return null
}
