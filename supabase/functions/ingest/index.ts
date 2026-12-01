// Recebe as notificações dos bancos enviadas pelo atalho do iPhone.
// POST /functions/v1/ingest   header: x-token: <código do atalho>
// corpo JSON: { "app": "...", "title": "...", "body": "..." }

import { createClient } from 'npm:@supabase/supabase-js@2'
import { parseNotification, type ParsedTx } from '../_shared/parser.ts'
import { categorize, merchantKey } from '../_shared/categorize.ts'
import { buildInstallments } from '../_shared/installments.ts'
import { aiKey, categorizePending } from '../_shared/ai.ts'

// deno-lint-ignore no-explicit-any
declare const EdgeRuntime: { waitUntil(p: Promise<any>): void } | undefined

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY: string = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const BANK_NAMES: Record<string, string> = { inter: 'Inter', nubank: 'Nubank', mercadopago: 'Mercado Pago' }
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function reply(status: number, data: Record<string, unknown>) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function readInput(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get('content-type') ?? ''
  if (type.includes('application/json')) {
    const j = await req.json()
    return Object.fromEntries(Object.entries(j ?? {}).map(([k, v]) => [k, v == null ? '' : String(v)]))
  }
  if (type.includes('form')) {
    const f = await req.formData()
    return Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)]))
  }
  return { body: await req.text() }
}

async function findOrCreateAccount(userId: string, tx: ParsedTx): Promise<string | null> {
  if (!tx.bank) return null
  const type = tx.method === 'debito' ? 'debito' : tx.method === 'credito' ? 'credito' : 'conta'
  if (tx.cardLast4) {
    const { data } = await db.from('accounts').select('id').eq('user_id', userId).eq('bank', tx.bank).eq('last4', tx.cardLast4).maybeSingle()
    if (data) return data.id
    const name = `${BANK_NAMES[tx.bank]} ${type === 'debito' ? 'débito' : 'crédito'} •${tx.cardLast4}`
    const ins = await db.from('accounts').insert({ user_id: userId, name, bank: tx.bank, type, last4: tx.cardLast4 }).select('id').single()
    if (ins.data) return ins.data.id
    // Corrida com outra notificação igual: busca de novo.
    const again = await db.from('accounts').select('id').eq('user_id', userId).eq('bank', tx.bank).eq('last4', tx.cardLast4).maybeSingle()
    return again.data?.id ?? null
  }
  // Sem final de cartão (Pix, transferência): usa a conta do banco.
  const { data } = await db.from('accounts').select('id').eq('user_id', userId).eq('bank', tx.bank).eq('type', 'conta').is('last4', null).limit(1).maybeSingle()
  if (data) return data.id
  const ins = await db.from('accounts').insert({ user_id: userId, name: `${BANK_NAMES[tx.bank]} conta`, bank: tx.bank, type: 'conta' }).select('id').single()
  return ins.data?.id ?? null
}

function text(status: number, msg: string) {
  return new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })
}

/** Atalho "Quanto está livre?" (Siri): o mesmo link do atalho com &q=livre devolve uma frase. */
async function livre(req: Request, url: URL): Promise<Response> {
  const token = req.headers.get('x-token') ?? url.searchParams.get('t') ?? ''
  if (!token) return text(401, 'Falta o código do atalho no link.')
  const { data: tok } = await db.from('ingest_tokens').select('user_id').eq('token_hash', await sha256(token.trim())).maybeSingle()
  if (!tok) return text(401, 'O código do atalho não vale mais. Gere um novo em Ajustes.')
  const { data: accs } = await db.from('accounts').select('balance, reserved, balance_updated_at').eq('user_id', tok.user_id).eq('type', 'conta').eq('archived', false).not('balance_updated_at', 'is', null)
  if (!accs?.length) return text(200, 'Ainda não tenho o saldo dos bancos. Conecte um banco em Ajustes.')
  const free = accs.reduce((s, a) => s + Number(a.balance ?? 0), 0)
  const saved = accs.reduce((s, a) => s + Number(a.reserved ?? 0), 0)
  const last = accs.map((a) => a.balance_updated_at as string).sort().at(-1)!
  const when = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(last))
  const parts = [
    free < 0 ? `Sua conta está negativa em ${BRL.format(Math.abs(free))}.` : `Livre para gastar: ${BRL.format(free)}.`,
    saved > 0 ? `Nos cofrinhos: ${BRL.format(saved)}.` : '',
    `Atualizado em ${when.replace(',', ' às')}.`,
  ]
  return text(200, parts.filter(Boolean).join(' '))
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  if (url.searchParams.get('q') === 'livre') return livre(req, url)
  if (req.method !== 'POST') return reply(405, { ok: false, message: 'Use POST' })

  let input: Record<string, string>
  try {
    input = await readInput(req)
  } catch {
    return reply(400, { ok: false, message: 'Corpo inválido' })
  }

  // O código pode vir no cabeçalho, no link (?t=) ou no corpo.
  const token = req.headers.get('x-token') ?? new URL(req.url).searchParams.get('t') ?? input.token ?? ''
  delete input.token
  if (!token) return reply(401, { ok: false, message: 'Falta o código do atalho' })
  const { data: tok } = await db.from('ingest_tokens').select('user_id').eq('token_hash', await sha256(token.trim())).maybeSingle()
  if (!tok) return reply(401, { ok: false, message: 'Código do atalho inválido' })
  const userId: string = tok.user_id

  const app = (input.app ?? '').slice(0, 100)
  const title = (input.title ?? input.titulo ?? '').slice(0, 300)
  // Aceita nomes de campo em português e, se vier um nome inesperado, junta o que chegou.
  const body = (
    input.body ?? input.corpo ?? input.text ?? input.texto ?? input.message ?? input.mensagem ??
    (input.title || input.titulo ? '' : Object.values(input).filter(Boolean).join(' — '))
  ).slice(0, 2000)
  if (!body && !title) return reply(400, { ok: false, message: 'Notificação vazia' })

  // A mesma notificação duas vezes em 3 minutos conta uma vez só.
  const since = new Date(Date.now() - 3 * 60_000).toISOString()
  const dup = await db.from('notifications').select('id').eq('user_id', userId).eq('body', body).eq('title', title).gte('received_at', since).limit(1)
  if (dup.data?.length) {
    await db.from('notifications').insert({ user_id: userId, app, title, body, status: 'duplicado' })
    return reply(200, { ok: true, saved: false, message: 'Já registrada' })
  }

  const parsed = parseNotification({ app, title, body })

  if (parsed.status !== 'parsed') {
    await db.from('notifications').insert({
      user_id: userId, app, title, body,
      status: parsed.status === 'ignored' ? 'ignorado' : 'nao_reconhecido',
      reason: parsed.reason,
    })
    return reply(200, {
      ok: true,
      saved: false,
      message: parsed.status === 'ignored' ? `Ignorada: ${parsed.reason}` : 'Não reconheci essa notificação. Ela ficou no app para revisar.',
    })
  }

  const tx = parsed.tx
  const key = tx.merchant ? merchantKey(tx.merchant) : null

  const [{ data: cats }, { data: rule }, accountId] = await Promise.all([
    db.from('categories').select('id, name').eq('user_id', userId).eq('kind', tx.kind),
    key
      ? db.from('merchant_rules').select('merchant_key, category_id, display_name').eq('user_id', userId).eq('merchant_key', key).maybeSingle()
      : Promise.resolve({ data: null }),
    findOrCreateAccount(userId, tx),
  ])
  const byName = Object.fromEntries((cats ?? []).map((c) => [c.name, c.id]))
  const cat = categorize(tx.merchant, rule, byName)

  let categoryId = cat.categoryId
  if (!categoryId && tx.kind === 'income') {
    categoryId = tx.isRefund ? byName['Reembolsos'] : (byName['Pix e transferências'] ?? null)
  }

  const now = new Date()
  const common = {
    user_id: userId,
    kind: tx.kind,
    description: cat.displayName,
    merchant_raw: tx.merchant,
    merchant_key: key,
    category_id: categoryId,
    account_id: accountId,
    method: tx.method,
    source: 'notificacao',
  }

  let rows: Record<string, unknown>[]
  if (tx.installments && tx.installments.count > 1 && !tx.isRefund) {
    const group = crypto.randomUUID()
    const known = tx.installments.perInstallment != null
    const parts = buildInstallments(known ? tx.installments.perInstallment! : tx.amount, tx.installments.count, now, known ? 'parcela' : 'total')
    rows = parts.map((p) => ({
      ...common,
      amount: p.amount,
      occurred_at: p.date.toISOString(),
      installment_number: p.number,
      installment_total: p.total,
      installment_group: group,
      // Sem o valor da parcela na notificação, dividimos o total e marcamos para conferir.
      status: known ? 'confirmado' : 'a_confirmar',
    }))
  } else {
    rows = [{ ...common, amount: tx.isRefund ? -tx.amount : tx.amount, occurred_at: now.toISOString(), status: 'confirmado' }]
  }

  const ins = await db.from('transactions').insert(rows).select('id')
  if (ins.error) {
    await db.from('notifications').insert({ user_id: userId, app, title, body, status: 'nao_reconhecido', reason: `erro ao salvar: ${ins.error.message}`, rule: parsed.rule })
    return reply(500, { ok: false, message: 'Erro ao salvar. A notificação ficou no app para revisar.' })
  }

  await db.from('notifications').insert({
    user_id: userId, app, title, body, status: 'lido', rule: parsed.rule, transaction_id: ins.data?.[0]?.id ?? null,
  })

  // Loja nova sem categoria: a IA olha em segundo plano (o atalho não espera).
  if (!categoryId && key && aiKey() && typeof EdgeRuntime !== 'undefined') {
    EdgeRuntime.waitUntil(categorizePending(db, userId, [key]).catch((e) => console.error('ia', e)))
  }

  const catName = (cats ?? []).find((c) => c.id === categoryId)?.name ?? 'a categorizar'
  const value = rows.length > 1 ? `${rows.length}x de ${BRL.format(Number(rows[1].amount))}` : BRL.format(Math.abs(tx.amount))
  const verb = tx.kind === 'income' ? 'Ganho' : tx.isRefund ? 'Estorno' : 'Gasto'
  return reply(200, { ok: true, saved: true, message: `${verb} ${value} · ${cat.displayName} · ${catName}` })
})
