// Monitor de passagens: lê os preços das fontes, escolhe os dias mais baratos e decide quando avisar.
// Fontes: Travelpayouts (dados do Aviasales, calendário de preços, grátis) e SerpApi (Google Flights, 250 buscas/mês grátis).

export interface Offer {
  /** yyyy-mm-dd */
  depart: string
  ret: string | null
  /** Por pessoa, ida e volta, em reais */
  price: number
  source: 'aviasales' | 'google'
  url: string | null
  airline: string | null
}

export interface WatchWindow {
  depart_from: string
  depart_to: string
  nights: number
}

const day = (s: string) => s.slice(0, 10)

export function nightsBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${day(b)}T12:00:00Z`) - Date.parse(`${day(a)}T12:00:00Z`)) / 86_400_000)
}

export function addDays(d: string, n: number): string {
  const t = new Date(`${day(d)}T12:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

/** Meses (yyyy-mm) em que a ida pode cair. */
export function windowMonths(w: WatchWindow): string[] {
  const out: string[] = []
  let cur = `${w.depart_from.slice(0, 7)}-01`
  while (cur.slice(0, 7) <= w.depart_to.slice(0, 7) && out.length < 6) {
    out.push(cur.slice(0, 7))
    const [y, m] = cur.split('-').map(Number)
    cur = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  }
  return out
}

/** Resposta do /aviasales/v3/prices_for_dates. */
export function parseTravelpayouts(json: unknown): Offer[] {
  const data = (json as { data?: unknown[] })?.data
  if (!Array.isArray(data)) return []
  const out: Offer[] = []
  for (const r of data as Array<Record<string, unknown>>) {
    const price = Number(r.price)
    const dep = typeof r.departure_at === 'string' ? r.departure_at : null
    if (!dep || !(price > 0)) continue
    out.push({
      depart: day(dep),
      ret: typeof r.return_at === 'string' && r.return_at ? day(r.return_at) : null,
      price,
      source: 'aviasales',
      url: typeof r.link === 'string' && r.link ? `https://www.aviasales.com${r.link}` : null,
      airline: typeof r.airline === 'string' ? r.airline : null,
    })
  }
  return out
}

/** Resposta do Google Flights (SerpApi): o menor preço do par de datas pedido. */
export function parseSerp(json: unknown, depart: string, ret: string): Offer | null {
  const j = json as {
    best_flights?: Array<{ price?: number; flights?: Array<{ airline?: string }> }>
    other_flights?: Array<{ price?: number; flights?: Array<{ airline?: string }> }>
    price_insights?: { lowest_price?: number }
    search_metadata?: { google_flights_url?: string }
  }
  const all = [...(j?.best_flights ?? []), ...(j?.other_flights ?? [])].filter((f) => Number(f.price) > 0)
  let price = all.length ? Math.min(...all.map((f) => Number(f.price))) : Number(j?.price_insights?.lowest_price) || 0
  if (!(price > 0)) return null
  const best = all.find((f) => Number(f.price) === price)
  price = Math.round(price * 100) / 100
  return { depart, ret, price, source: 'google', url: j?.search_metadata?.google_flights_url ?? null, airline: best?.flights?.[0]?.airline ?? null }
}

/** Só as ofertas dentro da janela de ida e com a estadia pedida (1 dia a mais ou a menos). */
export function fitWindow(offers: Offer[], w: WatchWindow): Offer[] {
  return offers
    .filter((o) => o.depart >= w.depart_from && o.depart <= w.depart_to)
    .filter((o) => o.ret && Math.abs(nightsBetween(o.depart, o.ret) - w.nights) <= 1)
    .sort((a, b) => a.price - b.price)
}

/** Os mais baratos, um por dia de ida. */
export function topByDay(offers: Offer[], n = 5): Offer[] {
  const seen = new Set<string>()
  const out: Offer[] = []
  for (const o of [...offers].sort((a, b) => a.price - b.price)) {
    if (seen.has(o.depart)) continue
    seen.add(o.depart)
    out.push(o)
    if (out.length >= n) break
  }
  return out
}

/**
 * Quais pares de datas conferir no Google Flights hoje: os dias mais baratos do calendário;
 * sem calendário, dias espalhados pela janela (mudam a cada dia, para cobrir a janela toda com o tempo).
 */
export function datesToConfirm(cheap: Offer[], w: WatchWindow, n: number, dayOfYear: number): Array<{ depart: string; ret: string }> {
  if (n <= 0) return []
  const fromCal = topByDay(cheap, n).map((o) => ({ depart: o.depart, ret: o.ret ?? addDays(o.depart, w.nights) }))
  if (fromCal.length >= n) return fromCal
  const span = Math.max(0, nightsBetween(w.depart_from, w.depart_to))
  const used = new Set(fromCal.map((d) => d.depart))
  const out = [...fromCal]
  for (let i = 0; out.length < n && i <= span; i++) {
    const offset = (dayOfYear * 3 + i * Math.max(1, Math.floor((span + 1) / n))) % (span + 1)
    const dep = addDays(w.depart_from, offset)
    if (used.has(dep)) continue
    used.add(dep)
    out.push({ depart: dep, ret: addDays(dep, w.nights) })
  }
  return out
}

export interface WatchState {
  best_price: number | null
  notified_price: number | null
  target_price: number | null
  target_hit: boolean
}

export type FlightAlert = { kind: 'primeiro' | 'caiu' | 'meta' | 'resumo'; key: string }

/**
 * Quando avisar: na primeira busca; quando cair pelo menos R$ 10 abaixo do último preço avisado;
 * quando chegar no preço que a pessoa escolheu; e um resumo no domingo.
 */
export function decideAlert(s: WatchState, price: number, todayIso: string, isSunday: boolean, watchId: string): FlightAlert | null {
  if (s.target_price !== null && price <= s.target_price && !s.target_hit) return { kind: 'meta', key: `voo:${watchId}:meta` }
  if (s.notified_price === null) return { kind: 'primeiro', key: `voo:${watchId}:primeiro` }
  if (price <= s.notified_price - 10) return { kind: 'caiu', key: `voo:${watchId}:${Math.round(price)}` }
  if (isSunday) return { kind: 'resumo', key: `voo:${watchId}:resumo:${todayIso}` }
  return null
}

/** O item "Passagem" do gasto futuro passa a ser o menor preço (vezes o número de pessoas). */
export function withTicketPrice(items: Array<{ nome: string; valor: number; pago: boolean }>, total: number) {
  const valor = Math.round(total * 100) / 100
  const i = items.findIndex((it) => /passag|voo|a[eé]reo/i.test(it.nome))
  if (i < 0) return [{ nome: 'Passagem', valor, pago: false }, ...items]
  if (items[i].pago) return items // já comprou: não mexe
  return items.map((it, j) => (j === i ? { ...it, valor } : it))
}
