// Monitor de preço de produto: lê o Google Shopping (SerpApi) e a Kabum!, aplica o filtro rígido e decide quando avisar.

export interface ProductOffer {
  title: string
  store: string
  price: number
  url: string | null
  source: 'google' | 'kabum'
  /** Preço à vista no Pix (Kabum!) */
  pix?: boolean
}

export interface ProductRef {
  /** O que a pessoa escreveu, ex.: "playstation 5 slim" */
  query: string
  /** O anúncio que ela escolheu na primeira busca */
  ref_title: string
  ref_price: number
  /** Só estas lojas (vazio: todas) */
  stores: string[]
}

/** Sem acento, minúsculo, só letras e números. */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'o', 'a', 'os', 'as', 'um', 'uma', 'novo', 'nova', 'console', 'sony'])
/** Palavras que mudam o modelo: se o anúncio escolhido tem, os outros precisam ter; se não tem, não podem ter. */
const VARIANT = ['digital', 'pro', 'slim', 'fat', 'lite', 'oled', 'max', 'plus', 'mini', 'ultra', 'portal']
/** Anúncio de peça, acessório, usado ou importado (eBay, AliExpress). */
const JUNK = /\b(usado|usada|seminovo|seminova|recondicionado|recondicionada|vitrine|open box|tampa|tampas|capa|case|skin|adesivo|pelicula|suporte|cooler|base|carregador|dock|cabo|unidade de disco|leitor de disco|para|p|compativel|controle avulso|replica|defeito|pecas)\b/
const FOREIGN = /ebay|aliexpress|shein|temu|wish/i
/** Fora disso, em volta do preço escolhido, é outra coisa (acessório ou anúncio falso). */
const MIN_RATIO = 0.6
const MAX_RATIO = 1.8

export function queryWords(query: string): string[] {
  return norm(query)
    .split(' ')
    .filter((w) => w && !STOP.has(w))
}

/** Os anúncios que contam como o mesmo produto. */
export function matches(o: ProductOffer, ref: ProductRef): boolean {
  if (!(o.price > 0)) return false
  if (FOREIGN.test(o.store)) return false
  const t = ` ${norm(o.title)} `
  const q = queryWords(ref.query)
  if (q.some((w) => !t.includes(` ${w} `))) return false
  // "para PS5" e afins, a não ser que a própria busca tenha a palavra
  const junk = t.match(JUNK)
  if (junk && !q.includes(junk[1])) return false
  if (ref.ref_title) {
    const rt = ` ${norm(ref.ref_title)} `
    for (const v of VARIANT) {
      if (q.includes(v)) continue
      if (rt.includes(` ${v} `) !== t.includes(` ${v} `)) return false
    }
  }
  if (ref.ref_price > 0 && (o.price < ref.ref_price * MIN_RATIO || o.price > ref.ref_price * MAX_RATIO)) return false
  if (ref.stores.length && !ref.stores.some((s) => norm(o.store).includes(norm(s)))) return false
  return true
}

/** Candidatos da primeira busca (antes de escolher): só o filtro de palavras, novos e lojas do Brasil. */
export function candidates(offers: ProductOffer[], query: string): ProductOffer[] {
  return offers.filter((o) => matches(o, { query, ref_title: '', ref_price: 0, stores: [] })).sort((a, b) => a.price - b.price)
}

/** Os mais baratos, um por loja. */
export function topByStore(offers: ProductOffer[], n = 5): ProductOffer[] {
  const seen = new Set<string>()
  const out: ProductOffer[] = []
  for (const o of [...offers].sort((a, b) => a.price - b.price)) {
    const k = norm(o.store)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(o)
    if (out.length >= n) break
  }
  return out
}

/** Resposta do Google Shopping (SerpApi). Usados ficam de fora. */
export function parseShopping(json: unknown): ProductOffer[] {
  const j = json as { shopping_results?: Array<{ title?: string; source?: string; extracted_price?: number; product_link?: string; link?: string; second_hand_condition?: string }> }
  const out: ProductOffer[] = []
  for (const r of j?.shopping_results ?? []) {
    const price = Number(r.extracted_price) || 0
    if (!r.title || !r.source || !(price > 0) || r.second_hand_condition) continue
    out.push({ title: r.title, store: r.source, price, url: r.product_link ?? r.link ?? null, source: 'google' })
  }
  return out
}

/** Resposta da busca da Kabum! (preço no Pix). Open box, pré-venda e fora de estoque ficam de fora. */
export function parseKabum(json: unknown): ProductOffer[] {
  const j = json as { data?: Array<{ id?: string | number; attributes?: { title?: string; price?: number; price_with_discount?: number; available?: boolean; is_openbox?: boolean; is_marketplace?: boolean; marketplace?: { seller_name?: string } | null } }> }
  const out: ProductOffer[] = []
  for (const d of j?.data ?? []) {
    const a = d.attributes
    if (!a?.title || !a.available || a.is_openbox) continue
    const price = Number(a.price_with_discount) || Number(a.price) || 0
    if (!(price > 0)) continue
    out.push({ title: a.title.trim(), store: 'Kabum!', price, url: `https://www.kabum.com.br/produto/${d.id}`, source: 'kabum', pix: Number(a.price_with_discount) > 0 })
  }
  return out
}

export interface ProductState {
  notified_price: number | null
  target_price: number | null
  target_hit: boolean
}

export type ProductAlert = { kind: 'primeiro' | 'caiu' | 'meta' | 'resumo'; key: string }

/** Avisa na primeira busca, quando cai pelo menos 2% (mínimo R$ 10), quando chega no preço escolhido e um resumo no domingo. */
export function decideProductAlert(s: ProductState, price: number, todayIso: string, isSunday: boolean, watchId: string): ProductAlert | null {
  if (s.target_price !== null && price <= s.target_price && !s.target_hit) return { kind: 'meta', key: `prod:${watchId}:meta` }
  if (s.notified_price === null) return { kind: 'primeiro', key: `prod:${watchId}:primeiro` }
  if (price <= s.notified_price - Math.max(10, s.notified_price * 0.02)) return { kind: 'caiu', key: `prod:${watchId}:${Math.round(price)}` }
  if (isSunday) return { kind: 'resumo', key: `prod:${watchId}:resumo:${todayIso}` }
  return null
}

/** O item do gasto futuro passa a ser o menor preço: o único item, ou o que tem o nome do produto. */
export function withProductPrice(items: Array<{ nome: string; valor: number; pago: boolean }>, query: string, price: number) {
  const valor = Math.round(price * 100) / 100
  const words = queryWords(query)
  let i = items.length === 1 ? 0 : items.findIndex((it) => words.some((w) => norm(it.nome).split(' ').includes(w)))
  if (i < 0 && items.length === 0) return [{ nome: query.trim(), valor, pago: false }]
  if (i < 0) i = 0
  if (items[i].pago) return items
  return items.map((it, j) => (j === i ? { ...it, valor } : it))
}
