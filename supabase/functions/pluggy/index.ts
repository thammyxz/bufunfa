// Open Finance pelo Meu Pluggy.
//
// Quem chama:
//  - o app (login da dona):   { action: 'connect-token' | 'add-item' | 'sync' | 'remove-item' }
//  - a Pluggy (webhook):       POST ?k=<pluggy_webhook_key>  { event, itemId, ... }
//  - o agendador (pg_cron):    header x-cron-key  { action: 'sync' }

import { createClient } from 'npm:@supabase/supabase-js@2'
import { categorize, merchantKey } from '../_shared/categorize.ts'
import { cardInfo, daysBetween, detectBank, mapPluggyTx, spreadInstallments, toDay, reserveList, reservedTotal, type MappedTx, type PluggyAccount, type PluggyBill, type PluggyTx } from '../_shared/openfinance.ts'
import { aiKey, categorizePending, namePending } from '../_shared/ai.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY: string = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const PLUGGY_ID = Deno.env.get('PLUGGY_CLIENT_ID') ?? ''
const PLUGGY_SECRET = Deno.env.get('PLUGGY_CLIENT_SECRET') ?? ''
const PLUGGY = 'https://api.pluggy.ai'

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, data: unknown) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } })
}

// ---------- segredos internos ----------
let secretsCache: Record<string, string> | null = null
async function secrets(): Promise<Record<string, string>> {
  if (secretsCache) return secretsCache
  const { data } = await db.from('app_secrets').select('name, value')
  const loaded: Record<string, string> = Object.fromEntries((data ?? []).map((r) => [r.name, r.value]))
  secretsCache = loaded
  return loaded
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// ---------- API da Pluggy ----------
let apiKey: { value: string; until: number } | null = null
async function pluggyKey(): Promise<string> {
  if (apiKey && apiKey.until > Date.now()) return apiKey.value
  if (!PLUGGY_ID || !PLUGGY_SECRET) throw new Error('Credenciais da Pluggy não configuradas')
  const r = await fetch(`${PLUGGY}/auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: PLUGGY_ID, clientSecret: PLUGGY_SECRET }),
  })
  if (!r.ok) throw new Error(`Pluggy /auth ${r.status}: ${await r.text()}`)
  const j = await r.json()
  apiKey = { value: j.apiKey, until: Date.now() + 100 * 60_000 }
  return apiKey.value
}

async function pluggy<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${PLUGGY}${path}`, {
    ...init,
    headers: { 'X-API-KEY': await pluggyKey(), 'content-type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!r.ok) throw new Error(`Pluggy ${path.split('?')[0]} ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return r.json() as Promise<T>
}

// ---------- sincronização ----------
interface ItemInfo {
  id: string
  status?: string
  connector?: { name?: string }
  consentExpiresAt?: string | null
  error?: { message?: string } | null
}

const BANK_LABEL: Record<string, string> = { inter: 'Inter', nubank: 'Nubank', mercadopago: 'Mercado Pago', outro: 'Banco' }

function isoDay(d: Date) {
  return d.toISOString().slice(0, 10)
}

/** Meio-dia de Brasília do dia, para não cair no dia anterior. */
function dayToTimestamp(day: string) {
  return `${day}T12:00:00-03:00`
}

async function ensureAccount(userId: string, bank: string, acc: PluggyAccount, cache: Map<string, string>): Promise<string | null> {
  const isCredit = acc.type === 'CREDIT' || acc.subtype === 'CREDIT_CARD'
  const type = isCredit ? 'credito' : 'conta'
  const last4 = isCredit ? (acc.number ?? '').replace(/\D/g, '').slice(-4) || null : null
  const k = `pluggy:${acc.id}`
  if (cache.has(k)) return cache.get(k)!

  let id: string | null = null
  const byPluggy = await db.from('accounts').select('id').eq('user_id', userId).eq('pluggy_account_id', acc.id).maybeSingle()
  id = byPluggy.data?.id ?? null
  // Mesmo cartão/conta já existente (vindo da notificação, à mão ou de uma conexão anterior do mesmo banco)
  if (!id && last4) {
    const byLast4 = await db.from('accounts').select('id').eq('user_id', userId).eq('bank', bank).eq('last4', last4).limit(1).maybeSingle()
    id = byLast4.data?.id ?? null
  }
  if (!id && !isCredit) {
    const byType = await db.from('accounts').select('id').eq('user_id', userId).eq('bank', bank).eq('type', 'conta').order('pluggy_account_id', { nullsFirst: true }).limit(1).maybeSingle()
    id = byType.data?.id ?? null
  }
  if (id) {
    await db.from('accounts').update({ pluggy_account_id: acc.id }).eq('id', id)
  } else {
    const name = isCredit ? `${BANK_LABEL[bank]} crédito${last4 ? ` •${last4}` : ''}` : `${BANK_LABEL[bank]} conta`
    const ins = await db
      .from('accounts')
      .insert({ user_id: userId, name, bank: bank === 'outro' ? 'outro' : bank, type, last4, pluggy_account_id: acc.id })
      .select('id')
      .single()
    id = ins.data?.id ?? null
  }
  if (id) cache.set(k, id)
  return id
}

/** Saldo e cofrinhos da conta; limite, última fatura e dias de fechamento/vencimento do cartão. */
async function saveAccountInfo(userId: string, accountId: string, acc: PluggyAccount) {
  const now = new Date().toISOString()
  const isCredit = acc.type === 'CREDIT' || acc.subtype === 'CREDIT_CARD'
  if (!isCredit) {
    const { error } = await db
      .from('accounts')
      .update({ balance: typeof acc.balance === 'number' ? acc.balance : null, reserved: reservedTotal(acc), balance_updated_at: now })
      .eq('id', accountId)
    if (error) console.error('saldo', error.message)
    // Cofrinhos: um por reserva do banco (some quando o cofrinho é apagado lá)
    const list = reserveList(acc)
    if (list.length) {
      const { error: e2 } = await db
        .from('reserves')
        .upsert(list.map((r) => ({ ...r, user_id: userId, account_id: accountId, updated_at: now })), { onConflict: 'user_id,external_id' })
      if (e2) console.error('cofrinhos', e2.message)
      await db.from('reserves').delete().eq('account_id', accountId).not('external_id', 'in', `(${list.map((r) => `"${r.external_id.replace(/"/g, '')}"`).join(',')})`)
    } else if (acc.bankData?.reservedBalances) {
      await db.from('reserves').delete().eq('account_id', accountId)
    }
    return
  }
  const bills = await pluggy<{ results: PluggyBill[] }>(`/bills?accountId=${acc.id}`).catch((e) => {
    console.error('faturas', e)
    return { results: [] as PluggyBill[] }
  })
  const info = cardInfo(acc, bills.results ?? [])
  const { closing_day, due_day, ...rest } = info
  const { data: cur } = await db.from('accounts').select('closing_day, due_day, user_id, bank').eq('id', accountId).single()
  const { error } = await db.from('accounts').update({ ...rest, balance_updated_at: now }).eq('id', accountId)
  if (error) console.error('cartão', error.message)
  // Dias da fatura vindos do banco, para os cartões desse banco que você ainda não configurou à mão.
  if (cur && closing_day && due_day) {
    await db.from('accounts').update({ closing_day, due_day }).eq('user_id', cur.user_id).eq('bank', cur.bank).eq('type', 'credito').is('closing_day', null)
  }
}

/** Cartão virtual com outro final: usa a conta desse final, se existir. */
async function accountForCard(userId: string, bank: string, last4: string | null, fallback: string | null, cache: Map<string, string>) {
  if (!last4) return fallback
  const k = `card:${bank}:${last4}`
  if (cache.has(k)) return cache.get(k)!
  const r = await db.from('accounts').select('id').eq('user_id', userId).eq('bank', bank).eq('last4', last4).maybeSingle()
  const id = r.data?.id ?? fallback
  cache.set(k, id ?? '')
  return id
}

interface ExistingRow {
  id: string
  kind: string
  amount: number
  occurred_at: string
  account_id: string | null
  external_id: string | null
  source: string
  category_id: string | null
  description: string
  installment_number: number | null
  installment_total: number | null
  installment_group: string | null
  merchant_key: string | null
}

async function syncItem(userId: string, itemId: string, opts: { initial?: boolean } = {}) {
  const item = await pluggy<ItemInfo>(`/items/${itemId}`)
  const accounts = await pluggy<{ results: PluggyAccount[] }>(`/accounts?itemId=${itemId}`)
  const bank = detectBank(item.connector?.name, ...accounts.results.map((a) => `${a.name ?? ''} ${a.marketingName ?? ''}`))

  // O mesmo banco autorizado de novo (nova conexão): a antiga sai, e os lançamentos dela
  // ficam disponíveis para serem ligados aos da nova, em vez de duplicar.
  if (bank !== 'outro') {
    const { data: olds } = await db.from('pluggy_items').select('item_id').eq('user_id', userId).eq('bank', bank).neq('item_id', itemId)
    if (olds?.length) {
      const { data: bankAccounts } = await db.from('accounts').select('id').eq('user_id', userId).eq('bank', bank)
      const ids = (bankAccounts ?? []).map((a) => a.id)
      if (ids.length) await db.from('transactions').update({ external_id: null }).eq('user_id', userId).eq('source', 'openfinance').in('account_id', ids)
      await db.from('pluggy_items').delete().in('item_id', olds.map((o) => o.item_id))
      opts = { ...opts, initial: true }
    }
  }

  // Janela: na primeira vez, desde o começo do mês retrasado; depois, últimos 40 dias (e parcelas futuras).
  const from = new Date()
  if (opts.initial) {
    from.setDate(1)
    from.setMonth(from.getMonth() - 2)
  } else {
    from.setDate(from.getDate() - 40)
  }
  const dateFrom = isoDay(from)

  const [{ data: cats }, { data: rules }] = await Promise.all([
    db.from('categories').select('id, name, kind').eq('user_id', userId),
    db.from('merchant_rules').select('merchant_key, category_id, display_name').eq('user_id', userId),
  ])
  const byName = { expense: {} as Record<string, string>, income: {} as Record<string, string> }
  for (const c of cats ?? []) byName[c.kind as 'expense' | 'income'][c.name] = c.id
  const ruleByKey = new Map((rules ?? []).map((r) => [r.merchant_key, r]))

  // Lançamentos do app na mesma janela (para não duplicar e para juntar com as notificações)
  const { data: existingRows } = await db
    .from('transactions')
    .select('id, kind, amount, occurred_at, account_id, external_id, source, category_id, description, installment_number, installment_total, installment_group, merchant_key')
    .eq('user_id', userId)
    .is('split_of', null)
    .gte('occurred_at', new Date(from.getTime() - 5 * 86_400_000).toISOString())
  const existing = (existingRows ?? []).map((r) => ({ ...r, amount: Number(r.amount) })) as ExistingRow[]
  const byExternal = new Map(existing.filter((r) => r.external_id).map((r) => [r.external_id!, r]))
  const claimed = new Set<string>()

  const accCache = new Map<string, string>()
  const newUncategorized = new Set<string>()
  let created = 0
  let updated = 0
  let linked = 0

  for (const acc of accounts.results) {
    const accountId = await ensureAccount(userId, bank, acc, accCache)
    if (accountId) await saveAccountInfo(userId, accountId, acc)

    // Todas as páginas primeiro: as parcelas de uma compra podem vir em páginas diferentes.
    const all: PluggyTx[] = []
    // No cartão, as parcelas futuras vêm com a data da compra (que pode ser antiga): busca 12 meses
    // antes e fica com o que é da janela mais essas parcelas pendentes.
    const isCard = acc.type === 'CREDIT' || acc.subtype === 'CREDIT_CARD'
    const fetchFrom = isCard ? isoDay(new Date(from.getFullYear(), from.getMonth() - 12, 1)) : dateFrom
    let next: string | null = `?accountId=${acc.id}&dateFrom=${fetchFrom}`
    while (next) {
      const page: { results: PluggyTx[]; next: string | null } = await pluggy(`/v2/transactions${next}`)
      next = page.next
      for (const t of page.results) {
        if (toDay(t.date) >= dateFrom || (t.status === 'PENDING' && (t.creditCardMetadata?.installmentNumber ?? 0) > 1)) all.push(t)
      }
    }
    const idsNow = new Set(all.map((t) => t.id))
    const mappedAll = all.map((ptx) => ({ ptx, mapped: mapPluggyTx(ptx, acc) }))
    // Parcelas que o banco mandou todas na data da compra: cada uma vai para o seu mês.
    spreadInstallments(mappedAll.flatMap(({ mapped }) => ('tx' in mapped ? [mapped.tx] : [])))

    {
      for (const { ptx, mapped } of mappedAll) {
        const prev = byExternal.get(ptx.id)
        if ('skip' in mapped) {
          // Se antes entrou e agora deve ser ignorado (ex.: virou pagamento), remove o que veio do banco.
          if (prev && prev.source === 'openfinance') await db.from('transactions').delete().eq('id', prev.id)
          continue
        }
        const tx = mapped.tx
        const occurredAt = dayToTimestamp(tx.day)
        const status = 'confirmado'

        // 1) Já importado: atualiza valor/data, mantém nome e categoria que você deu.
        if (prev) {
          if (Math.abs(prev.amount - tx.amount) > 0.004 || prev.occurred_at.slice(0, 10) !== tx.day) {
            await db.from('transactions').update({ amount: tx.amount, occurred_at: occurredAt, status }).eq('id', prev.id)
            updated++
          }
          claimed.add(prev.id)
          continue
        }

        const txAccount = tx.method === 'credito' ? await accountForCard(userId, bank, tx.cardLast4, accountId, accCache) : accountId

        // 2) Mesmo gasto que já veio pela notificação ou à mão: só liga os dois.
        const twin = findTwin(existing, claimed, tx, txAccount)
        if (twin) {
          claimed.add(twin.id)
          const patch: Record<string, unknown> = { external_id: ptx.id, status }
          if (twin.installment_total && tx.installmentTotal) patch.amount = tx.amount // corrige a parcela estimada
          if (!twin.account_id && txAccount) patch.account_id = txAccount
          await db.from('transactions').update(patch).eq('id', twin.id)
          byExternal.set(ptx.id, { ...twin, external_id: ptx.id })
          linked++
          continue
        }

        // 2b) A mesma parcela que já veio do banco com outro código (pendente → lançada): liga, não duplica
        if (tx.installmentTotal && tx.installmentNumber) {
          const same = existing.find(
            (r) =>
              !claimed.has(r.id) &&
              r.source === 'openfinance' &&
              r.external_id !== null &&
              !idsNow.has(r.external_id) &&
              r.installment_total === tx.installmentTotal &&
              r.installment_number === tx.installmentNumber &&
              (!txAccount || !r.account_id || r.account_id === txAccount) &&
              Math.abs(r.amount - tx.amount) <= 0.05 &&
              daysBetween(r.occurred_at, tx.day) <= 20,
          )
          if (same) {
            claimed.add(same.id)
            await db.from('transactions').update({ external_id: ptx.id, amount: tx.amount, occurred_at: occurredAt, status }).eq('id', same.id)
            byExternal.set(ptx.id, { ...same, external_id: ptx.id })
            linked++
            continue
          }
        }

        // 3) A notificação lançou a compra cheia, mas era parcelada: troca pelo valor da parcela.
        let carry: { category_id: string | null; description: string } | null = null
        if (tx.installmentTotal && tx.installmentNumber) {
          const whole = existing.find(
            (r) =>
              !claimed.has(r.id) &&
              !r.external_id &&
              r.source !== 'openfinance' &&
              !r.installment_total &&
              r.kind === 'expense' &&
              Math.abs(r.amount - tx.amount * tx.installmentTotal!) <= Math.max(1, r.amount * 0.02) &&
              daysBetween(r.occurred_at, tx.day) <= 35 * tx.installmentNumber! &&
              (!txAccount || !r.account_id || r.account_id === txAccount),
          )
          if (whole) {
            carry = { category_id: whole.category_id, description: whole.description }
            await db.from('transactions').delete().eq('id', whole.id)
            claimed.add(whole.id)
          }
        }

        // 4) Novo
        const key = merchantKey(tx.merchantRaw)
        const learned = ruleByKey.get(key) ?? null
        const cat = categorize(tx.merchantRaw, learned, byName[tx.kind])
        const categoryId = carry?.category_id ?? cat.categoryId ?? (tx.hintCategory ? (byName[tx.kind][tx.hintCategory] ?? null) : null)
        const ins = await db
          .from('transactions')
          .insert({
            user_id: userId,
            kind: tx.kind,
            amount: tx.amount,
            description: carry?.description ?? cat.displayName,
            merchant_raw: tx.merchantRaw,
            merchant_key: key,
            category_id: categoryId,
            account_id: txAccount,
            occurred_at: occurredAt,
            method: tx.method,
            source: 'openfinance',
            status,
            installment_number: tx.installmentNumber,
            installment_total: tx.installmentTotal,
            external_id: ptx.id,
          })
          .select('id')
          .single()
        if (ins.data) {
          created++
          if (!categoryId && key) newUncategorized.add(key)
          byExternal.set(ptx.id, {
            id: ins.data.id,
            kind: tx.kind,
            amount: tx.amount,
            occurred_at: occurredAt,
            account_id: txAccount,
            external_id: ptx.id,
            source: 'openfinance',
            category_id: categoryId,
            description: '',
            installment_number: tx.installmentNumber,
            installment_total: tx.installmentTotal,
            installment_group: null,
            merchant_key: key,
          })
        } else if (ins.error && !/duplicate|unique/i.test(ins.error.message)) {
          throw new Error(`Erro ao gravar: ${ins.error.message}`)
        }
      }
    }
  }

  // Lojas novas sem categoria: a IA tenta (uma vez por loja).
  let aiCategorized = 0
  if (newUncategorized.size && aiKey()) {
    try {
      aiCategorized = (await categorizePending(db, userId, [...newUncategorized])).categorized
    } catch (e) {
      console.error('ia', e)
    }
  }
  // Lojas que ficaram com o nome do banco ("SHEIN SHEIN.COM VILA OLIMPIA BRA"): a IA arruma.
  let aiNamed = 0
  if (aiKey()) {
    try {
      aiNamed = (await namePending(db, userId)).named
    } catch (e) {
      console.error('ia nomes', e)
    }
  }

  await db
    .from('pluggy_items')
    .update({
      bank,
      connector_name: item.connector?.name ?? null,
      status: item.status ?? null,
      last_error: item.error?.message ?? null,
      consent_expires_at: item.consentExpiresAt ?? null,
      last_sync_at: new Date().toISOString(),
      last_sync_count: created,
    })
    .eq('item_id', itemId)

  return { bank, created, updated, linked, aiCategorized, aiNamed }
}

function findTwin(existing: ExistingRow[], claimed: Set<string>, tx: MappedTx, accountId: string | null): ExistingRow | null {
  const candidates = existing.filter(
    (r) =>
      !claimed.has(r.id) &&
      !r.external_id && // inclui os do banco que veio de uma conexão antiga (external_id limpo)
      r.kind === tx.kind &&
      (!accountId || !r.account_id || r.account_id === accountId),
  )
  // Parcela estimada pela notificação: mesmo número de parcela.
  if (tx.installmentTotal && tx.installmentNumber) {
    const part = candidates.find(
      (r) =>
        r.installment_total === tx.installmentTotal &&
        r.installment_number === tx.installmentNumber &&
        Math.abs(r.amount - tx.amount) <= Math.max(1, tx.amount * 0.05) &&
        daysBetween(r.occurred_at, tx.day) <= 10,
    )
    if (part) return part
  }
  // Mesmo valor, até 4 dias de diferença; o mais próximo na data.
  const same = candidates
    .filter((r) => !r.installment_total && Math.abs(r.amount - tx.amount) < 0.005 && daysBetween(r.occurred_at, tx.day) <= 4)
    .sort((a, b) => daysBetween(a.occurred_at, tx.day) - daysBetween(b.occurred_at, tx.day))
  return same[0] ?? null
}

async function addItem(userId: string, itemId: string) {
  const exists = await db.from('pluggy_items').select('item_id, last_sync_at').eq('item_id', itemId).maybeSingle()
  if (!exists.data) await db.from('pluggy_items').insert({ item_id: itemId, user_id: userId })
  return syncItem(userId, itemId, { initial: !exists.data?.last_sync_at })
}

async function syncAll(userId?: string, full = false) {
  let q = db.from('pluggy_items').select('item_id, user_id, last_sync_at')
  if (userId) q = q.eq('user_id', userId)
  const { data } = await q
  const results: unknown[] = []
  for (const it of data ?? []) {
    try {
      results.push(await syncItem(it.user_id, it.item_id, { initial: full || !it.last_sync_at }))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await db.from('pluggy_items').update({ last_error: msg.slice(0, 500) }).eq('item_id', it.item_id)
      results.push({ item: it.item_id, error: msg })
    }
  }
  return results
}

// deno-lint-ignore no-explicit-any
declare const EdgeRuntime: { waitUntil(p: Promise<any>): void } | undefined

function background(p: Promise<unknown>) {
  const safe = p.catch((e) => console.error(e))
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(safe)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { ok: false, message: 'Use POST' })

  const url = new URL(req.url)
  const s = await secrets()
  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch {
    /* corpo vazio */
  }

  // Webhook da Pluggy
  const k = url.searchParams.get('k')
  if (k !== null) {
    if (!safeEqual(k, s.pluggy_webhook_key ?? '')) return reply(401, { ok: false })
    const owner = s.owner_user_id
    const event = String(body.event ?? '')
    const itemId = String(body.itemId ?? body.id ?? '')
    if (!owner || !itemId) return reply(200, { ok: true, ignored: true })
    if (event === 'item/created') background(addItem(owner, itemId))
    else if (event === 'item/updated' || event === 'transactions/created' || event === 'transactions/updated') background(syncItem(owner, itemId).catch(async (e) => {
      await db.from('pluggy_items').update({ last_error: String(e?.message ?? e).slice(0, 500) }).eq('item_id', itemId)
    }))
    else if (event === 'transactions/deleted' && Array.isArray(body.transactionIds)) {
      const ids = (body.transactionIds as string[]).map(String)
      background(
        (async () => {
          await db.from('transactions').delete().eq('user_id', owner).eq('source', 'openfinance').in('external_id', ids)
          await db.from('transactions').update({ external_id: null }).eq('user_id', owner).neq('source', 'openfinance').in('external_id', ids)
        })(),
      )
    } else if (event === 'item/error' || event === 'item/deleted') {
      background((async () => { await db.from('pluggy_items').update({ status: event === 'item/deleted' ? 'DELETED' : 'ERROR', last_error: JSON.stringify(body.error ?? '').slice(0, 500) }).eq('item_id', itemId) })())
    }
    return reply(200, { ok: true })
  }

  // Agendador
  const cronKey = req.headers.get('x-cron-key')
  if (cronKey !== null) {
    if (!safeEqual(cronKey, s.cron_key ?? '')) return reply(401, { ok: false })
    // Recarrega tudo desde o mês retrasado (corrige lançamentos antigos quando as regras mudam)
    if (body.action === 'sync-full') {
      background(syncAll(undefined, true))
      return reply(202, { ok: true })
    }
    background(syncAll())
    return reply(202, { ok: true })
  }

  // App (login)
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } }
  const user = auth?.user
  if (!user) return reply(401, { ok: false, message: 'Entre no app de novo' })

  try {
    switch (body.action) {
      case 'connect-token': {
        const webhookUrl = `${SUPABASE_URL}/functions/v1/pluggy?k=${s.pluggy_webhook_key}`
        const t = await pluggy<{ accessToken: string }>('/connect_token', {
          method: 'POST',
          // Sem avoidDuplicates: todos os bancos vêm pelo mesmo login do Meu Pluggy, e a Pluggy recusaria o segundo.
          // Se um banco já ligado vier de novo, syncItem troca a conexão antiga pela nova sem duplicar.
          body: JSON.stringify({ options: { webhookUrl, clientUserId: user.id } }),
        })
        return reply(200, { ok: true, connectToken: t.accessToken })
      }
      case 'add-item': {
        const itemId = String(body.itemId ?? '').trim()
        if (!/^[0-9a-f-]{36}$/i.test(itemId)) return reply(400, { ok: false, message: 'Código de conexão inválido' })
        const r = await addItem(user.id, itemId)
        return reply(200, { ok: true, ...r })
      }
      case 'sync': {
        const r = await syncAll(user.id)
        return reply(200, { ok: true, results: r })
      }
      case 'remove-item': {
        const itemId = String(body.itemId ?? '')
        await db.from('pluggy_items').delete().eq('item_id', itemId).eq('user_id', user.id)
        return reply(200, { ok: true })
      }
      default:
        return reply(400, { ok: false, message: 'Ação desconhecida' })
    }
  } catch (e) {
    return reply(500, { ok: false, message: e instanceof Error ? e.message : String(e) })
  }
})
