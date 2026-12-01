// "Pergunte à IA": o Claude consulta os dados da pessoa por ferramentas e responde em português.

import { normalizeItems, summarize } from './futuros.ts'
import type { Account, Transaction } from './types.ts'
import { aiKey, MODEL_SMART } from './ai.ts'
import { buildInvoices, monthKey } from './plan.ts'

const API = 'https://api.anthropic.com/v1/messages'
const VERSION = '2026-10-21'
const r2 = (n: number) => Math.round(n * 100) / 100

// deno-lint-ignore no-explicit-any
type Db = any

export interface AskMessage {
  role: 'user' | 'assistant'
  content: string
}

const TOOLS = [
  {
    name: 'buscar_lancamentos',
    description:
      'Busca lançamentos (gastos e ganhos) num período e devolve o total, a quantidade e os maiores. Use para perguntas como "quanto gastei com X", "qual foi meu maior gasto", "quantas vezes pedi iFood".',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        de: { type: 'string', description: 'Data inicial, AAAA-MM-DD (inclusive)' },
        ate: { type: 'string', description: 'Data final, AAAA-MM-DD (inclusive)' },
        texto: { type: 'string', description: 'Parte do nome da loja ou pessoa (sem acento, opcional). Ex.: "ifood", "uber"' },
        categoria: { type: 'string', description: 'Nome exato de uma categoria (opcional)' },
        tipo: { type: 'string', enum: ['gasto', 'ganho', 'todos'] },
        banco: { type: 'string', enum: ['inter', 'nubank', 'mercadopago', 'todos'] },
      },
      required: ['de', 'ate', 'tipo'],
    },
  },
  {
    name: 'resumo_por_mes',
    description: 'Totais de ganhos e gastos por mês, com as 5 categorias de gasto que mais pesaram em cada mês.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        de_mes: { type: 'string', description: 'AAAA-MM' },
        ate_mes: { type: 'string', description: 'AAAA-MM' },
      },
      required: ['de_mes', 'ate_mes'],
    },
  },
  {
    name: 'saldos_e_faturas',
    description: 'Saldo agora em cada conta, quanto está nos cofrinhos, faturas abertas dos cartões (valor, fechamento, vencimento, limite livre), metas e gastos futuros planejados (ex.: viagem em março, com o que já foi pago e quanto guardar por mês).',
    input_schema: { type: 'object', additionalProperties: false, properties: {} },
  },
]

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

async function runTool(db: Db, userId: string, name: string, input: Record<string, string>, shift: (iso: string) => string) {
  const [{ data: cats }, { data: accounts }] = await Promise.all([
    db.from('categories').select('id, name, kind').eq('user_id', userId),
    db.from('accounts').select('*').eq('user_id', userId),
  ])
  const catName = new Map<string, string>((cats ?? []).map((c: { id: string; name: string }) => [c.id, c.name] as [string, string]))
  const accById = new Map(((accounts ?? []) as Account[]).map((a) => [a.id, a]))

  if (name === 'buscar_lancamentos') {
    const from = new Date(`${input.de}T03:00:00Z`).toISOString()
    const to = new Date(new Date(`${input.ate}T03:00:00Z`).getTime() + 86_400_000).toISOString()
    let q = db.from('transactions').select('*').eq('user_id', userId).eq('ignored', false).gte('occurred_at', from).lt('occurred_at', to).limit(5000)
    if (input.tipo === 'gasto') q = q.eq('kind', 'expense')
    if (input.tipo === 'ganho') q = q.eq('kind', 'income')
    const { data } = await q
    let list = ((data ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount), occurred_at: shift(t.occurred_at) }))
    if (input.texto) {
      const k = fold(input.texto)
      list = list.filter((t) => fold(`${t.description} ${t.merchant_raw ?? ''}`).includes(k))
    }
    if (input.categoria) list = list.filter((t) => t.category_id && fold(catName.get(t.category_id) ?? '') === fold(input.categoria))
    if (input.banco && input.banco !== 'todos') list = list.filter((t) => t.account_id && accById.get(t.account_id)?.bank === input.banco)
    const total = r2(list.reduce((s, t) => s + (t.kind === 'income' ? t.amount : t.amount), 0))
    const top = [...list].sort((a, b) => b.amount - a.amount).slice(0, 25)
    const byCat = new Map<string, number>()
    for (const t of list) byCat.set(t.category_id ? (catName.get(t.category_id) ?? 'Outros') : 'A categorizar', (byCat.get(t.category_id ? (catName.get(t.category_id) ?? 'Outros') : 'A categorizar') ?? 0) + t.amount)
    return {
      periodo: `${input.de} a ${input.ate}`,
      quantidade: list.length,
      total,
      por_categoria: [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, v]) => ({ categoria: n, total: r2(v) })),
      maiores: top.map((t) => ({
        data: t.occurred_at.slice(0, 10),
        descricao: t.description,
        valor: t.amount,
        tipo: t.kind === 'income' ? 'ganho' : 'gasto',
        categoria: t.category_id ? catName.get(t.category_id) : null,
        conta: t.account_id ? accById.get(t.account_id)?.name : null,
        parcela: t.installment_total ? `${t.installment_number}/${t.installment_total}` : null,
      })),
    }
  }

  if (name === 'resumo_por_mes') {
    const [y1, m1] = input.de_mes.split('-').map(Number)
    const [y2, m2] = input.ate_mes.split('-').map(Number)
    const from = new Date(Date.UTC(y1, m1 - 1, 1, 3)).toISOString()
    const to = new Date(Date.UTC(y2, m2, 1, 3)).toISOString()
    const { data } = await db.from('transactions').select('kind, amount, occurred_at, category_id').eq('user_id', userId).eq('ignored', false).gte('occurred_at', from).lt('occurred_at', to).limit(10000)
    const months = new Map<string, { ganhos: number; gastos: number; cats: Map<string, number> }>()
    for (const t of data ?? []) {
      const k = monthKey(new Date(shift(t.occurred_at)))
      const b = months.get(k) ?? { ganhos: 0, gastos: 0, cats: new Map() }
      const v = Number(t.amount)
      if (t.kind === 'income') b.ganhos += v
      else {
        b.gastos += v
        const c = t.category_id ? (catName.get(t.category_id) ?? 'Outros') : 'A categorizar'
        b.cats.set(c, (b.cats.get(c) ?? 0) + v)
      }
      months.set(k, b)
    }
    return [...months.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([mes, b]) => ({
        mes,
        ganhos: r2(b.ganhos),
        gastos: r2(b.gastos),
        sobrou: r2(b.ganhos - b.gastos),
        principais_gastos: [...b.cats.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([c, v]) => ({ categoria: c, total: r2(v) })),
      }))
  }

  if (name === 'saldos_e_faturas') {
    const now = new Date(shift(new Date().toISOString()))
    const today = new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    const from = new Date(today.getFullYear(), today.getMonth() - 3, 1).toISOString()
    const to = new Date(today.getFullYear(), today.getMonth() + 3, 1).toISOString()
    const [{ data: txs }, { data: reserves }, { data: goals }, { data: planned }] = await Promise.all([
      db.from('transactions').select('*').eq('user_id', userId).eq('ignored', false).gte('occurred_at', from).lt('occurred_at', to).limit(5000),
      db.from('reserves').select('id, name, amount').eq('user_id', userId),
      db.from('goals').select('name, target, deadline, reserve_id').eq('user_id', userId).eq('archived', false),
      db.from('planned_expenses').select('name, month, items, reserve_id').eq('user_id', userId).eq('done', false).order('month'),
    ])
    const accs = ((accounts ?? []) as Account[]).map((a) => ({
      ...a,
      balance: a.balance === null || a.balance === undefined ? null : Number(a.balance),
      credit_limit: a.credit_limit == null ? null : Number(a.credit_limit),
      available_limit: a.available_limit == null ? null : Number(a.available_limit),
      bill_total: a.bill_total == null ? null : Number(a.bill_total),
    }))
    const inv = buildInvoices(
      accs.filter((a) => !a.archived),
      ((txs ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount), occurred_at: shift(t.occurred_at) })),
      today,
      3,
    )
    return {
      hoje: today.toISOString().slice(0, 10),
      contas: accs.filter((a) => a.type === 'conta').map((a) => ({ conta: a.name, saldo: a.balance })),
      cofrinhos: (reserves ?? []).map((r: { name: string; amount: number }) => ({ nome: r.name, guardado: Number(r.amount) })),
      faturas: inv.map((g) => ({
        cartao: g.name,
        fatura_aberta: g.invoices[0]?.total,
        fecha: g.invoices[0]?.closing.toISOString().slice(0, 10),
        vence: g.invoices[0]?.due.toISOString().slice(0, 10),
        proximas: g.invoices.slice(1).map((i) => ({ vence: i.due.toISOString().slice(0, 10), ja_comprometido: i.total })),
        limite_livre: g.availableLimit,
      })),
      metas: (goals ?? []).map((g: { name: string; target: number; deadline: string | null }) => ({ nome: g.name, alvo: Number(g.target), prazo: g.deadline })),
      gastos_futuros: (planned ?? []).map((p: { name: string; month: string; items: unknown; reserve_id: string | null }) => {
        const res = (reserves ?? []).find((r: { id?: string }) => r.id === p.reserve_id) as { amount: number } | undefined
        const s = summarize({ month: p.month, items: normalizeItems(p.items) }, res ? Number(res.amount) : null, today)
        return { nome: p.name, mes: String(p.month).slice(0, 7), itens: normalizeItems(p.items), total: s.total, ja_pago: s.pago, ainda_vai_sair: s.falta, cofrinho_cobre: s.cofrinho, guardar_por_mes: s.porMes }
      }),
    }
  }
  return { erro: 'ferramenta desconhecida' }
}

function system(today: string) {
  return `Você é a assistente do app de finanças pessoais de uma pessoa no Brasil. Hoje é ${today}.
- Responda perguntas sobre o dinheiro dela usando SEMPRE as ferramentas; nunca invente números.
- O app tem dados desde setembro de 2026. Se perguntarem de antes, diga que não há dados.
- "Este ano", "este mês" etc. são relativos a hoje. Para comparar meses, use resumo_por_mes.
- Para buscas por loja, use buscar_lancamentos com "texto" curto e sem acento (ex.: "ifood", "uber"). Se não achar, tente outra grafia ou a categoria.
- Responda em português do Brasil, curto e claro (2 a 5 frases), valores como R$ 1.234,56. Diga o período considerado.
- Pode dar uma sugestão prática no fim, se fizer sentido. Não dê conselho de investimento específico.`
}

/** Conversa com o Claude usando ferramentas. Devolve a resposta e o que foi consultado. */
export async function ask(db: Db, userId: string, messages: AskMessage[], shift: (iso: string) => string): Promise<{ text: string; consultas: string[] }> {
  const key = aiKey()
  if (!key) throw new Error('A IA não foi configurada.')
  const today = shift(new Date().toISOString()).slice(0, 10)
  // deno-lint-ignore no-explicit-any
  const convo: any[] = messages.slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }))
  const consultas: string[] = []
  for (let step = 0; step < 6; step++) {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': VERSION },
      body: JSON.stringify({ model: MODEL_SMART, max_tokens: 1500, system: system(today), tools: TOOLS, messages: convo }),
    })
    if (!r.ok) {
      const t = await r.text()
      if (r.status === 400 && /credit balance/i.test(t)) throw new Error('Os créditos da IA acabaram.')
      throw new Error(`IA ${r.status}: ${t.slice(0, 200)}`)
    }
    const j = await r.json()
    const blocks = (j.content ?? []) as Array<{ type: string; text?: string; id?: string; name?: string; input?: Record<string, string> }>
    const uses = blocks.filter((b) => b.type === 'tool_use')
    if (!uses.length || j.stop_reason !== 'tool_use') {
      return { text: blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim() || 'Não consegui responder agora.', consultas }
    }
    convo.push({ role: 'assistant', content: blocks })
    const results = []
    for (const u of uses) {
      const input = u.input ?? {}
      consultas.push(u.name === 'buscar_lancamentos' ? `lançamentos de ${input.de} a ${input.ate}${input.texto ? ` com "${input.texto}"` : ''}${input.categoria ? ` em ${input.categoria}` : ''}` : u.name === 'resumo_por_mes' ? `meses de ${input.de_mes} a ${input.ate_mes}` : 'saldos, cofrinhos e faturas')
      let out: unknown
      try {
        out = await runTool(db, userId, u.name!, input, shift)
      } catch (e) {
        out = { erro: e instanceof Error ? e.message : String(e) }
      }
      results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out) })
    }
    convo.push({ role: 'user', content: results })
  }
  return { text: 'A pergunta precisou de muitas consultas. Tente perguntar de um jeito mais direto.', consultas }
}
