// Avisos no iPhone (Web Push).
//  - agendador (pg_cron, 9h):  header x-cron-key  { action: 'daily', dryRun?: true }
//  - app (login):              { action: 'test' } | { action: 'flights-places', term } | { action: 'flights-check', watchId } | { action: 'hotels-check', watchId }
//                              | { action: 'products-search', query } | { action: 'products-check', watchId }
//  O agendador também confere as passagens acompanhadas (monitor de passagens).

import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildAlerts, type Alert, type AlertType } from '../_shared/alerts.ts'
import { merchantKey } from '../_shared/categorize.ts'
import { getOrCreateRetro, monthName, prevMonthKey } from '../_shared/retro.ts'
import { monthKey } from '../_shared/plan.ts'
import type { RecurringRow } from '../_shared/plan.ts'
import type { Account, Transaction } from '../_shared/types.ts'
import { checkWatch, keysConfigured, places, type Watch } from './passagens.ts'
import { checkHotel, type HotelWatch } from './hospedagem.ts'
import { checkProduct, searchProducts, type ProductWatch } from './produtos.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY: string = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
// Contato dos avisos (exigido pelo padrão de push): o endereço do app, guardado na publicação
const APP_URL = Deno.env.get('APP_URL') || 'mailto:avisos@example.com'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
function reply(status: number, data: unknown) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } })
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

let secretsCache: Record<string, string> | null = null
async function secrets() {
  if (secretsCache) return secretsCache
  const { data } = await db.from('app_secrets').select('name, value')
  secretsCache = Object.fromEntries((data ?? []).map((r) => [r.name, r.value]))
  return secretsCache!
}

// O servidor roda em UTC; as contas são feitas no horário de Brasília (UTC−3, sem horário de verão).
const BRT = 3 * 3600_000
const toBrt = (iso: string) => new Date(Date.parse(iso) - BRT).toISOString()
function todayBrt() {
  const d = new Date(Date.now() - BRT)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

interface Sub {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

async function send(userId: string, payload: { title: string; body: string; url: string; tag?: string }) {
  const s = await secrets()
  webpush.setVapidDetails(APP_URL, s.vapid_public, s.vapid_private)
  const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId)
  let ok = 0
  for (const sub of (subs ?? []) as Sub[]) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 86_400, urgency: 'normal' })
      ok++
      await db.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('id', sub.id)
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      // Aparelho que não recebe mais (app apagado ou permissão tirada)
      if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', sub.id)
      else console.error('push', code, (e as Error).message)
    }
  }
  return { devices: subs?.length ?? 0, ok }
}

async function alertsFor(userId: string): Promise<Alert[]> {
  const today = todayBrt()
  const from = new Date(today.getFullYear(), today.getMonth() - 3, 1).toISOString()
  const to = new Date(today.getFullYear(), today.getMonth() + 3, 1).toISOString()
  const [{ data: accounts }, { data: txs }, { data: rows }, { data: cats }, { data: settings }] = await Promise.all([
    db.from('accounts').select('*').eq('user_id', userId),
    db.from('transactions').select('*').eq('user_id', userId).eq('ignored', false).gte('occurred_at', from).lt('occurred_at', to).limit(5000),
    db.from('recurring').select('*').eq('user_id', userId),
    db.from('categories').select('id, name, kind').eq('user_id', userId),
    db.from('user_settings').select('monthly_limit, alerts').eq('user_id', userId).maybeSingle(),
  ])
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return buildAlerts({
    today,
    accounts: ((accounts ?? []) as Account[]).map((a) => ({
      ...a,
      balance: n(a.balance),
      reserved: n(a.reserved),
      credit_limit: n(a.credit_limit),
      available_limit: n(a.available_limit),
      bill_total: n(a.bill_total),
    })),
    txs: ((txs ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount), occurred_at: toBrt(t.occurred_at) })),
    recurringRows: ((rows ?? []) as RecurringRow[]).map((r) => ({ ...r, amount: r.amount === null ? null : Number(r.amount) })),
    subscriptionCategoryIds: new Set((cats ?? []).filter((c) => c.kind === 'expense' && /assinatura|streaming/i.test(c.name)).map((c) => c.id)),
    monthlyLimit: settings?.monthly_limit ? Number(settings.monthly_limit) : null,
    keyOf: merchantKey,
    enabled: (settings?.alerts ?? {}) as Partial<Record<AlertType, boolean>>,
  })
}

async function activeWatches(userId: string): Promise<Watch[]> {
  const today = todayBrt().toISOString().slice(0, 10)
  const { data } = await db.from('flight_watches').select('*').eq('user_id', userId).eq('active', true).gte('depart_to', today)
  return (data ?? []) as Watch[]
}

async function daily(dryRun: boolean) {
  const [{ data: subs }, { data: watchers }, { data: shoppers }] = await Promise.all([
    db.from('push_subscriptions').select('user_id'),
    db.from('flight_watches').select('user_id').eq('active', true),
    db.from('product_watches').select('user_id').eq('active', true),
  ])
  const users = [...new Set([...(subs ?? []), ...(watchers ?? []), ...(shoppers ?? [])].map((s) => s.user_id as string))]
  if (dryRun) {
    const { owner_user_id } = await secrets()
    if (owner_user_id && !users.includes(owner_user_id)) users.push(owner_user_id)
  }
  const out: unknown[] = []
  for (const userId of users) {
    const alerts = await alertsFor(userId)
    // Monitor de passagens: busca os preços de cada viagem acompanhada
    if (!dryRun) {
      for (const w of await activeWatches(userId)) {
        try {
          const r = await checkWatch(db, w, todayBrt())
          if (r.alert) alerts.push({ type: 'passagem' as AlertType, key: r.alert.key, title: r.alert.title, body: r.alert.body, url: r.alert.url })
        } catch (e) {
          console.error('passagens', e)
        }
      }
      // Hospedagem: depois das passagens (as datas vêm do voo mais barato)
      const { data: hotels } = await db.from('hotel_watches').select('*').eq('user_id', userId).eq('active', true)
      for (const h of (hotels ?? []) as HotelWatch[]) {
        try {
          const r = await checkHotel(db, h, todayBrt())
          if (r.alert) alerts.push({ type: 'passagem' as AlertType, key: r.alert.key, title: r.alert.title, body: r.alert.body, url: r.alert.url })
        } catch (e) {
          console.error('hospedagem', e)
        }
      }
      // Produtos: menor preço no Google Shopping e na Kabum!
      const { data: prods } = await db.from('product_watches').select('*').eq('user_id', userId).eq('active', true)
      for (const p of (prods ?? []) as ProductWatch[]) {
        try {
          const r = await checkProduct(db, p, todayBrt())
          if (r.alert) alerts.push({ type: 'passagem' as AlertType, key: r.alert.key, title: r.alert.title, body: r.alert.body, url: r.alert.url })
        } catch (e) {
          console.error('produtos', e)
        }
      }
    }
    // Dia 1: a retrospectiva do mês que acabou
    const today = todayBrt()
    if (today.getDate() === 1) {
      const { data: st } = await db.from('user_settings').select('alerts').eq('user_id', userId).maybeSingle()
      if ((st?.alerts as Record<string, boolean> | null)?.retro !== false) {
        const month = prevMonthKey(monthKey(today))
        if (!dryRun) await getOrCreateRetro(db, userId, month, toBrt).catch((e) => console.error('retro', e))
        alerts.push({ type: 'retro', key: `retro:${month}`, title: `Seu ${monthName(month).split(' de ')[0]} em resumo`, body: 'A retrospectiva do mês está pronta. Toque para ver.', url: '/#retro' })
      }
    }
    for (const a of alerts) {
      if (dryRun) {
        out.push(a)
        continue
      }
      // Só manda o que ainda não foi avisado
      const ins = await db.from('alert_log').insert({ user_id: userId, key: a.key }).select('key')
      if (ins.error) continue
      const r = await send(userId, { title: a.title, body: a.body, url: a.url, tag: a.type })
      out.push({ key: a.key, ...r })
    }
  }
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { ok: false })
  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch {
    /* vazio */
  }
  const s = await secrets()
  if (!s.vapid_public || !s.vapid_private) return reply(500, { ok: false, message: 'Avisos ainda não configurados no servidor.' })

  const cronKey = req.headers.get('x-cron-key')
  if (cronKey !== null) {
    if (!safeEqual(cronKey, s.cron_key ?? '')) return reply(401, { ok: false })
    const result = await daily(body.dryRun === true)
    return reply(200, { ok: true, result })
  }

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } }
  const user = auth?.user
  if (!user) return reply(401, { ok: false, message: 'Entre no app de novo' })

  if (body.action === 'test') {
    const r = await send(user.id, { title: 'Avisos ligados', body: 'É assim que os avisos do app vão chegar. Toque para abrir.', url: '/#resumo', tag: 'teste' })
    if (!r.devices) return reply(400, { ok: false, message: 'Nenhum aparelho com avisos ligados.' })
    if (!r.ok) return reply(502, { ok: false, message: 'O iPhone não aceitou o aviso. Tente desligar e ligar os avisos de novo.' })
    return reply(200, { ok: true, devices: r.devices, sent: r.ok })
  }
  if (body.action === 'flights-places') {
    return reply(200, { ok: true, places: await places(String(body.term ?? '').slice(0, 60)) })
  }
  if (body.action === 'flights-check') {
    const { data: w } = await db.from('flight_watches').select('*').eq('id', String(body.watchId ?? '')).eq('user_id', user.id).maybeSingle()
    if (!w) return reply(404, { ok: false, message: 'Viagem não encontrada.' })
    const keys = keysConfigured()
    if (!keys.travelpayouts && !keys.serpapi) return reply(400, { ok: false, message: 'O monitor de passagens ainda não foi configurado no servidor (faltam as chaves).' })
    const r = await checkWatch(db, w as Watch, todayBrt())
    // O aviso da busca manual também vale (e não repete no dia seguinte)
    if (r.alert) {
      const ins = await db.from('alert_log').insert({ user_id: user.id, key: r.alert.key }).select('key')
      if (!ins.error) await send(user.id, { title: r.alert.title, body: r.alert.body, url: r.alert.url, tag: r.alert.tag })
    }
    return reply(200, { ok: true, best: r.best, error: r.error })
  }
  if (body.action === 'products-search') {
    const q = String(body.query ?? '').trim().slice(0, 80)
    if (q.length < 2) return reply(400, { ok: false, message: 'Escreva o que quer procurar.' })
    return reply(200, { ok: true, ...(await searchProducts(db, q, todayBrt())) })
  }
  if (body.action === 'products-check') {
    const { data: p } = await db.from('product_watches').select('*').eq('id', String(body.watchId ?? '')).eq('user_id', user.id).maybeSingle()
    if (!p) return reply(404, { ok: false, message: 'Produto não encontrado.' })
    const r = await checkProduct(db, p as ProductWatch, todayBrt())
    if (r.alert) {
      const ins = await db.from('alert_log').insert({ user_id: user.id, key: r.alert.key }).select('key')
      if (!ins.error) await send(user.id, { title: r.alert.title, body: r.alert.body, url: r.alert.url, tag: r.alert.tag })
    }
    return reply(200, { ok: true, best: r.best, error: r.error })
  }
  if (body.action === 'hotels-check') {
    const { data: h } = await db.from('hotel_watches').select('*').eq('id', String(body.watchId ?? '')).eq('user_id', user.id).maybeSingle()
    if (!h) return reply(404, { ok: false, message: 'Hospedagem não encontrada.' })
    const r = await checkHotel(db, h as HotelWatch, todayBrt())
    if (r.alert) {
      const ins = await db.from('alert_log').insert({ user_id: user.id, key: r.alert.key }).select('key')
      if (!ins.error) await send(user.id, { title: r.alert.title, body: r.alert.body, url: r.alert.url, tag: r.alert.tag })
    }
    return reply(200, { ok: true, best: r.best, error: r.error })
  }
  if (body.action === 'preview') {
    return reply(200, { ok: true, alerts: await alertsFor(user.id) })
  }
  return reply(400, { ok: false, message: 'Ação desconhecida' })
})
