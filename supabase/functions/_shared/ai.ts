// IA (Claude) para categorizar lojas novas. Só roda no servidor.
import { prettyMerchant } from './categorize.ts'

const API = 'https://api.anthropic.com/v1/messages'
const VERSION = '2026-10-21'
export const MODEL_FAST = 'claude-haiku-5-5'
export const MODEL_SMART = 'claude-sonnet-5-5'

export function aiKey(): string | null {
  return Deno.env.get('ANTHROPIC_API_KEY') ?? null
}

/** Chama o Claude com saída JSON validada pelo esquema. */
export async function claudeJSON<T>(opts: { model: string; system: string; user: string; schema: Record<string, unknown>; maxTokens?: number }): Promise<T> {
  const key = aiKey()
  if (!key) throw new Error('IA não configurada')
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': VERSION },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 4000,
      system: opts.system,
      messages: [{ role: 'user', content: opts.user }],
      output_config: { format: { type: 'json_schema', schema: opts.schema } },
    }),
  })
  if (!r.ok) {
    const t = await r.text()
    if (r.status === 400 && /credit balance/i.test(t)) throw new Error('Os créditos da IA acabaram. Eles voltam no próximo mês do seu plano, ou dá para recarregar no Claude Console.')
    throw new Error(`IA ${r.status}: ${t.slice(0, 300)}`)
  }
  const j = await r.json()
  const text = (j.content ?? []).find((c: { type: string }) => c.type === 'text')?.text
  if (!text) throw new Error('A IA não respondeu')
  return JSON.parse(text) as T
}

export interface AiMerchant {
  key: string
  raw: string
  kind: 'expense' | 'income'
  method?: string | null
}

export interface AiCategory {
  key: string
  name: string
  category: string
}

/** Sugere nome limpo e categoria para lojas que as regras não reconheceram. */
export async function aiCategorize(items: AiMerchant[], categories: { expense: string[]; income: string[] }): Promise<AiCategory[]> {
  if (!items.length) return []
  const all = [...new Set([...categories.expense, ...categories.income])]
  const system = `Você organiza gastos e ganhos de uma pessoa no Brasil. Para cada lançamento, devolva:
- "name": nome limpo e reconhecível da loja ou pessoa, como alguém escreveria (ex.: "DL*helphbomaxcom" → "HBO Max", "IFD*BK BRASIL" → "Burger King (iFood)", "PAG*JoseDaSilva" → "José da Silva", "MERCADOLIVRE*3PRODUTOS" → "Mercado Livre"). Sem códigos, asteriscos ou números de terminal.
- "category": uma das categorias da lista, do tipo certo (gasto ou ganho). Use "" quando não der para saber com segurança — por exemplo Pix para uma pessoa física sem pista do motivo. Não chute.
Responda só o JSON pedido.`
  const user = JSON.stringify({
    categorias_de_gasto: categories.expense,
    categorias_de_ganho: categories.income,
    lancamentos: items.map((i) => ({ key: i.key, texto_do_banco: i.raw, tipo: i.kind === 'expense' ? 'gasto' : 'ganho', forma: i.method ?? null })),
  })
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['itens'],
    properties: {
      itens: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['key', 'name', 'category'],
          properties: {
            key: { type: 'string' },
            name: { type: 'string' },
            category: { type: 'string', enum: [...all, ''] },
          },
        },
      },
    },
  }
  const out = await claudeJSON<{ itens: AiCategory[] }>({ model: MODEL_FAST, system, user, schema, maxTokens: 8000 })
  return out.itens ?? []
}

// deno-lint-ignore no-explicit-any
type Db = any

/**
 * Categoriza com IA as lojas sem categoria de um usuário (as chaves dadas, ou todas pendentes).
 * Grava a escolha como regra (source 'ia'), então a mesma loja não passa pela IA de novo.
 */
export async function categorizePending(db: Db, userId: string, onlyKeys?: string[]): Promise<{ looked: number; categorized: number }> {
  if (!aiKey()) return { looked: 0, categorized: 0 }
  let q = db.from('transactions').select('merchant_key, merchant_raw, description, kind, method').eq('user_id', userId).is('category_id', null).eq('ignored', false).not('merchant_key', 'is', null).limit(2000)
  if (onlyKeys?.length) q = q.in('merchant_key', onlyKeys)
  const [{ data: pending }, { data: rules }, { data: cats }] = await Promise.all([
    q,
    db.from('merchant_rules').select('merchant_key, source, category_id').eq('user_id', userId),
    db.from('categories').select('id, name, kind').eq('user_id', userId),
  ])
  // Lojas que você já decidiu, ou que a IA já olhou, não vão de novo.
  const skip = new Set((rules ?? []).filter((r: { source: string; category_id: string | null }) => r.source === 'voce' || r.category_id === null).map((r: { merchant_key: string }) => r.merchant_key))
  const byKey = new Map<string, AiMerchant>()
  for (const t of pending ?? []) {
    if (skip.has(t.merchant_key) || byKey.has(`${t.kind}:${t.merchant_key}`)) continue
    byKey.set(`${t.kind}:${t.merchant_key}`, { key: t.merchant_key, raw: t.merchant_raw || t.description, kind: t.kind, method: t.method })
  }
  const items = [...byKey.values()]
  if (!items.length) return { looked: 0, categorized: 0 }

  const names = { expense: [] as string[], income: [] as string[] }
  const idOf = { expense: new Map<string, string>(), income: new Map<string, string>() }
  for (const c of cats ?? []) {
    names[c.kind as 'expense' | 'income'].push(c.name)
    idOf[c.kind as 'expense' | 'income'].set(c.name, c.id)
  }

  let categorized = 0
  for (let i = 0; i < items.length; i += 60) {
    const batch = items.slice(i, i + 60)
    const answers = await aiCategorize(batch, names)
    for (const a of answers) {
      const item = batch.find((b) => b.key === a.key)
      if (!item) continue
      const categoryId = a.category ? (idOf[item.kind].get(a.category) ?? null) : null
      const name = a.name?.trim() || null
      await db.from('merchant_rules').upsert(
        { user_id: userId, merchant_key: a.key, display_name: name, category_id: categoryId, source: 'ia' },
        { onConflict: 'user_id,merchant_key' },
      )
      const patch: Record<string, unknown> = {}
      if (categoryId) patch.category_id = categoryId
      if (name) patch.description = name
      if (Object.keys(patch).length) {
        await db.from('transactions').update(patch).eq('user_id', userId).eq('merchant_key', a.key).eq('kind', item.kind).is('category_id', null)
      }
      if (categoryId) categorized++
    }
  }
  return { looked: items.length, categorized }
}

/** Só o nome limpo de cada loja (para as que já têm categoria mas ficaram com o nome do banco). */
export async function aiNames(items: Array<{ key: string; raw: string }>): Promise<Array<{ key: string; name: string }>> {
  if (!items.length) return []
  const system = `Você arruma nomes de lojas que aparecem na fatura do cartão ou no extrato de uma pessoa no Brasil.
Para cada texto do banco, devolva "name": o nome curto e reconhecível da loja, marca ou pessoa, como alguém escreveria.
Exemplos: "SHEIN SHEIN.COM VILA OLIMPIA BRA" → "Shein"; "EC TICKETMASTER OSASCO BRA" → "Ticketmaster"; "MERCADOLIVRE*SHGDISTR" → "Mercado Livre"; "DL*helphbomaxcom" → "HBO Max"; "IFD*BK BRASIL" → "Burger King (iFood)"; "SYMPLA FESTIVAL DE VER SALVADOR BRA" → "Sympla"; "POSTO SHELL" → "Posto Shell"; "PAG*JoseDaSilva" → "José da Silva"; "Pix enviado Maria Souza Lima" → "Maria Souza Lima"; "Dl *Uberrides" → "Uber"; "Tim*75991193499" → "TIM".
Tire cidade, bairro, "BRA", códigos, asteriscos e números de terminal. Mantenha acentos do português. Se não reconhecer a marca, só limpe o texto. Responda só o JSON pedido.`
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['itens'],
    properties: {
      itens: {
        type: 'array',
        items: { type: 'object', additionalProperties: false, required: ['key', 'name'], properties: { key: { type: 'string' }, name: { type: 'string' } } },
      },
    },
  }
  const out = await claudeJSON<{ itens: Array<{ key: string; name: string }> }>({
    model: MODEL_FAST,
    system,
    user: JSON.stringify({ lojas: items.map((i) => ({ key: i.key, texto_do_banco: i.raw })) }),
    schema,
    maxTokens: 6000,
  })
  return out.itens ?? []
}

/**
 * Dá nome limpo às lojas que ainda estão com o nome do banco (sem nome escolhido em regra).
 * Só troca a descrição dos lançamentos que ainda estão com o nome automático; nome que você
 * digitou fica. Lojas sem categoria ficam para a categorização (que já dá o nome junto).
 */
export async function namePending(db: Db, userId: string): Promise<{ named: number }> {
  if (!aiKey()) return { named: 0 }
  const [{ data: txs }, { data: rules }] = await Promise.all([
    db.from('transactions').select('merchant_key, merchant_raw, description, category_id').eq('user_id', userId).not('merchant_key', 'is', null).not('merchant_raw', 'is', null).limit(5000),
    db.from('merchant_rules').select('merchant_key, display_name, category_id, source').eq('user_id', userId),
  ])
  const ruleByKey = new Map<string, { display_name: string | null; category_id: string | null; source: string }>((rules ?? []).map((r: { merchant_key: string }) => [r.merchant_key, r]))
  const pick = new Map<string, { key: string; raw: string; category: string | null }>()
  for (const t of txs ?? []) {
    const rule = ruleByKey.get(t.merchant_key)
    if (rule?.display_name) continue
    if (!rule && !t.category_id) continue // sem categoria: a categorização cuida do nome
    if (!pick.has(t.merchant_key)) pick.set(t.merchant_key, { key: t.merchant_key, raw: t.merchant_raw, category: t.category_id })
  }
  const items = [...pick.values()]
  let named = 0
  for (let i = 0; i < items.length; i += 80) {
    const batch = items.slice(i, i + 80)
    const answers = await aiNames(batch.map(({ key, raw }) => ({ key, raw })))
    for (const a of answers) {
      const item = batch.find((b) => b.key === a.key)
      const name = a.name?.trim()
      if (!item || !name) continue
      const rule = ruleByKey.get(a.key)
      if (rule) await db.from('merchant_rules').update({ display_name: name }).eq('user_id', userId).eq('merchant_key', a.key)
      else await db.from('merchant_rules').insert({ user_id: userId, merchant_key: a.key, display_name: name, category_id: item.category, source: 'ia' })
      // Só os lançamentos que ainda estão com o nome automático (o texto do banco, arrumado ou não)
      const autos = [...new Set((txs ?? []).filter((t: { merchant_key: string }) => t.merchant_key === a.key).map((t: { merchant_raw: string }) => [t.merchant_raw, prettyMerchant(t.merchant_raw)]).flat())]
      await db.from('transactions').update({ description: name }).eq('user_id', userId).eq('merchant_key', a.key).in('description', autos)
      named++
    }
  }
  return { named }
}

export const ESTIMATE_SYSTEM = `Você ajuda uma pessoa no Brasil a planejar um gasto futuro (viagem, festa, presente, curso, reforma…).
Estime um valor MÉDIO e realista em reais para cada item, com preços de hoje no Brasil, nem o mais barato nem o mais caro.
- Use os itens que a pessoa listou (mantenha os nomes); se ela não listou, sugira os itens que fazem sentido (para viagem: passagem, hospedagem, alimentação, transporte no local, passeios).
- Use os detalhes (destino, de onde sai, dias, quantas pessoas, mês). Sem a quantidade de pessoas, considere 1 pessoa; sem os dias de uma viagem, considere 5 dias. Diga o que você supôs.
- Alta temporada (dezembro, janeiro, julho, feriados, Carnaval) costuma ser mais cara: leve em conta o mês.
- "como_calculei" é uma frase curta com a conta (ex.: "5 noites × R$ 220 em pousada simples").
- Não invente promoções nem nomes de empresas. Responda só o JSON pedido.`

export const ESTIMATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['itens', 'observacao'],
  properties: {
    itens: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nome', 'valor', 'como_calculei'],
        properties: { nome: { type: 'string' }, valor: { type: 'number' }, como_calculei: { type: 'string' } },
      },
    },
    observacao: { type: 'string', description: 'O que você supôs (pessoas, dias, origem) e uma dica curta' },
  },
}

export const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['veredito', 'titulo', 'entrada', 'parcelas', 'valor_parcela', 'total_pago', 'quando', 'cartao', 'folga_mensal_depois', 'explicacao', 'cuidados', 'outras_opcoes'],
  properties: {
    veredito: { type: 'string', enum: ['a_vista', 'parcelado', 'entrada_e_parcelas', 'esperar', 'nao_recomendo'] },
    titulo: { type: 'string', description: 'Uma frase curta com a recomendação, ex.: "Dá: R$ 600 à vista + 6x de R$ 150"' },
    entrada: { type: 'number', description: 'Quanto pagar à vista agora (0 se nada)' },
    parcelas: { type: 'integer', description: 'Número de parcelas (0 se à vista)' },
    valor_parcela: { type: 'number' },
    total_pago: { type: 'number' },
    quando: { type: 'string', description: 'Agora, ou a partir de quando faz sentido comprar (se for no cartão, o melhor dia: logo depois do fechamento)' },
    cartao: { type: 'string', description: 'Em qual cartão passar (nome do banco), ou "" se for à vista no Pix/débito ou se não houver dados de cartão' },
    folga_mensal_depois: { type: 'number', description: 'Quanto sobra por mês, em média, depois dessa compra nos meses das parcelas' },
    explicacao: { type: 'string', description: '3 a 5 frases simples explicando a conta' },
    cuidados: { type: 'array', items: { type: 'string' } },
    outras_opcoes: {
      type: 'array',
      description: 'Outras 1 ou 2 formas de pagar que também dariam (ou não), diferentes da recomendada, para comparar',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['titulo', 'entrada', 'parcelas', 'valor_parcela', 'total_pago', 'folga_mensal_depois', 'por_que_nao_e_a_melhor'],
        properties: {
          titulo: { type: 'string', description: 'Ex.: "10x de R$ 120 no Nubank"' },
          entrada: { type: 'number' },
          parcelas: { type: 'integer' },
          valor_parcela: { type: 'number' },
          total_pago: { type: 'number' },
          folga_mensal_depois: { type: 'number' },
          por_que_nao_e_a_melhor: { type: 'string', description: 'Uma frase curta' },
        },
      },
    },
  },
}

export const PLAN_SYSTEM = `Você é uma planejadora financeira pessoal no Brasil, prática e conservadora. A pessoa quer comprar algo e quer saber como pagar sem ficar sem dinheiro.

Regras:
- Nunca deixe o dinheiro disponível cair abaixo da reserva mínima. Se ela não informou reserva, use como mínimo o equivalente a 1 mês de gastos sem parcelas (ou R$ 1.000 se não houver dados).
- Some as parcelas que ela já tem em cada mês: a parcela nova não pode fazer a sobra do mês ficar negativa em nenhum mês.
- Parcelado sem juros costuma valer mais que pagar à vista sem desconto, porque mantém o dinheiro com ela; se houver desconto à vista (preço à vista menor que o total parcelado), compare. Se for parcelado com juros, desconte isso.
- Uma entrada à vista + parcelas é útil quando a parcela cheia apertaria o mês.
- Se não der com segurança, diga "esperar" e a partir de quando daria, ou "nao_recomendo" se não couber no orçamento.
- Se os dados forem poucos (menos de 2 meses), diga isso nos cuidados e seja mais conservadora.
- Quando "a_pessoa_quer_que_voce_escolha_as_parcelas" for verdadeiro, quem decide o número de parcelas é você: escolha o menor número que deixa a sobra de todos os meses positiva com folga (sem ficar no limite), até 12x sem juros. Não pergunte nada de volta.
- Cartões: a compra parcelada ocupa o limite do cartão pelo valor total na hora. Só sugira um cartão em que o valor caiba no "limite_disponivel" (se ele for conhecido). Se mais de um cartão couber, prefira o que acabou de fechar a fatura (a primeira parcela demora mais para vencer) e diga o melhor dia para comprar. Se nenhum cartão couber, diga isso.
- "gastos_futuros_planejados" são gastos que a pessoa já sabe que vêm (ex.: viagem em março). O que ainda vai sair deles precisa caber nos meses até lá: desconte o "guardar_por_mes_ate_la" da sobra de cada mês e não sugira usar o dinheiro (ou o cofrinho) reservado para eles. Se a compra atrapalhar um desses planos, diga qual.
- Em "outras_opcoes", dê 1 ou 2 alternativas diferentes da recomendada (por exemplo: à vista, menos parcelas, mais parcelas, outro cartão), com o motivo de não serem a melhor.
- Escreva em português do Brasil, simples, valores em reais. Não invente números que não estão nos dados; mostre a conta de forma resumida.`

