// Monitor de preço de produto no servidor: Google Shopping (SerpApi, conta na cota) e Kabum! (direto, sem cota).
import { candidates, decideProductAlert, matches, parseKabum, parseShopping, topByStore, withProductPrice, type ProductOffer } from '../_shared/produtos.ts'
import { normalizeItems } from '../_shared/futuros.ts'
import { addSerpUsage, SERP_MONTH_CAP, serpUsage, type PushMsg } from './passagens.ts'

// deno-lint-ignore no-explicit-any
type Db = any

const SERP = Deno.env.get('SERPAPI_KEY') ?? ''
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const QUOTA_NOTE = 'Acabaram as buscas grátis do Google deste mês: a busca de hoje ficou só na Kabum! (o Google volta no dia 1º).'

export interface ProductWatch {
  id: string
  user_id: string
  plan_id: string
  query: string
  ref_title: string
  ref_price: number
  stores: string[]
  target_price: number | null
  best: ProductOffer | null
  notified_price: number | null
  target_hit: boolean
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

async function kabum(query: string): Promise<ProductOffer[]> {
  try {
    const u = `https://servicespub.prod.api.aws.grupokabum.com.br/catalog/v2/products?query=${encodeURIComponent(query)}&page_number=1&page_size=40`
    const r = await fetch(u, { headers: { 'user-agent': UA, 'accept-language': 'pt-BR' } })
    return r.ok ? parseKabum(await r.json()) : []
  } catch {
    return []
  }
}

/** Google Shopping, se ainda houver cota no mês. null = cota acabou. */
async function shopping(db: Db, query: string, month: string): Promise<ProductOffer[] | null> {
  if (!SERP) return []
  if ((await serpUsage(db, month)) >= SERP_MONTH_CAP) return null
  const u = new URL('https://serpapi.com/search.json')
  for (const [k, v] of Object.entries({ engine: 'google_shopping', q: query, gl: 'br', hl: 'pt-br', location: 'Brazil', api_key: SERP })) u.searchParams.set(k, v)
  const r = await fetch(u)
  await addSerpUsage(db, month, 1)
  if (r.status === 401) throw new Error('A chave da SerpApi foi recusada.')
  return r.ok ? parseShopping(await r.json()) : []
}

/** Primeira busca: os anúncios para a pessoa escolher o produto certo. */
export async function searchProducts(db: Db, query: string, today: Date): Promise<{ offers: ProductOffer[]; note: string | null }> {
  const month = today.toISOString().slice(0, 7)
  const [g, k] = await Promise.all([shopping(db, query, month), kabum(query)])
  return { offers: candidates([...(g ?? []), ...k], query).slice(0, 15), note: g === null ? QUOTA_NOTE : null }
}

/** Busca o preço de um produto e grava tudo. Devolve o aviso a mandar (ou nada). */
export async function checkProduct(db: Db, w: ProductWatch, today: Date): Promise<{ best: ProductOffer | null; alert: PushMsg | null; error: string | null }> {
  const todayIso = today.toISOString().slice(0, 10)
  const ref = { query: w.query, ref_title: w.ref_title, ref_price: Number(w.ref_price), stores: w.stores ?? [] }
  const [g, k] = await Promise.all([shopping(db, w.query, todayIso.slice(0, 7)), kabum(w.query)])
  const found = [...(g ?? []), ...k].filter((o) => matches(o, ref))
  const top = topByStore(found, 5)
  const best = top[0] ?? null
  const patch: Record<string, unknown> = { last_checked_at: new Date().toISOString(), note: g === null ? QUOTA_NOTE : null, top, last_error: best ? null : 'Nenhum anúncio desse produto hoje (novo, nas lojas escolhidas e num preço que faça sentido).' }
  if (!best) {
    await db.from('product_watches').update(patch).eq('id', w.id)
    return { best: null, alert: null, error: patch.last_error as string }
  }
  patch.best = best

  await db.from('product_prices').upsert({ watch_id: w.id, user_id: w.user_id, day: todayIso, price: best.price }, { onConflict: 'watch_id,day' })

  const { data: plan } = await db.from('planned_expenses').select('items').eq('id', w.plan_id).maybeSingle()
  if (plan) await db.from('planned_expenses').update({ items: withProductPrice(normalizeItems(plan.items), w.query, best.price) }).eq('id', w.plan_id)

  let notified = w.notified_price === null ? null : Number(w.notified_price)
  if (notified !== null && best.price > notified * 1.1) {
    notified = best.price
    patch.notified_price = best.price
  }
  const a = decideProductAlert({ notified_price: notified, target_price: w.target_price === null ? null : Number(w.target_price), target_hit: w.target_hit }, best.price, todayIso, today.getDay() === 0, w.id)
  let alert: PushMsg | null = null
  if (a) {
    const where = `${best.store}${best.pix ? ' (Pix)' : ''}`
    const name = w.query.trim()
    const others = top.slice(1, 3).map((o) => `${o.store} ${brl.format(o.price)}`).join(', ')
    const msg = {
      primeiro: { title: `🛒 ${name}: a partir de ${brl.format(best.price)}`, body: `Menor preço hoje na ${where}. Vou avisar quando baixar.` },
      caiu: { title: `🛒 ${name} baixou: ${brl.format(best.price)}`, body: `Na ${where} (antes ${brl.format(notified ?? best.price)}).` },
      meta: { title: `🛒 Chegou no seu preço: ${brl.format(best.price)}`, body: `${name} na ${where}. Toque para ver como pagar.` },
      resumo: { title: `🛒 ${name} esta semana`, body: `Menor preço: ${brl.format(best.price)} na ${where}.${others ? ` Outras lojas: ${others}.` : ''}` },
    }[a.kind]
    alert = { key: a.key, ...msg, url: '/#planejar/metas', tag: `prod-${w.id}` }
    if (a.kind !== 'resumo') patch.notified_price = best.price
    if (a.kind === 'meta') patch.target_hit = true
  }
  await db.from('product_watches').update(patch).eq('id', w.id)
  return { best, alert, error: null }
}
