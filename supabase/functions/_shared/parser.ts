// Leitor das notificações dos bancos.
// Código puro (sem imports) para rodar igual no app (Vite) e na Edge Function (Deno).

export type Bank = 'inter' | 'nubank' | 'mercadopago'
export type Method = 'credito' | 'debito' | 'pix' | 'transferencia' | 'boleto' | 'outro'

export interface ParsedTx {
  kind: 'expense' | 'income'
  /** Valor sempre positivo. Em estorno, o app grava como despesa negativa. */
  amount: number
  isRefund: boolean
  merchant: string | null
  method: Method
  cardLast4: string | null
  bank: Bank | null
  international: boolean
  /** Compra parcelada: número de parcelas e, quando a notificação diz, o valor de cada uma. */
  installments: { count: number; perInstallment: number | null } | null
}

export type ParseResult =
  | { status: 'parsed'; tx: ParsedTx; rule: string }
  | { status: 'ignored'; reason: string }
  | { status: 'unrecognized'; reason: string }

export interface NotificationInput {
  app?: string | null
  title?: string | null
  body: string
}

const MONEY = String.raw`R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)`

export function parseMoney(s: string): number {
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Math.round(n * 100) / 100
}

/** Minúsculas e sem acento, para comparar palavras. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function detectBank(app: string, text: string): Bank | null {
  const a = fold(app)
  if (/\binter\b/.test(a)) return 'inter'
  if (/\bnu(bank)?\b/.test(a)) return 'nubank'
  if (a.includes('mercado')) return 'mercadopago'
  const t = fold(text)
  if (t.includes('voce acaba de comprar') || t.includes('a compra foi no')) return 'inter'
  if (/compra de .* aprovada em/.test(t)) return 'nubank'
  if (t.includes('mercado pago')) return 'mercadopago'
  return null
}

function detectMethod(text: string): Method {
  const t = fold(text)
  if (/\bpix\b/.test(t)) return 'pix'
  if (t.includes('debito')) return 'debito'
  if (t.includes('credito')) return 'credito'
  if (t.includes('boleto')) return 'boleto'
  if (/transferencia|\bted\b|\bdoc\b/.test(t)) return 'transferencia'
  return 'outro'
}

function cleanMerchant(s: string | undefined | null): string | null {
  if (!s) return null
  const m = s.replace(/\s+/g, ' ').trim().replace(/[.,;:!]+$/, '').trim()
  return m.length ? m : null
}

function findLast4(text: string): string | null {
  const m = text.match(/final\s*(?:do cart[aã]o\s*)?(\d{4})\b/i)
  return m ? m[1] : null
}

function findInstallments(text: string): ParsedTx['installments'] {
  // "3x de R$ 50,00"
  const per = text.match(new RegExp(String.raw`(\d{1,2})\s*x\s*de\s*` + MONEY, 'i'))
  if (per) {
    const count = Number(per[1])
    if (count > 1) return { count, perInstallment: parseMoney(per[2]) }
  }
  // "em 3x", "parcelado em 3 vezes", "em 3 parcelas"
  const n = text.match(/(?:em|parcelad[ao]\s+em)\s+(\d{1,2})\s*(?:x\b|vezes|parcelas)/i)
  if (n) {
    const count = Number(n[1])
    if (count > 1) return { count, perInstallment: null }
  }
  return null
}

// Sempre ignoradas, mesmo que pareçam compra.
const IGNORE_ALWAYS: Array<[RegExp, string]> = [
  [/\b(codigo|token|senha)\b.*\b(verificacao|seguranca|acesso|confirmacao)\b|\bseu codigo\b/, 'código de segurança'],
  [/\b(negad[ao]|recusad[ao]|nao aprovad[ao]|nao autorizad[ao]|nao concluid[ao]|falhou)\b/, 'operação recusada'],
]

// Ignoradas quando não batem com um formato de compra conhecido.
const IGNORE: Array<[RegExp, string]> = [
  [/\bfatura\b/, 'aviso de fatura'],
  [/\blimite\b/, 'aviso de limite'],
  [/\bagendad[ao]\b|\bagendamento\b/, 'agendamento'],
  [/\b(aguardando|pendente de) (sua )?(aprovacao|confirmacao)\b|\bconfirme\b/, 'aguardando confirmação'],
  [/\bcashback\b|\bpromo|\boferta\b|\bdesconto\b|\bcupom\b/, 'promoção'],
]

export function parseNotification(input: NotificationInput): ParseResult {
  const title = (input.title ?? '').trim()
  const body = (input.body ?? '').trim()
  const text = [title, body].filter(Boolean).join(' — ')
  const t = fold(text)

  if (!body && !title) return { status: 'ignored', reason: 'notificação vazia' }

  const hasBRL = new RegExp(MONEY).test(text)
  const foreign = /\b(US\$|USD|EUR|€|GBP|£)\s*\d/i.test(text)

  const isRefund = /\b(estorno|estornad[ao]|reembolso|devolucao|devolvid[ao]|compra cancelada)\b/.test(t)

  for (const [re, reason] of IGNORE_ALWAYS) if (re.test(t)) return { status: 'ignored', reason }

  if (!hasBRL) {
    if (foreign) return { status: 'unrecognized', reason: 'valor em moeda estrangeira' }
    return { status: 'ignored', reason: 'sem valor em R$' }
  }

  const bank = detectBank(input.app ?? '', text)
  const base = {
    bank,
    cardLast4: findLast4(text),
    international: /internacional/i.test(text) || foreign,
    installments: findInstallments(text),
  }

  const done = (rule: string, tx: Omit<ParsedTx, keyof typeof base>): ParseResult => ({
    status: 'parsed',
    rule,
    tx: { ...base, ...tx },
  })

  let m: RegExpMatchArray | null

  // Inter: "Você acaba de comprar R$ 135,00 em DUBLIN SUSHI. A compra foi no crédito nacional, com o cartão final 4242."
  m = text.match(new RegExp(String.raw`acaba de comprar\s+` + MONEY + String.raw`\s+em\s+(.+?)\.\s+A compra foi no\s+(cr[eé]dito|d[eé]bito)`, 'i'))
  if (m) {
    return done('inter-compra', {
      kind: 'expense',
      amount: parseMoney(m[1]),
      isRefund: false,
      merchant: cleanMerchant(m[2]),
      method: fold(m[3]).startsWith('cred') ? 'credito' : 'debito',
    })
  }

  // Nubank: "Compra de R$ 14,90 APROVADA em DL*helphbomaxcom para o cartão com final 7171."
  m = text.match(new RegExp(String.raw`compra de\s+` + MONEY + String.raw`\s+aprovada\s+em\s+(.+?)(?:\s+(?:em\s+\d{1,2}\s*x\b.*?)?para o cart[aã]o|\.\s|\.?$)`, 'i'))
  if (m) {
    return done('nubank-compra', {
      kind: 'expense',
      amount: parseMoney(m[1]),
      isRefund: false,
      merchant: cleanMerchant(m[2]),
      method: t.includes('debito') ? 'debito' : 'credito',
    })
  }

  if (!isRefund) {
    for (const [re, reason] of IGNORE) if (re.test(t)) return { status: 'ignored', reason }
  }

  // Estorno: "Estorno de R$ 50,00 da compra em LOJA" / "Você recebeu um estorno de R$ 50,00 de LOJA"
  if (isRefund) {
    m = text.match(new RegExp(MONEY + String.raw`(?:.*?\b(?:em|de|da compra em|referente a)\s+(.+?)(?:\.\s|\.?$|\s+(?:no|para o)\s+cart))?`, 'i'))
    if (m) {
      return done('estorno', {
        kind: 'expense',
        amount: parseMoney(m[1]),
        isRefund: true,
        merchant: cleanMerchant(m[2]),
        method: detectMethod(text),
      })
    }
  }

  // Pix ou transferência recebida: "Você recebeu um Pix de R$ 50,00 de FULANO."
  m = text.match(new RegExp(String.raw`recebeu\s+(?:um\s+pix|uma\s+transfer[eê]ncia|um\s+ted|um\s+dep[oó]sito|um\s+pagamento)?\s*(?:de|no valor de)?\s*` + MONEY + String.raw`(?:\s+(?:de|via pix de)\s+(.+?))?(?:\.\s|\.?$|\s+na sua conta)`, 'i'))
  if (m) {
    return done('recebido', {
      kind: 'income',
      amount: parseMoney(m[1]),
      isRefund: false,
      merchant: cleanMerchant(m[2]),
      method: detectMethod(text) === 'outro' ? 'transferencia' : detectMethod(text),
    })
  }
  if (/\b(pix|transferencia|ted|deposito) recebid[ao]\b/.test(t)) {
    m = text.match(new RegExp(MONEY + String.raw`(?:.*?\bde\s+(.+?))?(?:\.\s|\.?$)`, 'i'))
    if (m) {
      return done('recebido', {
        kind: 'income',
        amount: parseMoney(m[1]),
        isRefund: false,
        merchant: cleanMerchant(m[2]),
        method: detectMethod(text) === 'outro' ? 'transferencia' : detectMethod(text),
      })
    }
  }

  // Pix ou transferência enviada: "Você enviou um Pix de R$ 30,00 para FULANO."
  m = text.match(new RegExp(String.raw`(?:enviou|fez|realizou|pagou)\s+(?:um\s+pix|uma\s+transfer[eê]ncia|um\s+ted|um\s+pagamento)?\s*(?:de|no valor de)?\s*` + MONEY + String.raw`(?:\s+(?:para|a)\s+(.+?))?(?:\.\s|\.?$)`, 'i'))
  if (m) {
    return done('enviado', {
      kind: 'expense',
      amount: parseMoney(m[1]),
      isRefund: false,
      merchant: cleanMerchant(m[2]),
      method: detectMethod(text) === 'outro' ? 'transferencia' : detectMethod(text),
    })
  }
  if (/\b(pix|transferencia|ted) (enviad[ao]|realizad[ao]|feit[ao])\b|\bpagamento (de boleto )?(realizado|efetuado|confirmado)\b/.test(t)) {
    m = text.match(new RegExp(MONEY + String.raw`(?:.*?\bpara\s+(.+?))?(?:\.\s|\.?$)`, 'i'))
    if (m) {
      return done('enviado', {
        kind: 'expense',
        amount: parseMoney(m[1]),
        isRefund: false,
        merchant: cleanMerchant(m[2]),
        method: detectMethod(text) === 'outro' ? 'transferencia' : detectMethod(text),
      })
    }
  }

  // Genérico de compra: "Compra de R$ 20,00 em LOJA", "Compra aprovada: R$ 20,00 em LOJA"
  if (/\b(compra|compras|pagamento|gasto)\b/.test(t)) {
    m = text.match(new RegExp(MONEY + String.raw`(?:.*?\s(?:em|no|na)\s+(.+?))?(?:\.\s|\.?$|\s+(?:com|no|para)\s+(?:o\s+)?cart)`, 'i'))
    if (m) {
      return done('compra-generica', {
        kind: 'expense',
        amount: parseMoney(m[1]),
        isRefund: false,
        merchant: cleanMerchant(m[2]),
        method: detectMethod(text),
      })
    }
  }

  return { status: 'unrecognized', reason: 'formato desconhecido' }
}
