// Gastos futuros planejados (ex.: viagem em março): lista em Metas e o editor, com estimativa da IA.
import { useEffect, useMemo, useState } from 'react'
import { Icon, Sheet, Spinner, useToast } from './ui'
import { useData } from '../lib/data'
import { callFunction } from '../lib/fn'
import { amountToInput, money, parseAmount } from '../lib/format'
import { supabase } from '../lib/supabase'
import { normalizeItems, summarize, type Planned, type PlannedItem } from '../../supabase/functions/_shared/futuros'
import { draftFrom, fetchWatches, saveWatch, VooBox, WatchFields, type FlightWatch, type PricePoint, type WatchDraft } from './Passagens'
import { fetchProducts, ProdBox, prodDraftFrom, ProdFields, saveProduct, type ProdDraft, type ProductWatch } from './Produtos'
import { fetchHotels, firstHotelCheck, HotelBox, hotelDraftFrom, HotelFields, saveHotel, type HotelDraft, type HotelWatch } from './Hospedagem'

export interface ReserveLite {
  id: string
  name: string
  amount: number
}

const ICONS = ['✈️', '🏖️', '🎉', '🎁', '🎓', '🏠', '🚗', '💍', '🩺', '🐾']
const MY = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

export function monthTitle(month: string): string {
  const [y, m] = month.slice(0, 7).split('-').map(Number)
  return MY.format(new Date(y, m - 1, 15))
}

export async function fetchPlanned(): Promise<Planned[]> {
  const { data, error } = await supabase.from('planned_expenses').select('*').order('month').order('created_at')
  if (error) throw error
  return ((data ?? []) as Planned[]).map((p) => ({ ...p, items: normalizeItems(p.items) }))
}

/** A lista em Planejar › Metas. */
export function FuturosSection({ reserves }: { reserves: ReserveLite[] }) {
  const { version } = useData()
  const [list, setList] = useState<Planned[] | null>(null)
  const [edit, setEdit] = useState<Planned | 'new' | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [watches, setWatches] = useState<FlightWatch[]>([])
  const [prices, setPrices] = useState<PricePoint[]>([])
  const [hotels, setHotels] = useState<HotelWatch[]>([])
  const [hotelPrices, setHotelPrices] = useState<PricePoint[]>([])
  const [products, setProducts] = useState<ProductWatch[]>([])
  const [prodPrices, setProdPrices] = useState<PricePoint[]>([])

  useEffect(() => {
    fetchPlanned()
      .then(setList)
      .catch(() => setList([]))
    fetchWatches()
      .then((r) => {
        setWatches(r.watches)
        setPrices(r.prices)
      })
      .catch(() => {})
    fetchHotels()
      .then((r) => {
        setHotels(r.hotels)
        setHotelPrices(r.prices)
      })
      .catch(() => {})
    fetchProducts()
      .then((r) => {
        setProducts(r.products)
        setProdPrices(r.prices)
      })
      .catch(() => {})
  }, [version])
  const watchOf = (id: string) => watches.find((w) => w.plan_id === id) ?? null
  const hotelOf = (id: string) => hotels.find((h) => h.plan_id === id) ?? null
  const prodOf = (id: string) => products.find((x) => x.plan_id === id) ?? null

  const today = new Date()
  const resById = useMemo(() => new Map(reserves.map((r) => [r.id, r])), [reserves])
  const active = (list ?? []).filter((p) => !p.done)
  const done = (list ?? []).filter((p) => p.done)

  return (
    <div className="section futuros" style={{ marginTop: 8 }}>
      <div className="section-head">
        <h2>Gastos futuros</h2>
        <button type="button" className="aside" style={{ color: 'var(--accent-fg)' }} onClick={() => setEdit('new')}>
          Adicionar
        </button>
      </div>
      {!list ? (
        <Spinner />
      ) : active.length === 0 ? (
        <button type="button" className="card fut-empty" onClick={() => setEdit('new')}>
          <span className="fut-ico" aria-hidden="true">
            ✈️
          </span>
          <span>
            <b>Planeje um gasto que vem aí</b>
            <span className="small muted">Ex.: viagem em março, com passagem, hospedagem e alimentação. O app mostra quanto guardar por mês até lá.</span>
          </span>
        </button>
      ) : (
        <div className="fut-list">
          {active.map((p) => (
            <FuturoCard key={p.id} p={p} reserve={p.reserve_id ? (resById.get(p.reserve_id) ?? null) : null} today={today} onOpen={() => setEdit(p)} watch={watchOf(p.id)} history={prices.filter((x) => x.watch_id === watchOf(p.id)?.id)} hotel={hotelOf(p.id)} hotelHistory={hotelPrices.filter((x) => x.watch_id === hotelOf(p.id)?.id)} product={prodOf(p.id)} prodHistory={prodPrices.filter((x) => x.watch_id === prodOf(p.id)?.id)} />
          ))}
        </div>
      )}
      {done.length > 0 && (
        <button type="button" className="fut-done-toggle" onClick={() => setShowDone(!showDone)}>
          {showDone ? 'Esconder' : 'Ver'} os que já passaram ({done.length})
        </button>
      )}
      {showDone && (
        <div className="fut-list" style={{ opacity: 0.7 }}>
          {done.map((p) => (
            <FuturoCard key={p.id} p={p} reserve={null} today={today} onOpen={() => setEdit(p)} />
          ))}
        </div>
      )}
      {edit && <FuturoEditor plan={edit === 'new' ? null : edit} watch={edit === 'new' ? null : watchOf(edit.id)} hotel={edit === 'new' ? null : hotelOf(edit.id)} product={edit === 'new' ? null : prodOf(edit.id)} reserves={reserves} onClose={() => setEdit(null)} />}
    </div>
  )
}

function FuturoCard({ p, reserve, today, onOpen, watch, history, hotel, hotelHistory, product, prodHistory }: { p: Planned; reserve: ReserveLite | null; today: Date; onOpen: () => void; watch?: FlightWatch | null; history?: PricePoint[]; hotel?: HotelWatch | null; hotelHistory?: PricePoint[]; product?: ProductWatch | null; prodHistory?: PricePoint[] }) {
  const { bump } = useData()
  const toast = useToast()
  const s = summarize(p, reserve?.amount ?? null, today)
  const pct = s.total > 0 ? Math.min(100, ((s.pago + s.cofrinho) / s.total) * 100) : 0

  async function togglePaid(idx: number) {
    const items = p.items.map((it, i) => (i === idx ? { ...it, pago: !it.pago } : it))
    const { error } = await supabase.from('planned_expenses').update({ items }).eq('id', p.id)
    if (error) return toast(error.message)
    bump()
  }

  return (
    <div className="card fut-card">
      <button type="button" className="fut-top" onClick={onOpen}>
        <span className="fut-ico" aria-hidden="true">
          {p.icon}
        </span>
        <span className="grow">
          <b>{p.name}</b>
          <span className="small muted">{monthTitle(p.month)}</span>
        </span>
        <span className="fut-total">
          <b className="num">{money(s.total)}</b>
          <span className="small muted">{p.done ? 'já passou' : s.falta <= 0.001 ? 'tudo pago' : `faltam ${money(s.falta)}`}</span>
        </span>
      </button>
      <div className="fut-bar" aria-hidden="true">
        <i className="paid" style={{ width: `${s.total ? (s.pago / s.total) * 100 : 0}%` }} />
        <i className="res" style={{ width: `${s.total ? (s.cofrinho / s.total) * 100 : 0}%` }} />
      </div>
      <ul className="fut-items">
        {p.items.map((it, i) => (
          <li key={i}>
            <label>
              <input type="checkbox" checked={it.pago} onChange={() => togglePaid(i)} disabled={p.done} />
              <span className={it.pago ? 'paid' : undefined}>{it.nome || 'Item'}</span>
            </label>
            <span className="num">{money(it.valor)}</span>
          </li>
        ))}
      </ul>
      {!p.done && s.falta > 0.001 && (
        <p className="fut-note">
          {reserve && s.cofrinho > 0 ? (
            <>
              O cofrinho <b>{reserve.name}</b> já cobre <b className="num">{money(s.cofrinho)}</b>
              {s.guardar > 0 ? '. ' : '. Está tudo coberto.'}
            </>
          ) : null}
          {s.guardar > 0 &&
            (s.chegou ? (
              <>
                Ainda faltam <b className="num">{money(s.guardar)}</b> para este mês.
              </>
            ) : (
              <>
                Guarde <b className="num">{money(s.porMes)}</b> por mês ({s.meses} {s.meses === 1 ? 'mês' : 'meses'} até lá).
              </>
            ))}
        </p>
      )}
      {watch && watch.active && !p.done && <VooBox w={watch} history={history ?? []} />}
      {hotel && hotel.active && !p.done && <HotelBox h={hotel} history={hotelHistory ?? []} />}
      {product && product.active && !p.done && <ProdBox w={product} history={prodHistory ?? []} />}
      {pct >= 100 && !p.done && <span className="badge ok">coberto</span>}
    </div>
  )
}

type Row = { nome: string; valor: string; pago: boolean; dica?: string }

function toRows(items: PlannedItem[]): Row[] {
  return items.map((i) => ({ nome: i.nome, valor: i.valor ? amountToInput(i.valor) : '', pago: i.pago }))
}

function nextMonthInput(): string {
  const d = new Date()
  d.setMonth(d.getMonth() + 3)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function FuturoEditor({ plan, watch, hotel: hotelWatch, product, reserves, onClose }: { plan: Planned | null; watch?: FlightWatch | null; hotel?: HotelWatch | null; product?: ProductWatch | null; reserves: ReserveLite[]; onClose: () => void }) {
  const { bump } = useData()
  const toast = useToast()
  const [icon, setIcon] = useState(plan?.icon ?? '✈️')
  const [name, setName] = useState(plan?.name ?? '')
  const [month, setMonth] = useState(plan ? plan.month.slice(0, 7) : nextMonthInput())
  const [rows, setRows] = useState<Row[]>(plan ? toRows(plan.items) : [
    { nome: 'Passagem', valor: '', pago: false },
    { nome: 'Hospedagem', valor: '', pago: false },
    { nome: 'Alimentação', valor: '', pago: false },
  ])
  const [reserveId, setReserveId] = useState<string | null>(plan?.reserve_id ?? null)
  const [done, setDone] = useState(plan?.done ?? false)
  const [details, setDetails] = useState(plan?.notes ?? '')
  const [estimating, setEstimating] = useState(false)
  const [aiNote, setAiNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [voo, setVoo] = useState<WatchDraft>(() => draftFrom(watch ?? null, plan ? plan.month.slice(0, 7) : nextMonthInput()))
  const [hotel, setHotel] = useState<HotelDraft>(() => hotelDraftFrom(hotelWatch ?? null))
  const [prod, setProd] = useState<ProdDraft>(() => prodDraftFrom(product ?? null, plan?.name ?? ''))

  const total = rows.reduce((s, r) => s + (parseAmount(r.valor) ?? 0), 0)
  const setRow = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  async function estimate() {
    if (!name.trim() && !details.trim()) return setError('Diga o que é (ex.: Viagem para Salvador) ou conte os detalhes.')
    setEstimating(true)
    setError(null)
    try {
      const r = await callFunction<{ estimate: { itens: Array<{ nome: string; valor: number; como_calculei: string }>; observacao: string } }>('ai', {
        action: 'estimate-plan',
        name: name.trim(),
        details: details.trim(),
        month,
        items: rows.map((x) => x.nome.trim()).filter(Boolean),
      })
      const byName = new Map(rows.map((x) => [x.nome.trim().toLowerCase(), x]))
      const next: Row[] = r.estimate.itens.map((it) => ({
        nome: it.nome,
        valor: amountToInput(Math.round(it.valor)),
        pago: byName.get(it.nome.trim().toLowerCase())?.pago ?? false,
        dica: it.como_calculei,
      }))
      setRows(next)
      setAiNote(r.estimate.observacao)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setEstimating(false)
    }
  }

  async function save() {
    if (!name.trim()) return setError('Dê um nome (ex.: Viagem para Salvador).')
    if (!/^\d{4}-\d{2}$/.test(month)) return setError('Escolha o mês.')
    const items = rows.filter((r) => r.nome.trim() || parseAmount(r.valor)).map((r) => ({ nome: r.nome.trim() || 'Item', valor: parseAmount(r.valor) ?? 0, pago: r.pago }))
    if ((!items.length || items.every((i) => !i.valor)) && !voo.enabled && !prod.enabled) return setError('Coloque o valor de pelo menos um item.')
    if (prod.enabled && !prod.chosen) return setError('Para acompanhar o preço, toque em Buscar e escolha o produto certo.')
    if (voo.enabled && (!voo.origin || !voo.destination)) return setError('Para acompanhar a passagem, escolha de onde sai e para onde vai, tocando numa das sugestões.')
    setBusy(true)
    const row = { name: name.trim(), icon, month: `${month}-01`, items, reserve_id: reserveId, notes: details.trim() || null, done }
    const { data: saved, error: e } = plan
      ? await supabase.from('planned_expenses').update(row).eq('id', plan.id).select('id').single()
      : await supabase.from('planned_expenses').insert(row).select('id').single()
    if (e || !saved) {
      setBusy(false)
      return setError(e?.message ?? 'Não consegui salvar.')
    }
    // Hospedagem antes da passagem: a primeira busca dela espera a passagem ter preço (as datas vêm de lá)
    const h = await saveHotel(saved.id, hotel, hotelWatch ?? null, voo.enabled, voo.destination?.name ?? null)
    if (h.error) {
      setBusy(false)
      return setError(h.error)
    }
    const vooErr = await saveWatch(saved.id, voo, watch ?? null, () => {
      bump()
      if (h.checkId) firstHotelCheck(h.checkId, bump)
    })
    const prodErr = await saveProduct(saved.id, prod, product ?? null, bump)
    setBusy(false)
    if (vooErr) return setError(vooErr)
    if (prodErr) return setError(prodErr)
    toast(plan ? 'Gasto futuro salvo' : `${name.trim()}: ${money(items.reduce((s, i) => s + i.valor, 0))} planejado`)
    bump()
    onClose()
  }

  async function remove() {
    if (!plan || !window.confirm(`Apagar "${plan.name}"?`)) return
    const { error: e } = await supabase.from('planned_expenses').delete().eq('id', plan.id)
    if (e) return setError(e.message)
    bump()
    onClose()
  }

  return (
    <Sheet title={plan ? 'Gasto futuro' : 'Novo gasto futuro'} onClose={onClose} action={{ label: busy ? '…' : 'Salvar', onClick: save, disabled: busy }}>
      <div className="chips fut-icons" style={{ marginTop: 0 }}>
        {ICONS.map((i) => (
          <button key={i} type="button" className="chip" aria-pressed={icon === i} onClick={() => setIcon(i)} aria-label={`Ícone ${i}`}>
            {i}
          </button>
        ))}
      </div>
      <div className="btn-row">
        <label className="field" style={{ flex: 2 }}>
          <span className="label">O que é</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Viagem para Salvador" />
        </label>
        <label className="field" style={{ flex: 1.2 }}>
          <span className="label">Quando</span>
          <input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
      </div>

      <div className="field">
        <span className="label">Quanto vai custar</span>
        <div className="fut-rows">
          {rows.map((r, i) => (
            <div key={i} className="fut-row">
              <input type="checkbox" checked={r.pago} onChange={(e) => setRow(i, { pago: e.target.checked })} aria-label={`${r.nome || 'Item'} já pago`} title="Já paguei" />
              <input className="input" value={r.nome} onChange={(e) => setRow(i, { nome: e.target.value })} placeholder="Item" aria-label="Item" />
              <input className="input num" inputMode="decimal" value={r.valor} onChange={(e) => setRow(i, { valor: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="0,00" aria-label={`Valor de ${r.nome || 'item'}`} />
              <button type="button" className="fut-del" aria-label={`Tirar ${r.nome || 'item'}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                <Icon name="x" size={16} />
              </button>
              {r.dica && <span className="fut-hint">{r.dica}</span>}
            </div>
          ))}
        </div>
        <div className="fut-rows-foot">
          <button type="button" className="btn small" onClick={() => setRows([...rows, { nome: '', valor: '', pago: false }])}>
            <Icon name="plus" size={16} /> Item
          </button>
          <span>
            Total <b className="num">{money(total)}</b>
          </span>
        </div>
        <span className="small muted" style={{ display: 'block', margin: '6px 2px 0' }}>
          Marque o quadradinho do que você já pagou.
        </span>
      </div>

      <div className="fut-ai">
        <label className="field" style={{ marginTop: 0 }}>
          <span className="label">Detalhes para a IA estimar (opcional)</span>
          <textarea className="input" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Ex.: 5 dias em Salvador, saindo de São Paulo, 2 pessoas" />
        </label>
        <button type="button" className="btn small" onClick={estimate} disabled={estimating} style={{ marginTop: 8 }}>
          <Icon name="sparkles" size={16} /> {estimating ? 'Estimando… (uns 15 segundos)' : 'Estimar valores médios com IA'}
        </button>
        {aiNote && <p className="small muted" style={{ margin: '8px 2px 0' }}>{aiNote}</p>}
      </div>

      {!prod.enabled && <WatchFields d={voo} set={(p) => setVoo({ ...voo, ...p })} />}
      {!voo.enabled && <ProdFields d={prod} set={(p) => setProd((cur) => ({ ...cur, ...p }))} />}
      {voo.enabled && <HotelFields d={hotel} set={(p) => setHotel({ ...hotel, ...p })} destination={voo.destination?.name ?? null} />}

      {reserves.length > 0 && (
        <div className="field">
          <span className="label">Dinheiro guardado para isso (cofrinho)</span>
          <div className="chips" style={{ marginTop: 0 }}>
            <button type="button" className="chip" aria-pressed={reserveId === null} onClick={() => setReserveId(null)}>
              Nenhum
            </button>
            {reserves.map((r) => (
              <button key={r.id} type="button" className="chip" aria-pressed={reserveId === r.id} onClick={() => setReserveId(r.id)}>
                {r.name} · <span className="num">{money(r.amount)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {plan && (
        <div className="toggle-row">
          <span>
            Já aconteceu
            <span className="sub">Sai das previsões e vai para "os que já passaram"</span>
          </span>
          <input type="checkbox" className="switch" checked={done} onChange={(e) => setDone(e.target.checked)} />
        </div>
      )}

      {error && <div className="error">{error}</div>}
      <button type="button" className="btn primary" style={{ marginTop: 20 }} onClick={save} disabled={busy}>
        Salvar
      </button>
      {plan && (
        <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={remove}>
          Apagar
        </button>
      )}
    </Sheet>
  )
}
