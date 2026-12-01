// Monitor de hospedagem no app: o quadro com os lugares (no gasto futuro) e os campos para acompanhar.
import { useState } from 'react'
import { Icon, useToast } from './ui'
import { Sparkline, type PricePoint } from './Passagens'
import { useData } from '../lib/data'
import { callFunction } from '../lib/fn'
import { amountToInput, money, parseAmount } from '../lib/format'
import { supabase } from '../lib/supabase'

export interface Stay {
  name: string
  rating: number
  reviews: number
  total: number
  perNight: number
  url: string | null
}

export interface HotelWatch {
  id: string
  plan_id: string
  place: string
  min_rating: number
  max_per_night: number | null
  check_in: string | null
  check_out: string | null
  best: Stay | null
  top: Stay[]
  active: boolean
  last_checked_at: string | null
  last_error: string | null
  note: string | null
}

const DM = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const RATINGS = [3.5, 4, 4.5]
const nota = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

export async function fetchHotels(): Promise<{ hotels: HotelWatch[]; prices: PricePoint[] }> {
  const [h, p] = await Promise.all([supabase.from('hotel_watches').select('*'), supabase.from('hotel_prices').select('watch_id, day, price').order('day')])
  return {
    hotels: ((h.data ?? []) as HotelWatch[]).map((x) => ({
      ...x,
      min_rating: Number(x.min_rating),
      max_per_night: x.max_per_night === null ? null : Number(x.max_per_night),
      top: Array.isArray(x.top) ? x.top : [],
    })),
    prices: ((p.data ?? []) as PricePoint[]).map((x) => ({ ...x, price: Number(x.price) })),
  }
}

/** O quadro dentro do cartão do gasto futuro, logo abaixo da passagem. */
export function HotelBox({ h, history }: { h: HotelWatch; history: PricePoint[] }) {
  const { bump } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  async function now() {
    setBusy(true)
    try {
      const r = await callFunction<{ best: Stay | null; error: string | null }>('avisos', { action: 'hotels-check', watchId: h.id })
      toast(r.best ? `Mais barato agora: ${money(r.best.total)} no total` : (r.error ?? 'Nenhum lugar encontrado ainda'))
      bump()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const b = h.best
  const checked = h.last_checked_at ? new Date(h.last_checked_at) : null
  const nights = h.check_in && h.check_out ? Math.round((Date.parse(h.check_out) - Date.parse(h.check_in)) / 86_400_000) : null
  return (
    <div className="voo hotel">
      <div className="voo-head">
        <Icon name="bed" size={16} />
        <b>Hospedagem em {h.place}</b>
        <span className="muted">
          {h.check_in && h.check_out ? `${DM(h.check_in)} a ${DM(h.check_out)} · ${nights} ${nights === 1 ? 'noite' : 'noites'} · ` : ''}
          nota {nota(h.min_rating)} ou mais{h.max_per_night ? ` · até ${money(h.max_per_night)}/noite` : ''}
        </span>
      </div>
      {b ? (
        <>
          <div className="voo-best">
            <span>
              <b className="num">{money(b.total)}</b>
              <span className="muted"> no total · {money(b.perNight)}/noite</span>
            </span>
          </div>
          <Sparkline points={history} />
          <ol className="hotel-list">
            {h.top.map((s) => (
              <li key={s.name}>
                <span className="hotel-name">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.name}
                    </a>
                  ) : (
                    s.name
                  )}
                  <span className="small muted">
                    <Icon name="star" size={12} /> {nota(s.rating)} ({s.reviews.toLocaleString('pt-BR')} avaliações)
                  </span>
                </span>
                <b className="num">{money(s.total)}</b>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="small muted" style={{ margin: '6px 0' }}>
          {h.last_error ?? (checked ? 'Nenhum lugar encontrado ainda.' : 'Procurando assim que a passagem tiver preço…')}
        </p>
      )}
      {h.note && <p className="voo-note">{h.note}</p>}
      <div className="voo-foot">
        <span className="small muted">
          {checked ? `atualizado ${checked.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${checked.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'busca todo dia às 9h'}
        </span>
        <button type="button" className="btn small" onClick={now} disabled={busy}>
          {busy ? 'Procurando…' : 'Procurar agora'}
        </button>
      </div>
    </div>
  )
}

export interface HotelDraft {
  enabled: boolean
  place: string
  minRating: number
  maxPerNight: string
}

export function hotelDraftFrom(h: HotelWatch | null): HotelDraft {
  return {
    enabled: Boolean(h?.active),
    place: h?.place ?? '',
    minRating: h?.min_rating ?? 4,
    maxPerNight: h?.max_per_night ? amountToInput(h.max_per_night) : '',
  }
}

/** Os campos "Acompanhar hospedagem" (só aparecem com a passagem ligada). */
export function HotelFields({ d, set, destination }: { d: HotelDraft; set: (p: Partial<HotelDraft>) => void; destination: string | null }) {
  return (
    <div className="voo-fields">
      <div className="toggle-row" style={{ marginTop: 0 }}>
        <span>
          <span className="row" style={{ gap: 6 }}>
            <Icon name="bed" size={16} /> Acompanhar hospedagem
          </span>
          <span className="sub">Procura hotéis e pousadas nas datas da passagem mais barata</span>
        </span>
        <input type="checkbox" className="switch" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
      </div>
      {d.enabled && (
        <>
          <label className="field">
            <span className="label">Onde ficar</span>
            <input className="input" value={d.place} onChange={(e) => set({ place: e.target.value })} placeholder={destination ? `${destination} (ou um bairro, ex.: Barra, ${destination})` : 'Cidade ou bairro'} />
          </label>
          <div className="btn-row">
            <div className="field">
              <span className="label">Nota mínima</span>
              <div className="chips" style={{ marginTop: 0 }}>
                {RATINGS.map((r) => (
                  <button key={r} type="button" className="chip" aria-pressed={d.minRating === r} onClick={() => set({ minRating: r })}>
                    {nota(r)}+
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span className="label">Até por noite</span>
              <input className="input num" inputMode="decimal" value={d.maxPerNight} onChange={(e) => set({ maxPerNight: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="opcional" />
            </label>
          </div>
          <span className="small muted" style={{ display: 'block', margin: '6px 2px 0' }}>
            O item Hospedagem passa a ser o lugar mais barato com essa nota. Hostels e lugares com poucas avaliações ficam de fora.
          </span>
        </>
      )}
    </div>
  )
}

/** Grava o monitor de hospedagem. Devolve o id para a primeira busca quando algo mudou. */
export async function saveHotel(planId: string, d: HotelDraft, existing: HotelWatch | null, flightOn: boolean, destination: string | null): Promise<{ error: string | null; checkId: string | null }> {
  if (!d.enabled || !flightOn) {
    if (existing) await supabase.from('hotel_watches').delete().eq('id', existing.id)
    return { error: null, checkId: null }
  }
  const place = d.place.trim() || destination || ''
  if (!place) return { error: 'Diga onde quer ficar (a cidade ou o bairro).', checkId: null }
  const row = {
    plan_id: planId,
    place,
    min_rating: d.minRating,
    max_per_night: d.maxPerNight.trim() ? parseAmount(d.maxPerNight) : null,
    active: true,
  }
  const changed = !existing || existing.place !== row.place || existing.min_rating !== row.min_rating || existing.max_per_night !== row.max_per_night
  const reset = changed ? { best: null, top: [], notified_price: null, last_error: null, last_checked_at: null, check_in: null, check_out: null } : {}
  const { data, error } = await supabase
    .from('hotel_watches')
    .upsert({ ...row, ...reset }, { onConflict: 'plan_id' })
    .select('id')
    .single()
  if (error) return { error: error.message, checkId: null }
  if (changed && existing && data) await supabase.from('hotel_prices').delete().eq('watch_id', data.id)
  return { error: null, checkId: changed && data ? data.id : null }
}

/** Primeira busca da hospedagem (depois que a passagem tem preço). */
export function firstHotelCheck(id: string, done: () => void) {
  callFunction('avisos', { action: 'hotels-check', watchId: id })
    .catch(() => {})
    .finally(done)
}
