// Monitor de hospedagem no servidor: procura no Google Hotels nas datas da passagem mais barata,
// guarda o histórico, atualiza o item Hospedagem e diz o que avisar.
import { decideStayAlert, parseHotels, serpRating, withStayPrice, type Stay } from '../_shared/hospedagem.ts'
import { normalizeItems } from '../_shared/futuros.ts'
import { addSerpUsage, SERP_MONTH_CAP, serpUsage, type PushMsg } from './passagens.ts'

// deno-lint-ignore no-explicit-any
type Db = any

const SERP = Deno.env.get('SERPAPI_KEY') ?? ''

export interface HotelWatch {
  id: string
  user_id: string
  plan_id: string
  place: string
  min_rating: number
  max_per_night: number | null
  check_in: string | null
  check_out: string | null
  best: Stay | null
  notified_price: number | null
}

const DM = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

/** Procura a hospedagem de uma viagem e grava tudo. Devolve o aviso a mandar (ou nada). */
export async function checkHotel(db: Db, h: HotelWatch, today: Date): Promise<{ best: Stay | null; alert: PushMsg | null; error: string | null }> {
  const now = new Date().toISOString()
  const fail = async (error: string, extra: Record<string, unknown> = {}) => {
    await db.from('hotel_watches').update({ last_error: error, last_checked_at: now, ...extra }).eq('id', h.id)
    return { best: null, alert: null, error }
  }
  if (!SERP) return fail('Falta a chave da SerpApi no servidor.')

  // As datas vêm da passagem mais barata da mesma viagem
  const { data: fw } = await db.from('flight_watches').select('best, adults, active').eq('plan_id', h.plan_id).maybeSingle()
  const flight = fw?.active ? (fw.best as { depart?: string; ret?: string | null } | null) : null
  if (!flight?.depart || !flight.ret) return fail('Esperando o preço da passagem para saber as datas.')
  const checkIn = flight.depart
  const checkOut = flight.ret
  const datesChanged = checkIn !== h.check_in || checkOut !== h.check_out

  const todayIso = today.toISOString().slice(0, 10)
  const month = todayIso.slice(0, 7)
  if ((await serpUsage(db, month)) >= SERP_MONTH_CAP) {
    await db.from('hotel_watches').update({ note: 'Acabaram as buscas grátis do mês: a busca de hoje ficou para depois (volta no dia 1º).', last_checked_at: now }).eq('id', h.id)
    return { best: h.best, alert: null, error: null }
  }

  const u = new URL('https://serpapi.com/search.json')
  const params: Record<string, string> = {
    engine: 'google_hotels',
    q: h.place,
    check_in_date: checkIn,
    check_out_date: checkOut,
    adults: String(fw?.adults ?? 1),
    currency: 'BRL',
    gl: 'br',
    hl: 'pt-br',
    sort_by: '3', // mais barato primeiro
    api_key: SERP,
  }
  const rating = serpRating(Number(h.min_rating))
  if (rating) params.rating = rating
  if (h.max_per_night) params.max_price = String(Math.ceil(Number(h.max_per_night)))
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  const r = await fetch(u)
  await addSerpUsage(db, month, 1)
  if (r.status === 401) return fail('A chave da SerpApi foi recusada.')
  if (!r.ok) return fail('O Google Hotels não respondeu agora. Tento de novo amanhã.')

  const stays = parseHotels(await r.json(), { minRating: Number(h.min_rating), maxPerNight: h.max_per_night === null ? null : Number(h.max_per_night) })
  const top = stays.slice(0, 3)
  const best = top[0] ?? null
  const patch: Record<string, unknown> = { check_in: checkIn, check_out: checkOut, top, best, note: null, last_checked_at: now, last_error: best ? null : 'Nenhum lugar com essa nota e esse preço nessas datas.' }
  if (datesChanged) {
    patch.notified_price = null
    await db.from('hotel_prices').delete().eq('watch_id', h.id)
  }
  if (!best) {
    await db.from('hotel_watches').update(patch).eq('id', h.id)
    return { best: null, alert: null, error: patch.last_error as string }
  }

  await db.from('hotel_prices').upsert({ watch_id: h.id, user_id: h.user_id, day: todayIso, price: best.total }, { onConflict: 'watch_id,day' })

  const { data: plan } = await db.from('planned_expenses').select('items').eq('id', h.plan_id).maybeSingle()
  if (plan) await db.from('planned_expenses').update({ items: withStayPrice(normalizeItems(plan.items), best.total) }).eq('id', h.plan_id)

  const notified = datesChanged || h.notified_price === null ? null : Number(h.notified_price)
  const a = decideStayAlert(notified, best.total, h.id, checkIn)
  let alert: PushMsg | null = null
  if (a) {
    const datas = `${DM(checkIn)} a ${DM(checkOut)}`
    const msg =
      a.kind === 'primeiro'
        ? { title: `🏨 Hospedagem em ${h.place}: a partir de ${brl.format(best.total)}`, body: `${best.name}, nota ${best.rating.toLocaleString('pt-BR')}, ${datas} (total). Vou avisar quando baixar.` }
        : { title: `🏨 Hospedagem baixou: ${brl.format(best.total)}`, body: `${best.name}, nota ${best.rating.toLocaleString('pt-BR')}, ${datas} (antes ${brl.format(notified ?? best.total)}).` }
    alert = { key: a.key, ...msg, url: '/#planejar/metas', tag: `hotel-${h.id}` }
    patch.notified_price = best.total
  }
  await db.from('hotel_watches').update(patch).eq('id', h.id)
  return { best, alert, error: null }
}
