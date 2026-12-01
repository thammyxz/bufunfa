// Monitor de preço de produto no app: o quadro com o menor preço (no gasto futuro) e os campos para acompanhar.
import { useState } from 'react'
import { Icon, useToast } from './ui'
import { Sparkline, type PricePoint } from './Passagens'
import { PossoComprar } from './PossoComprar'
import { useData } from '../lib/data'
import { callFunction } from '../lib/fn'
import { amountToInput, money, parseAmount } from '../lib/format'
import { supabase } from '../lib/supabase'

export interface ProductOffer {
  title: string
  store: string
  price: number
  url: string | null
  source: 'google' | 'kabum'
  pix?: boolean
}

export interface ProductWatch {
  id: string
  plan_id: string
  query: string
  ref_title: string
  ref_price: number
  stores: string[]
  target_price: number | null
  best: ProductOffer | null
  top: ProductOffer[]
  active: boolean
  last_checked_at: string | null
  last_error: string | null
  note: string | null
}

export async function fetchProducts(): Promise<{ products: ProductWatch[]; prices: PricePoint[] }> {
  const [w, p] = await Promise.all([supabase.from('product_watches').select('*'), supabase.from('product_prices').select('watch_id, day, price').order('day')])
  return {
    products: ((w.data ?? []) as ProductWatch[]).map((x) => ({
      ...x,
      ref_price: Number(x.ref_price),
      target_price: x.target_price === null ? null : Number(x.target_price),
      stores: x.stores ?? [],
      top: Array.isArray(x.top) ? x.top : [],
    })),
    prices: ((p.data ?? []) as PricePoint[]).map((x) => ({ ...x, price: Number(x.price) })),
  }
}

/** O quadro dentro do cartão do gasto futuro. */
export function ProdBox({ w, history }: { w: ProductWatch; history: PricePoint[] }) {
  const { bump } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [paying, setPaying] = useState(false)

  async function now() {
    setBusy(true)
    try {
      const r = await callFunction<{ best: ProductOffer | null; error: string | null }>('avisos', { action: 'products-check', watchId: w.id })
      toast(r.best ? `Menor preço agora: ${money(r.best.price)} na ${r.best.store}` : (r.error ?? 'Nenhum preço encontrado ainda'))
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
    <div className="voo prod">
      <div className="voo-head">
        <Icon name="bag" size={16} />
        <b>{w.ref_title}</b>
        <span className="muted">
          novo · {w.stores.length ? w.stores.join(', ') : 'todas as lojas'}
          {w.target_price ? ` · aviso abaixo de ${money(w.target_price)}` : ''}
        </span>
      </div>
      {b ? (
        <>
          <div className="voo-best">
            <span>
              <b className="num">{money(b.price)}</b>
              <span className="muted">
                {' '}
                na {b.store}
                {b.pix ? ' (Pix)' : ''}
              </span>
            </span>
            {b.url && (
              <a href={b.url} target="_blank" rel="noreferrer">
                ver na loja
              </a>
            )}
          </div>
          <Sparkline points={history} />
          {w.top.length > 1 && (
            <div className="voo-days">
              {w.top.slice(1, 4).map((o) => (
                <span key={o.store}>
                  {o.store} <b className="num">{money(o.price)}</b>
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
          {checked ? `atualizado ${checked.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${checked.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'busca todo dia às 9h'}
        </span>
        <span className="row" style={{ gap: 6 }}>
          {b && (
            <button type="button" className="btn small primary" onClick={() => setPaying(true)}>
              Como pagar?
            </button>
          )}
          <button type="button" className="btn small" onClick={now} disabled={busy}>
            {busy ? 'Procurando…' : 'Procurar agora'}
          </button>
        </span>
      </div>
      {paying && b && <PossoComprar initial={{ item: w.query, price: b.price }} onClose={() => setPaying(false)} />}
    </div>
  )
}

export interface ProdDraft {
  enabled: boolean
  query: string
  chosen: { title: string; price: number } | null
  stores: string[]
  target: string
  results: ProductOffer[] | null
}

export function prodDraftFrom(w: ProductWatch | null, name: string): ProdDraft {
  return {
    enabled: Boolean(w?.active),
    query: w?.query ?? name,
    chosen: w ? { title: w.ref_title, price: w.ref_price } : null,
    stores: w?.stores ?? [],
    target: w?.target_price ? amountToInput(w.target_price) : '',
    results: null,
  }
}

/** Os campos "Acompanhar preço" no editor do gasto futuro. */
export function ProdFields({ d, set }: { d: ProdDraft; set: (p: Partial<ProdDraft>) => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function search() {
    if (d.query.trim().length < 2) return setMsg('Escreva o que quer procurar, ex.: playstation 5 slim.')
    setBusy(true)
    setMsg(null)
    try {
      const r = await callFunction<{ offers: ProductOffer[]; note: string | null }>('avisos', { action: 'products-search', query: d.query.trim() })
      set({ results: r.offers })
      setMsg(r.offers.length ? r.note : 'Nada novo com essas palavras. Tente escrever de outro jeito (ex.: "playstation 5 slim").')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const storeOptions = [...new Set([...(d.results ?? []).map((o) => o.store), ...d.stores])]
  const toggleStore = (s: string) => set({ stores: d.stores.includes(s) ? d.stores.filter((x) => x !== s) : [...d.stores, s] })

  return (
    <div className="voo-fields">
      <div className="toggle-row" style={{ marginTop: 0 }}>
        <span>
          <span className="row" style={{ gap: 6 }}>
            <Icon name="bag" size={16} /> Acompanhar preço
          </span>
          <span className="sub">Todo dia o app procura o menor preço no Google Shopping e na Kabum!</span>
        </span>
        <input type="checkbox" className="switch" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
      </div>
      {d.enabled && (
        <>
          <div className="field">
            <span className="label">O que procurar</span>
            <div className="row" style={{ gap: 8 }}>
              <input
                className="input"
                style={{ flex: 1 }}
                value={d.query}
                onChange={(e) => set({ query: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), search())}
                placeholder="Ex.: playstation 5 slim"
              />
              <button type="button" className="btn" onClick={search} disabled={busy}>
                {busy ? 'Buscando…' : 'Buscar'}
              </button>
            </div>
          </div>
          {msg && <p className="voo-note">{msg}</p>}
          {d.results && d.results.length > 0 && (
            <div className="field">
              <span className="label">Toque no produto certo</span>
              <div className="prod-pick" role="radiogroup">
                {d.results.map((o, i) => (
                  <button key={`${o.store}-${o.price}-${i}`} type="button" role="radio" aria-checked={d.chosen?.title === o.title && d.chosen.price === o.price} onClick={() => set({ chosen: { title: o.title, price: o.price } })}>
                    <span className="prod-pick-t">
                      {o.title}
                      <span className="small muted">
                        {o.store}
                        {o.pix ? ' · Pix' : ''}
                      </span>
                    </span>
                    <b className="num">{money(o.price)}</b>
                  </button>
                ))}
              </div>
            </div>
          )}
          {d.chosen && !d.results && (
            <p className="small" style={{ margin: '8px 2px 0' }}>
              Acompanhando: <b>{d.chosen.title}</b> ({money(d.chosen.price)}). Para trocar, toque em Buscar.
            </p>
          )}
          {d.chosen && storeOptions.length > 0 && (
            <div className="field">
              <span className="label">Só nestas lojas (nenhuma marcada: todas)</span>
              <div className="chips" style={{ marginTop: 0 }}>
                {storeOptions.map((s) => (
                  <button key={s} type="button" className="chip" aria-pressed={d.stores.includes(s)} onClick={() => toggleStore(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {d.chosen && (
            <label className="field">
              <span className="label">Avisar abaixo de</span>
              <input className="input num" inputMode="decimal" value={d.target} onChange={(e) => set({ target: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="opcional" />
            </label>
          )}
          <span className="small muted" style={{ display: 'block', margin: '6px 2px 0' }}>
            Só anúncio novo, de loja do Brasil, com as palavras que você escreveu e a mesma versão do produto escolhido (digital, slim, pro…). Preços muito abaixo ou acima dele ficam de fora.
          </span>
        </>
      )}
    </div>
  )
}

/** Grava o monitor de produto e já faz a primeira busca. */
export async function saveProduct(planId: string, d: ProdDraft, existing: ProductWatch | null, onChecked?: () => void): Promise<string | null> {
  if (!d.enabled) {
    if (existing) await supabase.from('product_watches').delete().eq('id', existing.id)
    return null
  }
  if (!d.chosen) return 'Para acompanhar o preço, toque em Buscar e escolha o produto certo.'
  const row = {
    plan_id: planId,
    query: d.query.trim(),
    ref_title: d.chosen.title,
    ref_price: d.chosen.price,
    stores: d.stores,
    target_price: d.target.trim() ? parseAmount(d.target) : null,
    active: true,
  }
  const changed = !existing || existing.query !== row.query || existing.ref_title !== row.ref_title || existing.stores.join('|') !== row.stores.join('|')
  const reset = changed ? { best: null, top: [], notified_price: null, target_hit: false, last_error: null, last_checked_at: null } : {}
  const targetReset = existing && existing.target_price !== row.target_price ? { target_hit: false } : {}
  const { data, error } = await supabase
    .from('product_watches')
    .upsert({ ...row, ...reset, ...targetReset }, { onConflict: 'plan_id' })
    .select('id')
    .single()
  if (error) return error.message
  if (changed && data) {
    if (existing) await supabase.from('product_prices').delete().eq('watch_id', data.id)
    callFunction('avisos', { action: 'products-check', watchId: data.id })
      .catch(() => {})
      .finally(() => onChecked?.())
  }
  return null
}
