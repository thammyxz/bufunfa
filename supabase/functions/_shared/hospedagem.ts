// Monitor de hospedagem: lê o Google Hotels (SerpApi), filtra por nota e preço e decide quando avisar.

export interface Stay {
  name: string
  rating: number
  reviews: number
  /** Total da estadia, em reais */
  total: number
  perNight: number
  url: string | null
}

export interface StayFilter {
  minRating: number
  maxPerNight: number | null
}

/** Lugares com poucas avaliações (a nota ainda não diz muito) ficam de fora. */
export const MIN_REVIEWS = 30

/** Nota mínima no formato da SerpApi (rating=7 é 3,5+, 8 é 4+, 9 é 4,5+). */
export function serpRating(min: number): string | null {
  if (min >= 4.5) return '9'
  if (min >= 4) return '8'
  if (min >= 3.5) return '7'
  return null
}

/** Resposta do Google Hotels: só lugares com nota e avaliações suficientes, sem hostel (quarto compartilhado), do mais barato ao mais caro. */
export function parseHotels(json: unknown, f: StayFilter): Stay[] {
  const j = json as {
    properties?: Array<{
      type?: string
      name?: string
      link?: string
      overall_rating?: number
      reviews?: number
      total_rate?: { extracted_lowest?: number }
      rate_per_night?: { extracted_lowest?: number }
    }>
  }
  const out: Stay[] = []
  for (const p of j?.properties ?? []) {
    const total = Number(p.total_rate?.extracted_lowest) || 0
    const perNight = Number(p.rate_per_night?.extracted_lowest) || 0
    const rating = Number(p.overall_rating) || 0
    const reviews = Number(p.reviews) || 0
    if (!p.name || !(total > 0)) continue
    if (/hostel|albergue/i.test(`${p.name} ${p.type ?? ''}`)) continue
    if (rating < f.minRating || reviews < MIN_REVIEWS) continue
    if (f.maxPerNight !== null && perNight > f.maxPerNight) continue
    out.push({ name: p.name, rating, reviews, total, perNight, url: p.link || `https://www.google.com/travel/search?q=${encodeURIComponent(p.name)}` })
  }
  return out.sort((a, b) => a.total - b.total)
}

export type StayAlert = { kind: 'primeiro' | 'caiu'; key: string }

/** Avisa na primeira busca e quando o total cai pelo menos 5% (mínimo R$ 20) desde o último aviso. Datas novas recomeçam. */
export function decideStayAlert(notified: number | null, total: number, watchId: string, dates: string): StayAlert | null {
  if (notified === null) return { kind: 'primeiro', key: `hotel:${watchId}:${dates}:primeiro` }
  if (total <= notified - Math.max(20, notified * 0.05)) return { kind: 'caiu', key: `hotel:${watchId}:${dates}:${Math.round(total)}` }
  return null
}

/** O item "Hospedagem" do gasto futuro passa a ser o total do lugar mais barato que passou no filtro. */
export function withStayPrice(items: Array<{ nome: string; valor: number; pago: boolean }>, total: number) {
  const valor = Math.round(total * 100) / 100
  const i = items.findIndex((it) => /hosped|hotel|pousada|airbnb|estadia/i.test(it.nome))
  if (i < 0) return [...items, { nome: 'Hospedagem', valor, pago: false }]
  if (items[i].pago) return items
  return items.map((it, j) => (j === i ? { ...it, valor } : it))
}
