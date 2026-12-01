// Monitor de passagens no servidor: busca os preços, guarda o histórico, atualiza o item Passagem e diz o que avisar.
import { addDays, datesToConfirm, decideAlert, fitWindow, parseSerp, parseTravelpayouts, topByDay, windowMonths, withTicketPrice, type Offer } from '../_shared/passagens.ts'
import { normalizeItems } from '../_shared/futuros.ts'

// deno-lint-ignore no-explicit-any
type Db = any

const TP = Deno.env.get('TRAVELPAYOUTS_TOKEN') ?? ''
const SERP = Deno.env.get('SERPAPI_KEY') ?? ''
/** O plano grátis da SerpApi tem 250 buscas por mês; fica uma folga. */
export const SERP_MONTH_CAP = 230
const SERP_PER_WATCH = 3

export interface Watch {
  id: string
  user_id: string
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
  notified_price: number | null
  target_hit: boolean
}

export interface PushMsg {
  key: string
  title: string
  body: string
  url: string
  tag: string
}

const DM = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

export function keysConfigured() {
  return { travelpayouts: Boolean(TP), serpapi: Boolean(SERP) }
}

export async function serpUsage(db: Db, month: string): Promise<number> {
  const { data } = await db.from('app_secrets').select('value').eq('name', 'serpapi_uso').maybeSingle()
  const [m, n] = String(data?.value ?? '').split(':')
  return m === month ? Number(n) || 0 : 0
}

export async function addSerpUsage(db: Db, month: string, n: number) {
  if (!n) return
  const used = await serpUsage(db, month)
  await db.from('app_secrets').upsert({ name: 'serpapi_uso', value: `${month}:${used + n}` }, { onConflict: 'name' })
}

async function tpCalendar(w: Watch): Promise<Offer[]> {
  const out: Offer[] = []
  for (const month of windowMonths(w)) {
    const u = new URL('https://api.travelpayouts.com/aviasales/v3/prices_for_dates')
    for (const [k, v] of Object.entries({ origin: w.origin, destination: w.destination, departure_at: month, one_way: 'false', direct: 'false', sorting: 'price', unique: 'false', limit: '1000', page: '1', currency: 'brl', token: TP })) u.searchParams.set(k, v)
    const r = await fetch(u)
    if (r.status === 401 || r.status === 403) throw new Error('A chave da Travelpayouts foi recusada.')
    if (!r.ok) continue
    out.push(...parseTravelpayouts(await r.json()))
  }
  return out
}

async function serpSearch(w: Watch, depart: string, ret: string): Promise<Offer | null> {
  const u = new URL('https://serpapi.com/search.json')
  for (const [k, v] of Object.entries({ engine: 'google_flights', departure_id: w.origin_airports, arrival_id: w.destination_airports, outbound_date: depart, return_date: ret, type: '1', adults: '1', currency: 'BRL', hl: 'pt-br', gl: 'br', api_key: SERP })) u.searchParams.set(k, v)
  const r = await fetch(u)
  if (r.status === 401) throw new Error('A chave da SerpApi foi recusada.')
  if (!r.ok) return null
  return parseSerp(await r.json(), depart, ret)
}

/** Busca os preços de uma viagem e grava tudo. Devolve o aviso a mandar (ou nada). */
export async function checkWatch(db: Db, w: Watch, today: Date): Promise<{ best: Offer | null; alert: PushMsg | null; error: string | null }> {
  const todayIso = today.toISOString().slice(0, 10)
  const tomorrow = addDays(todayIso, 1)
  const win = { depart_from: w.depart_from < tomorrow ? tomorrow : w.depart_from, depart_to: w.depart_to, nights: w.nights }
  if (win.depart_from > win.depart_to) {
    await db.from('flight_watches').update({ active: false, last_checked_at: new Date().toISOString() }).eq('id', w.id)
    return { best: null, alert: null, error: null }
  }
  if (!TP && !SERP) {
    const error = 'Faltam as chaves da Travelpayouts e da SerpApi no servidor.'
    await db.from('flight_watches').update({ last_error: error, last_checked_at: new Date().toISOString() }).eq('id', w.id)
    return { best: null, alert: null, error }
  }

  let error: string | null = null
  let cheap: Offer[] = []
  try {
    if (TP) cheap = fitWindow(await tpCalendar({ ...w, ...win }), win)
  } catch (e) {
    error = (e as Error).message
  }

  const google: Offer[] = []
  let note: string | null = null
  if (SERP) {
    const month = todayIso.slice(0, 7)
    const left = SERP_MONTH_CAP - (await serpUsage(db, month))
    if (left <= 0) note = 'Acabaram as buscas grátis do Google Flights deste mês: a conferência de hoje ficou para depois e sigo só com o calendário do Aviasales até o dia 1º.'
    const doy = Math.floor((Date.parse(todayIso) - Date.parse(`${todayIso.slice(0, 4)}-01-01`)) / 86_400_000)
    const dates = datesToConfirm(cheap, win, Math.min(SERP_PER_WATCH, Math.max(0, left)), doy)
    let used = 0
    for (const d of dates) {
      try {
        used++
        const o = await serpSearch(w, d.depart, d.ret)
        if (o) google.push(o)
      } catch (e) {
        error = (e as Error).message
        break
      }
    }
    await addSerpUsage(db, month, used)
  }

  // Google Flights (preço de agora) vale mais que o calendário (buscas das últimas 48 h) no mesmo dia de ida
  const googleDays = new Set(google.map((o) => o.depart))
  const all = [...google, ...cheap.filter((o) => !googleDays.has(o.depart))]
  const top = topByDay(all, 5)
  const best = top[0] ?? null

  const patch: Record<string, unknown> = { note, last_checked_at: new Date().toISOString(), last_error: best ? null : (error ?? 'Nenhum preço encontrado para essas datas ainda.'), top }
  if (!best) {
    await db.from('flight_watches').update(patch).eq('id', w.id)
    return { best: null, alert: null, error: patch.last_error as string }
  }
  patch.best = best

  await db.from('flight_prices').upsert({ watch_id: w.id, user_id: w.user_id, day: todayIso, price: best.price, depart: best.depart, ret: best.ret, source: best.source }, { onConflict: 'watch_id,day' })

  // O item "Passagem" do gasto futuro acompanha o menor preço
  const { data: plan } = await db.from('planned_expenses').select('items').eq('id', w.plan_id).maybeSingle()
  if (plan) await db.from('planned_expenses').update({ items: withTicketPrice(normalizeItems(plan.items), best.price * w.adults) }).eq('id', w.plan_id)

  // Se o preço subiu bastante desde o último aviso, a referência sobe junto (para avisar a próxima queda)
  let notified = w.notified_price === null ? null : Number(w.notified_price)
  if (notified !== null && best.price > notified * 1.15) {
    notified = best.price
    patch.notified_price = best.price
  }
  const a = decideAlert({ best_price: w.best?.price ?? null, notified_price: notified, target_price: w.target_price === null ? null : Number(w.target_price), target_hit: w.target_hit }, best.price, todayIso, today.getDay() === 0, w.id)
  let alert: PushMsg | null = null
  if (a) {
    const rota = `${w.origin_name} → ${w.destination_name}`
    const datas = `ida ${DM(best.depart)}${best.ret ? `, volta ${DM(best.ret)}` : ''}`
    const pp = w.adults > 1 ? ' por pessoa' : ''
    const others = top.slice(1, 3).map((o) => `${DM(o.depart)} ${brl.format(o.price)}`).join(', ')
    const msg = {
      primeiro: { title: `✈️ ${rota}: a partir de ${brl.format(best.price)}`, body: `Menor preço${pp} hoje, ${datas}. Vou avisar quando baixar.` },
      caiu: { title: `✈️ Passagem baixou: ${brl.format(best.price)}`, body: `${rota}${pp}, ${datas} (antes ${brl.format(notified ?? best.price)}).` },
      meta: { title: `✈️ Chegou no seu preço: ${brl.format(best.price)}`, body: `${rota}${pp}, ${datas}. Confira e compre no site da companhia.` },
      resumo: { title: `✈️ ${rota} esta semana`, body: `Menor preço${pp}: ${brl.format(best.price)}, ${datas}.${others ? ` Outros dias: ${others}.` : ''}` },
    }[a.kind]
    alert = { key: a.key, ...msg, url: '/#planejar/metas', tag: `voo-${w.id}` }
    if (a.kind !== 'resumo') patch.notified_price = best.price
    if (a.kind === 'meta') patch.target_hit = true
  }
  await db.from('flight_watches').update(patch).eq('id', w.id)
  return { best, alert, error: null }
}

/** Sugestões de cidade/aeroporto para "Saindo de" e "Para". */
export async function places(term: string) {
  const q = term.trim()
  if (q.length < 2) return []
  const u = `https://autocomplete.travelpayouts.com/places2?term=${encodeURIComponent(q)}&locale=pt&types[]=city&types[]=airport`
  const r = await fetch(u)
  if (!r.ok) return []
  const list = (await r.json()) as Array<{ type: string; code: string; name: string; city_name?: string; city_code?: string; country_name?: string }>
  const out: Array<{ code: string; name: string; label: string; airports: string }> = []
  for (const p of list.slice(0, 8)) {
    if (p.type === 'city') {
      // Aeroportos da cidade (para o Google Flights)
      const ar = await fetch(`https://autocomplete.travelpayouts.com/places2?term=${encodeURIComponent(p.name)}&locale=pt&types[]=airport`)
      const airports = ar.ok ? ((await ar.json()) as Array<{ code: string; city_code?: string }>).filter((a) => a.city_code === p.code).map((a) => a.code) : []
      out.push({ code: p.code, name: p.name, label: `${p.name} (todos os aeroportos)${p.country_name && p.country_name !== 'Brasil' ? `, ${p.country_name}` : ''}`, airports: (airports.length ? airports : [p.code]).slice(0, 5).join(',') })
    } else if (p.type === 'airport') {
      out.push({ code: p.code, name: p.city_name ?? p.name, label: `${p.name} (${p.code})${p.city_name ? `, ${p.city_name}` : ''}`, airports: p.code })
    }
  }
  return out
}
